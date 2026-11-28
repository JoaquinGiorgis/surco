import snapshot from "./port-snapshot.json";

export interface RiverPoint { date: string; m: number }
export interface PortLineup { tonnes: number; berths: number; byProduct: Record<string, number> }
export interface PortData {
  at: string;
  live: boolean;
  river: {
    station: string; source: string; alert: number; evacuation: number; low: number;
    obs: RiverPoint[];
    forecast: { issued: string; days: { date: string; m: number | null; lo: number | null; hi: number | null }[] };
  };
  lineup: {
    source: string;
    loaded: { title: string; date: string; ports: Record<string, PortLineup> };
    announced: { title: string; date: string; ports: Record<string, PortLineup> };
  };
}

export const PORT_SNAPSHOT = snapshot as Omit<PortData, "live">;

const INA = "https://alerta.ina.gob.ar/a5";
const get = async (url: string) => {
  const r = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};

/** Altura del Paraná en vivo (INA). El line-up del MAGyP es semanal: sale del snapshot (scripts/port_snapshot.py). */
export async function getPort(): Promise<PortData> {
  const base = PORT_SNAPSHOT;
  try {
    const today = new Date();
    const start = new Date(today.getTime() - 45 * 864e5).toISOString().slice(0, 10);
    const end = new Date(today.getTime() + 864e5).toISOString().slice(0, 10);
    const [obs, run] = await Promise.all([
      get(`${INA}/obs/puntual/series/34/observaciones?timestart=${start}&timeend=${end}`),
      get(`${INA}/sim/calibrados/289/corridas/last?series_id=3412&includeProno=true`),
    ]);
    const fc = new Map<string, Record<string, number>>();
    for (const p of run.series?.[0]?.pronosticos ?? []) {
      const d = p.timestart.slice(0, 10);
      fc.set(d, { ...fc.get(d), [p.qualifier]: p.valor });
    }
    const points: RiverPoint[] = (obs as { timestart: string; valor: number }[]).map((o) => ({ date: o.timestart.slice(0, 10), m: o.valor }));
    if (!points.length) throw new Error("INA sin datos");
    return {
      ...base, live: true, at: new Date().toISOString(),
      river: {
        ...base.river, obs: points,
        forecast: fc.size ? {
          issued: String(run.forecast_date).slice(0, 10),
          days: [...fc].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, m: v.medio ?? null, lo: v.inferior ?? null, hi: v.superior ?? null })),
        } : base.river.forecast,
      },
    };
  } catch {
    return { ...base, live: false };
  }
}

const isBlocked = (s: string) => s === "cortado" || s === "anegado";

/** Día en que la red se reabre (los km cortados bajan a menos del 60% del pico): el grano retenido de toda la zona sale junto. */
export function findWave(network: { date: string; status: string; blockedKm: number }[]) {
  let pk = -1;
  for (let i = 0; i < network.length; i++) if (isBlocked(network[i].status) && (pk < 0 || network[i].blockedKm > network[pk].blockedKm)) pk = i;
  if (pk < 0) return null;
  const peak = network[pk].blockedKm;
  const from = network.findIndex((d) => d.blockedKm >= peak * 0.15);
  for (let i = pk + 1; i < network.length; i++) {
    if (network[i].date && network[i].blockedKm <= peak * 0.6) return { date: network[i].date, firstCut: network[from].date, days: i - from };
  }
  return null;
}

/** km de tierra cortados por día en toda la red (mismo criterio que el panel). */
export function networkByDay(roads: { properties: { surface: unknown; lengthKm: unknown; days: { status: string }[] } }[], dates: string[]) {
  return dates.map((date, i) => {
    let blockedKm = 0, dirtKm = 0;
    for (const r of roads) {
      if (r.properties.surface === "asfalto") continue;
      const km = Number(r.properties.lengthKm) || 0;
      dirtKm += km;
      if (isBlocked(r.properties.days[i]?.status ?? "")) blockedKm += km;
    }
    return { date, blockedKm, status: blockedKm / (dirtKm || 1) > 0.15 ? "cortado" : "ok" };
  });
}

/** Resumen de puerto para el productor: su terminal, el río y la ola. */
export function producerPort(port: PortData, destId: string | null, destName: string | null, wave: ReturnType<typeof findWave>) {
  const obs = port.river.obs;
  const last = obs[obs.length - 1];
  const monthAgo = obs[Math.max(0, obs.length - 30)];
  const fc = port.river.forecast.days.filter((d) => d.m != null && d.date > last.date) as { date: string; m: number }[];
  const peak = fc.reduce<{ date: string; m: number } | null>((a, d) => (!a || d.m > a.m ? { date: d.date, m: d.m } : a), null);
  const ann = destId ? port.lineup.announced.ports[destId] : undefined;
  const grain = ann && Object.entries(ann.byProduct).find(([k]) => !k.startsWith("Subprod"));
  return {
    terminal: destName ? {
      name: destName,
      announcedTonnes: ann?.tonnes ?? null,
      mainGrain: grain ? { name: grain[0], tonnes: grain[1] } : null,
      lineupDate: port.lineup.announced.date,
    } : null,
    river: {
      station: port.river.station, m: last.m, date: last.date, alert: port.river.alert,
      change30d: Math.round((last.m - monthAgo.m) * 100) / 100,
      peak, live: port.live,
    },
    wave: wave ? { ...wave, ...waveOutlook(wave) } : null,
  };
}

/** Ingreso normal de camiones al Gran Rosario en plena cosecha fina (BCR: más de 70.000 por mes en noviembre ≈ 2.300 por día). */
export const NORMAL_TRUCKS_DAY = 2300;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/**
 * Qué esperar de la ola: las terminales absorben cerca del doble de lo normal (BCR: +105% el día que paró de llover en abril 2025),
 * así que el atraso tarda en salir más o menos lo mismo que duró el corte.
 */
export function waveOutlook(wave: NonNullable<ReturnType<typeof findWave>>) {
  return {
    trucksPerDay: Math.round((NORMAL_TRUCKS_DAY * 2) / 100) * 100,
    normalTrucksPerDay: NORMAL_TRUCKS_DAY,
    /** último día para salir antes del corte */
    lastOpen: addDays(wave.firstCut, -1),
    /** hasta cuándo dura la ola */
    until: addDays(wave.date, wave.days),
    /** desde cuándo vuelve a lo normal */
    normalFrom: addDays(wave.date, wave.days + 1),
  };
}
