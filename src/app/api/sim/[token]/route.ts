import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import type { Scenario } from "@/lib/logistics";
import { getClientByToken, getLotAccess, getLots, getPickups, lastRun } from "@/lib/queries";
import { ANALOG } from "@/lib/refresh";

const DAILY = "temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_gusts_10m_max,relative_humidity_2m_mean,soil_moisture_0_to_7cm_mean";
const shift = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** clima diario del punto del lote: réplica ERA5 (mismos días que la lluvia El Niño) o pronóstico real */
async function weather(scenario: Scenario, [lng, lat]: [number, number], n: number) {
  const q = `latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&daily=${DAILY}&timezone=America%2FArgentina%2FBuenos_Aires`;
  const url = scenario === "nino"
    ? `https://archive-api.open-meteo.com/v1/archive?${q}&start_date=${ANALOG.start}&end_date=${shift(ANALOG.start, n - 1)}`
    : `https://api.open-meteo.com/v1/forecast?${q}&forecast_days=${Math.min(16, n)}`;
  try {
    const r = await fetch(url, { next: { revalidate: 3600 } });
    if (!r.ok) return [];
    const d = (await r.json()).daily as Record<string, (number | null)[]>;
    return d.time.map((_, i) => ({ tMax: d.temperature_2m_max[i], tMin: d.temperature_2m_min[i], windKmh: d.wind_speed_10m_max[i], gustKmh: d.wind_gusts_10m_max[i], humidity: d.relative_humidity_2m_mean[i], soil: d.soil_moisture_0_to_7cm_mean[i] }));
  } catch {
    return [];
  }
}

// Datos para la simulación 3D de un lote: acceso real (OSM) con estado y lámina de agua por día,
// banda de agua (buffer PostGIS 30 m) para cada tramo, lluvia del punto más cercano, camión y retiros.
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const scenario = (req.nextUrl.searchParams.get("scenario") ?? "nino") as Scenario;
  const c = await getClientByToken(token);
  if (!c) return Response.json({ error: "token inválido" }, { status: 404 });
  const lots = await getLots(c.id as string);
  const want = req.nextUrl.searchParams.get("lot");
  const lot = lots.find((l) => l.id === want) ?? lots[0];
  if (!lot) return Response.json({ error: "el cliente no tiene lotes" }, { status: 404 });
  const [access, pickups, run] = await Promise.all([getLotAccess(lot), getPickups(c.id as string), lastRun()]);

  const legs = (await sql.query(
    `SELECT r.id, coalesce(r.name,'Camino rural s/n') name, r.surface, r.length_km::float8 km,
            ST_AsGeoJSON(r.geom, 6) line,
            ST_AsGeoJSON(ST_Buffer(r.geom::geography, 30)::geometry, 6) water,
            json_agg(json_build_object('status', s.status, 'waterCm', s.water_cm::float8, 'rainMm', s.rain_mm::float8) ORDER BY s.date) days
     FROM roads r JOIN road_status s ON s.road_id = r.id AND s.scenario = $2
     WHERE r.id = ANY($1::bigint[]) GROUP BY r.id`,
    [lot.accessRoadIds, scenario],
  )) as { id: string; name: string; surface: string; km: number; line: string; water: string; days: unknown[] }[];

  // contexto: otros caminos de tierra dentro de 6 km para que el mapa no se vea vacío
  const context = (await sql.query(
    `SELECT r.id, ST_AsGeoJSON(r.geom, 6) line,
            json_agg(s.status ORDER BY s.date) days
     FROM roads r JOIN road_status s ON s.road_id = r.id AND s.scenario = $2
     WHERE ST_DWithin(r.geom::geography, ST_Centroid(ST_GeomFromGeoJSON($1))::geography, 6000) AND NOT (r.id = ANY($3::bigint[]))
     GROUP BY r.id`,
    [JSON.stringify({ type: "Polygon", coordinates: [[...lot.ring, lot.ring[0]]] }), scenario, lot.accessRoadIds],
  )) as { id: string; line: string; days: string[] }[];

  // camión: espera en el extremo del acceso más lejano al lote (donde empalma con el asfalto)
  const cx = lot.ring.reduce((a, p) => a + p[0], 0) / lot.ring.length, cy = lot.ring.reduce((a, p) => a + p[1], 0) / lot.ring.length;
  const ends = legs.flatMap((l) => { const co = JSON.parse(l.line).coordinates; return [co[0], co[co.length - 1]]; });
  const truck = ends.reduce((b, p) => ((p[0] - cx) ** 2 + (p[1] - cy) ** 2 > (b[0] - cx) ** 2 + (b[1] - cy) ** 2 ? p : b), ends[0] ?? [cx, cy]);

  const days = (scenario === "nino" ? access.nino : access.base).map((d) => ({ date: d.date, status: d.status, rainMm: scenario === "nino" ? d.rainNinoMm : d.rainMm }));
  const wx = await weather(scenario, [cx, cy], days.length);

  return Response.json({
    scenario: scenario === "nino" ? run?.scenario : { label: "Pronóstico real", source: "Open-Meteo" },
    enso: { oni: run?.oni, season: run?.season },
    lot: { ...lot, center: [cx, cy] },
    producer: { name: c.producer, farm: c.farm },
    days: days.map((d, i) => ({ ...d, ...(wx[i] ?? {}) })),
    legs: legs.map((l) => ({ id: Number(l.id), name: l.name, surface: l.surface, km: l.km, line: JSON.parse(l.line).coordinates, water: JSON.parse(l.water).coordinates[0], days: l.days })),
    context: context.map((r) => ({ id: Number(r.id), line: JSON.parse(r.line).coordinates, days: r.days })),
    truck,
    pickups,
  });
}
