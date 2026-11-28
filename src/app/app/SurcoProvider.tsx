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
  demoStorm?: { date: string; mm: number } | null;
};
export type Plan = {
  resumen: string; nivelRiesgo: "bajo" | "medio" | "alto" | "critico";
  acciones: { cuando: string; accion: string; porque: string; evitaArs: number }[];
  mensajeChoferes: string; mensajeProductores: string; captions: { dia: number; texto: string }[];
  generatedAt?: string; model?: string;
};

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
};
const SurcoCtx = createContext<Ctx | null>(null);
export const useSurco = () => {
  const c = useContext(SurcoCtx);
  if (!c) throw new Error("useSurco fuera de SurcoProvider");
  return c;
};

const RANK: Record<RoadStatus, number> = { ok: 0, riesgo: 1, cortado: 2, anegado: 3 };

export function SurcoProvider({ children }: { children: React.ReactNode }) {
  // por defecto el pronóstico real (Open-Meteo); el escenario El Niño queda a un toque en el panel
  const [scenario, setScenario] = useState<Scenario>("base");
  const [day, setDay] = useState(0);
  const [fleet, setFleet] = useState<Fleet | null>(null);
  const [roads, setRoads] = useState<RoadFeature[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [selectedLot, setSelectedLot] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/fleet").then((r) => r.json()).then(setFleet),
      fetch("/api/schedule").then((r) => r.json()).then((d) => { setPickups(d.pickups ?? []); setSummary(d.summary ?? null); }),
      fetch("/api/plan").then((r) => (r.ok ? r.json() : null)).then((p) => p && !p.error && setPlan(p)),
    ]).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    fetch(`/api/roads?scenario=${scenario}`).then((r) => r.json()).then((g) => setRoads(g.features ?? []));
  }, [scenario]);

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
    scenario, setScenario, day, setDay, dates: summary?.dates ?? [],
    fleet, roads, pickups, summary, plan, planLoading, regeneratePlan,
    selectedLot, setSelectedLot, accessStatus, accessCutDay, loading,
  };
  return <SurcoCtx.Provider value={value}>{children}</SurcoCtx.Provider>;
}
