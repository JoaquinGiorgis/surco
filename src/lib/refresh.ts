// Pipeline de datos en vivo: ONI (NOAA) + pronóstico 16 días (Open-Meteo) → transitabilidad por tramo
// → agenda de retiros → alertas. Escribe todo en Postgres. Lo corre /api/refresh (cron) o `pnpm db:refresh`.
import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { RoadStatus, Surface } from "./logistics";
import { ninoRainFactor, roadSeries, type WeatherDayInput } from "./passability";
import { dayLabel, schedule } from "./scheduler";

type Sql = NeonQueryFunction<false, false>;

const BBOX = { s: -33.24, n: -32.9, w: -61.32, e: -60.92 };
const STEP = 0.06;
const PAST_DAYS = 7;
const FORECAST_DAYS = 16;
const WHEAT_USD_T = 218; // BCR/GEA 2026/27 (21,8 US$/qq)

/**
 * Escenario "El Niño": en vez de inventar lluvia, reproducimos la lluvia REAL (ERA5 vía Open-Meteo archive)
 * de un evento El Niño documentado sobre los mismos puntos de grilla. 13-14/04/2024 (Niño 2023/24): 47 + 50 mm
 * en la zona; ese lunes entraron sólo 1.114 camiones al Gran Rosario por caminos rurales cortados.
 */
export const ANALOG = { start: "2024-04-08", label: "Réplica El Niño · abril 2024", source: "ERA5 / Open-Meteo archive" };

export async function fetchOni(): Promise<{ oni: number; season: string }> {
  const r = await fetch("https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt", { cache: "no-store" });
  const last = (await r.text()).trim().split("\n").at(-1)!.trim().split(/\s+/);
  return { oni: Number(last[3]), season: `${last[0]} ${last[1]}` };
}

function gridPoints() {
  const pts: { id: string; lat: number; lng: number }[] = [];
  for (let lat = BBOX.s; lat <= BBOX.n + 1e-9; lat += STEP)
    for (let lng = BBOX.w; lng <= BBOX.e + 1e-9; lng += STEP)
      pts.push({ id: `p${lat.toFixed(2)}_${lng.toFixed(2)}`, lat: +lat.toFixed(3), lng: +lng.toFixed(3) });
  return pts;
}

function shiftDate(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function fetchWeatherGrid(analog = false) {
  const pts = gridPoints();
  const coords = `latitude=${pts.map((p) => p.lat).join(",")}&longitude=${pts.map((p) => p.lng).join(",")}`;
  const url = analog
    ? `https://archive-api.open-meteo.com/v1/archive?${coords}&start_date=${shiftDate(ANALOG.start, -PAST_DAYS)}&end_date=${shiftDate(ANALOG.start, FORECAST_DAYS - 1)}` +
      `&daily=precipitation_sum,et0_fao_evapotranspiration,wind_gusts_10m_max&hourly=soil_moisture_0_to_7cm&timezone=America%2FArgentina%2FBuenos_Aires`
    : `https://api.open-meteo.com/v1/forecast?${coords}` +
      `&daily=precipitation_sum,et0_fao_evapotranspiration,wind_gusts_10m_max&hourly=soil_moisture_0_to_1cm` +
      `&past_days=${PAST_DAYS}&forecast_days=${FORECAST_DAYS}&timezone=America%2FArgentina%2FBuenos_Aires`;
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error("Open-Meteo " + r.status);
  const json = await r.json();
  const arr = Array.isArray(json) ? json : [json];
  return pts.map((p, k) => {
    const j = arr[k];
    const days: (WeatherDayInput & { gustKmh: number })[] = j.daily.time.map((date: string, i: number) => {
      const sm = ((j.hourly.soil_moisture_0_to_1cm ?? j.hourly.soil_moisture_0_to_7cm) as (number | null)[]).slice(i * 24, i * 24 + 24).filter((v): v is number => v != null);
      return {
        date,
        rainMm: j.daily.precipitation_sum[i] ?? 0,
        et0Mm: j.daily.et0_fao_evapotranspiration[i] ?? 3,
        gustKmh: j.daily.wind_gusts_10m_max[i] ?? 0,
        soilMoisture: sm.length ? sm.reduce((a, b) => a + b, 0) / sm.length : 0.3,
      };
    });
    return { ...p, days };
  });
}

/** Tormenta de prueba para la demo: se suma al pronóstico real ese día (y la mitad al siguiente). Queda marcada en el resumen. */
export type DemoStorm = { date: string; mm: number };

export async function refresh(sql: Sql, opts: { storm?: DemoStorm | null } = {}) {
  const t0 = Date.now();
  const [{ oni, season }, grid, analog] = await Promise.all([fetchOni(), fetchWeatherGrid(false), fetchWeatherGrid(true)]);
  const storm = opts.storm ?? null;
  if (storm) {
    const next = shiftDate(storm.date, 1);
    for (const p of grid) for (const d of p.days) {
      if (d.date === storm.date) d.rainMm += storm.mm;
      else if (d.date === next) d.rainMm += Math.round(storm.mm * 0.55);
    }
  }
  const factor = ninoRainFactor(oni);
  const dates = grid[0].days.slice(PAST_DAYS).map((d) => d.date);
  // el análogo se re-fecha al horizonte actual: día i de abril 2024 → día i desde hoy
  analog.forEach((p) => p.days.forEach((d, i) => (d.date = shiftDate(dates[0], i - PAST_DAYS))));

  // 1. cache de clima (sólo horizonte de pronóstico)
  const weatherRows = grid.flatMap((p, k) =>
    p.days.slice(PAST_DAYS).map((d, i) => ({
      point_id: p.id, date: d.date, rain_mm: d.rainMm, rain_nino_mm: analog[k].days[i + PAST_DAYS].rainMm,
      soil_moisture: +d.soilMoisture.toFixed(3), et0_mm: d.et0Mm, gust_kmh: d.gustKmh, lng: p.lng, lat: p.lat,
    })),
  );
  await sql.query(`DELETE FROM weather_days`);
  await sql.query(
    `INSERT INTO weather_days (point_id,date,rain_mm,rain_nino_mm,soil_moisture,et0_mm,gust_kmh,geom)
     SELECT point_id,date,rain_mm,rain_nino_mm,soil_moisture,et0_mm,gust_kmh,ST_SetSRID(ST_MakePoint(lng,lat),4326)
     FROM jsonb_to_recordset($1::jsonb) AS x(point_id text,date date,rain_mm numeric,rain_nino_mm numeric,soil_moisture numeric,et0_mm numeric,gust_kmh numeric,lng float8,lat float8)`,
    [JSON.stringify(weatherRows)],
  );

  // 2. transitabilidad por tramo: cada camino toma el punto de grilla más cercano a su centro
  const roads = (await sql.query(
    `SELECT id, surface, ST_X(ST_Centroid(geom)) lng, ST_Y(ST_Centroid(geom)) lat FROM roads`,
  )) as { id: string; surface: Surface; lng: number; lat: number }[];
  const nearestIdx = (lng: number, lat: number) =>
    grid.reduce((b, p, k) => ((p.lng - lng) ** 2 + (p.lat - lat) ** 2 < (grid[b].lng - lng) ** 2 + (grid[b].lat - lat) ** 2 ? k : b), 0);
  const nino = new Map<number, RoadStatus[]>();
  const base = new Map<number, RoadStatus[]>();
  const statusRows: object[] = [];
  for (const r of roads) {
    const k = nearestIdx(r.lng, r.lat);
    for (const [scenario, src, map] of [["base", grid, base], ["nino", analog, nino]] as const) {
      const s = roadSeries(r.surface, src[k].days, 1, PAST_DAYS);
      map.set(Number(r.id), s.map((x) => x.status));
      for (const x of s) statusRows.push({ road_id: r.id, date: x.date, scenario, status: x.status, rain_mm: x.rainMm, water_cm: x.waterCm });
    }
  }
  await sql.query(`DELETE FROM road_status`);
  for (let i = 0; i < statusRows.length; i += 8000) {
    await sql.query(
      `INSERT INTO road_status SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(road_id bigint,date date,scenario text,status text,rain_mm numeric,water_cm numeric)`,
      [JSON.stringify(statusRows.slice(i, i + 8000))],
    );
  }

  // 3. agenda de retiros
  const lots = (await sql.query(
    `SELECT id, client_id, tonnes::float8 tonnes, to_char(harvest_ready,'YYYY-MM-DD') harvest_ready, access_road_ids FROM lots`,
  )) as { id: string; client_id: string; tonnes: number; harvest_ready: string | null; access_road_ids: string[] }[];
  const trucks = ((await sql.query(`SELECT id FROM trucks ORDER BY id`)) as { id: string }[]).map((t) => t.id);
  const res = schedule(
    dates,
    lots.map((l) => ({ id: l.id, clientId: l.client_id, tonnes: l.tonnes, harvestReady: l.harvest_ready, accessRoadIds: l.access_road_ids.map(Number) })),
    trucks,
    // la agenda se arma con el pronóstico REAL (el scheduler toma `nino` como escenario operativo)
    { nino: base, base },
  );
  await sql.query(`DELETE FROM pickups`);
  await sql.query(
    `INSERT INTO pickups (id,lot_id,truck_ids,date,window_from,window_to,tonnes,destination_id,status,moved_by_nino,reason)
     SELECT id,lot_id,truck_ids,date,
            CASE WHEN window_from='—' THEN '00:00'::time ELSE window_from::time END,
            CASE WHEN window_to='—' THEN '00:00'::time ELSE window_to::time END,
            tonnes,destination_id,status,moved_by_nino,reason
     FROM jsonb_to_recordset($1::jsonb) AS x(id text,lot_id text,truck_ids text[],date date,window_from text,window_to text,tonnes numeric,destination_id text,status text,moved_by_nino boolean,reason text)`,
    [JSON.stringify(res.pickups.map((p) => ({ id: p.id, lot_id: p.lotId, truck_ids: p.truckIds, date: p.date, window_from: p.from, window_to: p.to, tonnes: p.tonnes, destination_id: p.destinationId, status: p.status, moved_by_nino: p.movedByNino, reason: p.reason })))],
  );

  // 4. alertas por cliente
  const alerts = lots.flatMap((l) => {
    const a = res.access[l.id];
    if (a.cutIdx === null) return [];
    const reopen = a.nino.findIndex((s, i) => i > a.cutIdx! && (s === "ok" || s === "riesgo"));
    return [{
      id: `al-${l.id}`, client_id: l.client_id, level: a.nino[a.cutIdx],
      title: `Tu camino se corta el ${dayLabel(dates[a.cutIdx])}`,
      body: `Pronóstico real de lluvia (Open-Meteo, ONI hoy +${oni.toFixed(2)}). El acceso de tierra queda intransitable${reopen > 0 ? ` hasta el ${dayLabel(dates[reopen])}` : ""}. Retirá antes.`,
    }];
  });
  await sql.query(`DELETE FROM alerts`);
  if (alerts.length)
    await sql.query(
      `INSERT INTO alerts (id,client_id,level,title,body) SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id text,client_id text,level text,title text,body text)`,
      [JSON.stringify(alerts)],
    );

  // 5. resumen de la corrida
  const tonnesAtRisk = Object.values(res.remainingAtCut).reduce((a, b) => a + b, 0);
  const blockedKmByDay = await sql.query(
    `SELECT to_char(s.date,'YYYY-MM-DD') date, round(sum(r.length_km)::numeric,1)::float8 km
     FROM road_status s JOIN roads r ON r.id=s.road_id
     WHERE s.scenario='base' AND s.status IN ('cortado','anegado') GROUP BY s.date ORDER BY km DESC LIMIT 1`,
  ) as { date: string; km: number }[];
  const atStakeT = lots.filter((l) => res.access[l.id].cutIdx !== null).reduce((a, l) => a + l.tonnes, 0);
  const summary = {
    oni, season, factor, dates, scenario: ANALOG,
    tonnesAtStake: Math.round(atStakeT),
    tonnesAtRisk: Math.round(tonnesAtRisk),
    usdAtStake: Math.round(atStakeT * WHEAT_USD_T),
    movedPickups: res.pickups.filter((p) => p.movedByNino).length,
    criticalDate: blockedKmByDay[0]?.date ?? null,
    cutRoadsKm: blockedKmByDay[0]?.km ?? 0,
    demoStorm: storm,
    ms: Date.now() - t0,
  };
  await sql.query(`CREATE TABLE IF NOT EXISTS runs (id serial PRIMARY KEY, at timestamptz DEFAULT now(), summary jsonb NOT NULL)`);
  await sql.query(`INSERT INTO runs (summary) VALUES ($1::jsonb)`, [JSON.stringify(summary)]);
  return summary;
}
