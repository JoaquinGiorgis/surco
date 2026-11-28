"use client";
import type { Map as MapLibreMap } from "maplibre-gl";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Fleet, Pickup, Scenario } from "@/lib/logistics";
import type { RunSummary } from "@/lib/queries";
import type { EnsoStatus } from "@/lib/types";

/** Día del mapa: una fecha YYYY-MM-DD o "all" (los 16 días). */
export type MapDay = string | "all";

export interface Schedule {
  summary: RunSummary | null;
  pickups: Pickup[];
}

interface Shell {
  /** "nino" = Réplica El Niño · abr 2024 (default) · "base" = Pronóstico real */
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
  day: MapDay;
  setDay: (d: MapDay) => void;
  /** datos compartidos por todas las pantallas (se piden una vez en el layout) */
  enso: EnsoStatus | null;
  fleet: Fleet | null;
  schedule: Schedule | null;
  /** estado de carga por fuente: null = cargando, false = falló */
  ok: { enso: boolean | null; fleet: boolean | null; schedule: boolean | null };
  /** instancia de MapLibre del fondo: las pantallas agregan sus capas acá */
  map: MapLibreMap | null;
  setMap: (m: MapLibreMap | null) => void;
  navOpen: boolean;
  setNavOpen: (o: boolean) => void;
}

const Ctx = createContext<Shell | null>(null);

export function useShell() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useShell() fuera de <ShellProvider>");
  return c;
}

/** Mismo texto en todas las pantallas (ver docs/ONBOARDING.md): nunca "pronóstico El Niño". */
export const SCENARIO_LABEL: Record<Scenario, string> = { nino: "Réplica El Niño · abr 2024", base: "Pronóstico real" };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [scenario, setScenario] = useState<Scenario>("nino");
  const [day, setDayState] = useState<MapDay | null>(null);
  const [enso, setEnso] = useState<EnsoStatus | null>(null);
  const [fleet, setFleet] = useState<Fleet | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [ok, setOk] = useState<Shell["ok"]>({ enso: null, fleet: null, schedule: null });
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    const load = <T,>(key: keyof Shell["ok"], url: string, set: (v: T) => void) =>
      getJson<T>(url)
        .then((v) => {
          set(v);
          setOk((o) => ({ ...o, [key]: true }));
        })
        .catch(() => setOk((o) => ({ ...o, [key]: false })));
    load<EnsoStatus>("enso", "/api/enso", setEnso);
    load<Fleet>("fleet", "/api/fleet", setFleet);
    load<Schedule>("schedule", "/api/schedule", setSchedule);
  }, []);

  // por defecto el mapa arranca en el día crítico (si lo hay) o en hoy
  const summary = schedule?.summary ?? null;
  const defaultDay: MapDay = summary?.criticalDate ?? summary?.dates[0] ?? "all";
  const value = useMemo<Shell>(
    () => ({ scenario, setScenario, day: day ?? defaultDay, setDay: setDayState, enso, fleet, schedule, ok, map, setMap, navOpen, setNavOpen }),
    [scenario, day, defaultDay, enso, fleet, schedule, ok, map, navOpen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
