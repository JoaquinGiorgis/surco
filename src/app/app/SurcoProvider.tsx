"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Fleet, Pickup, RoadStatus, Scenario } from "@/lib/logistics";

/** Estado compartido de la app (/app/*): escenario, día elegido y datos de la API. */

export type RoadFeature = {
  type: "Feature";
  id: number;
  geometry: { type: "LineString"; coordinates: [number, number][] };
  properties: { id: number; name: string | null; surface: string; lengthKm: number; days: { date: string; status: RoadStatus; rainMm: number; waterCm: number }[] };
};
export type Summary = {
  at: string; oni: number; season: string; dates: string[];
  scenario: { label: string; source: string; start?: string };
  tonnesAtStake: number; tonnesAtRisk: number; usdAtStake: number; movedPickups: number; criticalDate: string | null; cutRoadsKm: number;
};
export type Plan = {
  resumen: string; nivelRiesgo: "bajo" | "medio" | "alto" | "critico";
  acciones: { cuando: string; accion: string; porque: string; evitaArs: number }[];
  mensajeChoferes: string; mensajeProductores: string; captions: { dia: number; texto: string }[];
  generatedAt?: string; model?: string;
};

/** Fuente que no respondió: si había una copia guardada se usa esa (`cachedAt`), si no, falta el dato. */
export type DataIssue = { source: string; cachedAt: string | null };

const CACHE = "surco:cache:";
/** GET JSON; si falla, devuelve la última respuesta buena guardada en este navegador (y desde cuándo). */
async function getJson<T>(url: string): Promise<{ data: T; cachedAt: string | null }> {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} ${r.status}`);
    const data = await r.json();
    if (data && typeof data === "object" && "error" in data) throw new Error(String(data.error));
    try {
      localStorage.setItem(CACHE + url, JSON.stringify({ at: new Date().toISOString(), data }));
    } catch {} // sin espacio o storage bloqueado: seguimos sin copia
    return { data, cachedAt: null };
  } catch (e) {
    try {
      const c = localStorage.getItem(CACHE + url);
      if (c) {
        const { at, data } = JSON.parse(c);
        return { data, cachedAt: at };
      }
    } catch {}
    throw e;
  }
}

type Ctx = {
  scenario: Scenario; setScenario: (s: Scenario) => void;
  day: number; setDay: (d: number) => void;
  dates: string[];
  fleet: Fleet | null;
  roads: RoadFeature[];
  pickups: Pickup[];
  summary: Summary | null;
  plan: Plan | null; planLoading: boolean; regeneratePlan: () => Promise<void>;
  selectedLot: string | null; setSelectedLot: (id: string | null) => void;
  /** status del acceso de un lote en el día elegido (peor tramo) */
  accessStatus: (lotId: string, d?: number) => RoadStatus;
  /** primer día con el acceso cortado/anegado (índice) o -1 */
  accessCutDay: (lotId: string) => number;
  loading: boolean;
  /** ONI de NOAA: el de la última corrida o, si falta la agenda, el de /api/enso */
  oni: number | null;
  /** APIs que no respondieron en esta sesión */
  issues: DataIssue[];
};
const SurcoCtx = createContext<Ctx | null>(null);
export const useSurco = () => {
  const c = useContext(SurcoCtx);
  if (!c) throw new Error("useSurco fuera de SurcoProvider");
  return c;
};

const RANK: Record<RoadStatus, number> = { ok: 0, riesgo: 1, cortado: 2, anegado: 3 };

export function SurcoProvider({ children }: { children: React.ReactNode }) {
  const [scenario, setScenario] = useState<Scenario>("nino");
  const [day, setDay] = useState(0);
  const [fleet, setFleet] = useState<Fleet | null>(null);
  const [roads, setRoads] = useState<RoadFeature[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [selectedLot, setSelectedLot] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [issues, setIssues] = useState<DataIssue[]>([]);
  const [ensoOni, setEnsoOni] = useState<number | null>(null);

  const load = useCallback(<T,>(source: string, url: string, use: (d: T) => void) =>
    getJson<T>(url)
      .then(({ data, cachedAt }) => {
        use(data);
        setIssues((xs) => [...xs.filter((x) => x.source !== source), ...(cachedAt ? [{ source, cachedAt }] : [])]);
      })
      .catch(() => setIssues((xs) => [...xs.filter((x) => x.source !== source), { source, cachedAt: null }])), []);

  useEffect(() => {
    Promise.allSettled([
      load<Fleet>("flota", "/api/fleet", setFleet),
      load<{ pickups?: Pickup[]; summary?: Summary }>("agenda", "/api/schedule", (d) => { setPickups(d.pickups ?? []); setSummary(d.summary ?? null); }),
      load<{ oni?: number }>("índice El Niño", "/api/enso", (e) => setEnsoOni(typeof e.oni === "number" ? e.oni : null)),
      // el plan es opcional: si no hay, la pantalla ofrece generarlo
      fetch("/api/plan").then((r) => (r.ok ? r.json() : null)).then((p) => p && !p.error && setPlan(p)).catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [load]);
  useEffect(() => {
    load<{ features?: RoadFeature[] }>("caminos", `/api/roads?scenario=${scenario}`, (g) => setRoads(g.features ?? []));
  }, [scenario, load]);

  const roadIndex = useMemo(() => new Map(roads.map((r) => [r.properties.id, r])), [roads]);
  const lotIndex = useMemo(() => new Map((fleet?.clients ?? []).flatMap((c) => c.lots.map((l) => [l.id, l]))), [fleet]);

  const accessStatus = useCallback((lotId: string, d = day): RoadStatus => {
    const lot = lotIndex.get(lotId);
    if (!lot) return "ok";
    return lot.accessRoadIds.reduce<RoadStatus>((acc, rid) => {
      const s = roadIndex.get(rid)?.properties.days[d]?.status ?? "ok";
      return RANK[s] > RANK[acc] ? s : acc;
    }, "ok");
  }, [lotIndex, roadIndex, day]);
  const accessCutDay = useCallback((lotId: string) => {
    const n = summary?.dates.length ?? 16;
    for (let i = 0; i < n; i++) { const s = accessStatus(lotId, i); if (s === "cortado" || s === "anegado") return i; }
    return -1;
  }, [accessStatus, summary]);

  const regeneratePlan = useCallback(async () => {
    setPlanLoading(true);
    try {
      const r = await fetch("/api/plan", { method: "POST" });
      if (r.ok) setPlan(await r.json());
    } finally {
      setPlanLoading(false);
    }
  }, []);

  const value: Ctx = {
    scenario, setScenario, day, setDay, dates: summary?.dates ?? roads[0]?.properties.days.map((d) => d.date) ?? [],
    fleet, roads, pickups, summary, plan, planLoading, regeneratePlan,
    selectedLot, setSelectedLot, accessStatus, accessCutDay, loading, issues, oni: summary?.oni ?? ensoOni,
  };
  return <SurcoCtx.Provider value={value}>{children}</SurcoCtx.Provider>;
}
