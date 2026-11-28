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
