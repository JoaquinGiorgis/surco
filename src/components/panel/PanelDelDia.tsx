"use client";
import { ArrowRight, Check, CloudSun, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { BUTTON_ICON_SIZE, Button, KPI, PickupCard, buttonClasses } from "@/components/ui";
import { SidePanel } from "@/components/shell/SidePanel";
import { SCENARIO_LABEL, useShell } from "@/components/shell/ShellContext";
import { NetworkStrip } from "./NetworkStrip";
import { RoadCallout } from "./RoadCallout";
import { dayName, dayShort, lotRows, networkDays, nextPickup, priorities, tons, type RoadFeature } from "./roads";
import { usePanelMap, useRoads } from "./usePanelMap";

const usdM = (n: number) => `$${(n / 1e6).toFixed(1).replace(".", ",")}M`;

/** Panel del día (#11, Figma 7-3): mapa de transitabilidad + retiros recomendados. */
export function PanelDelDia() {
  const { map, scenario, setScenario, day, setDay, fleet, schedule, ok } = useShell();
  const { roads, error: roadsError } = useRoads(scenario);

  const roadsById = useMemo(() => new Map<number, RoadFeature>((roads?.features ?? []).map((f) => [f.id, f])), [roads]);
  const dates = useMemo(() => roads?.features[0]?.properties.days.map((d) => d.date) ?? [], [roads]);
  const dayIdx = day === "all" ? null : dates.includes(day) ? dates.indexOf(day) : null;

  const rows = useMemo(() => (fleet && roads ? lotRows(fleet.clients, roadsById, dates.length) : []), [fleet, roads, roadsById, dates.length]);
  const prio = useMemo(() => priorities(rows), [rows]);
  const network = useMemo(() => (rows.length ? networkDays(rows, roadsById, dates) : null), [rows, roadsById, dates]);
  const accessOf = useMemo(() => {
    const m = new Map<number, string>();
    rows.forEach((r) => r.lot.accessRoadIds.forEach((id) => !m.has(id) && m.set(id, r.client.farm)));
    return m;
  }, [rows]);

  const [road, setRoad] = useState<{ id: number; lngLat: [number, number] } | null>(null);
  const [selectedLot, setSelectedLot] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  // al cambiar de escenario se cierran el callout y la selección
  const [prevScenario, setPrevScenario] = useState(scenario);
  if (prevScenario !== scenario) {
    setPrevScenario(scenario);
    setRoad(null);
    setSelectedLot(null);
  }

  const onRoad = useCallback((id: number, lngLat: [number, number]) => setRoad({ id, lngLat }), []);
  const onLot = useCallback((lotId: string) => {
    setSelectedLot(lotId);
    document.getElementById(`lote-${lotId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  usePanelMap({ map, roads, dayIdx, rows, priority: prio, onRoad, onLot });

  const flyTo = (center: [number, number]) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map?.flyTo({ center, zoom: Math.max(map.getZoom(), 12.5), duration: reduce ? 0 : 800 });
  };

  const loading = !roadsError && ok.fleet !== false && ok.schedule !== false && (!roads || !fleet || !schedule);
  const failed = roadsError || ok.fleet === false || ok.schedule === false;
  const summary = schedule?.summary ?? null;
  const pickups = schedule?.pickups ?? [];

  const first = prio[0]?.cutIdx ?? null;
  const last = prio.length ? Math.max(...prio.map((r) => r.cutIdx!)) : null;
  const stakeT = prio.reduce((a, r) => a + r.lot.tonnes, 0);
  const peak = network?.reduce((a, d) => (d.rainMm > a.rainMm ? d : a), network[0]);
  const clientsAtRisk = new Set(pickups.filter((p) => p.status === "en_riesgo").map((p) => p.clientId)).size;
  const nClients = fleet?.clients.length ?? 0;
  const nAtStake = new Set(prio.map((r) => r.client.id)).size;

  const strip = <NetworkStrip days={network} day={day} onDay={setDay} />;

  return (
    <>
      {/* tira de días: flota abajo en desktop; en pantallas chicas va dentro del panel */}
      <div className="glass-dark pointer-events-auto absolute bottom-0 left-0 hidden rounded-panel p-4 xl:right-[356px] xl:block 2xl:right-[396px]">{strip}</div>

      {map && road && roadsById.get(road.id) && (
        <RoadCallout map={map} road={roadsById.get(road.id)!} lngLat={road.lngLat} dayIdx={dayIdx} accessOf={accessOf.get(road.id) ?? null} onClose={() => setRoad(null)} />
      )}

      <SidePanel label="Retiros recomendados">
        <div className="mb-4 xl:hidden">{strip}</div>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-grass-500">Retiros recomendados · semana</p>

        {failed ? (
          <div role="alert" className="mt-3 rounded-card border border-cut/50 bg-cut/10 p-4 text-[14px]">
            <p className="flex items-center gap-2 font-bold">
              <TriangleAlert size={16} className="text-cut" aria-hidden /> No pudimos cargar los datos del panel
            </p>
            <p className="mt-1 text-on-dark/80">
              {[roadsError && "caminos", ok.fleet === false && "flota", ok.schedule === false && "agenda"].filter(Boolean).join(", ")}. Probá recargar en un rato.
            </p>
          </div>
        ) : loading ? (
          <div className="mt-3 space-y-3" aria-busy="true" aria-label="Cargando el panel">
            <div className="h-16 animate-pulse rounded-card bg-white/8 motion-reduce:animate-none" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="h-24 animate-pulse rounded-card bg-white/8 motion-reduce:animate-none" />
              <div className="h-24 animate-pulse rounded-card bg-white/8 motion-reduce:animate-none" />
            </div>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-card bg-white/6 motion-reduce:animate-none" />
            ))}
          </div>
        ) : first === null ? (
          <>
            <h1 className="mt-2 text-[30px] font-bold leading-[1.1] tracking-title">Sin cortes en los próximos 16 días</h1>
            <p className="mt-2 text-[14px] leading-snug text-on-dark/80">
              Con el escenario «{SCENARIO_LABEL[scenario]}» los caminos de tus {nClients} clientes siguen transitables. Podés retirar según la agenda normal.
            </p>
            {scenario === "base" && (
              <Button variant="glass" icon={CloudSun} className="mt-4 self-start" onClick={() => setScenario("nino")}>
                Ver la réplica El Niño · abr 2024
              </Button>
            )}
          </>
        ) : (
          <>
            <h1 className="mt-2 text-[30px] font-bold leading-[1.1] tracking-title">
              Sacá {tons(stakeT)} t antes del {dayName(dates[first])}
            </h1>
            <p className="mt-2 text-[14px] leading-snug text-on-dark/80">
              {scenario === "nino" ? "Si se repite la lluvia de abril 2024, caen" : "El pronóstico marca"} hasta {Math.round(peak?.rainMm ?? 0)} mm el {dayShort(peak!.date)}. {nAtStake} de tus {nClients} clientes pierden el
              acceso {first === last ? `el ${dayShort(dates[first])}` : `entre el ${dayShort(dates[first])} y el ${dayShort(dates[last!])}`}.
            </p>

            {scenario === "nino" && summary && (
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <KPI label="Ton. en riesgo" value={`${tons(summary.tonnesAtRisk)} t`} hint={`${clientsAtRisk} ${clientsAtRisk === 1 ? "cliente" : "clientes"} no llegan`} tone={summary.tonnesAtRisk > 0 ? "cut" : "default"} />
                <KPI label="USD en juego" value={usdM(summary.usdAtStake)} hint="grano en juego" />
              </div>
            )}

            <ol className="mt-3 space-y-2.5" aria-label="Retiros por prioridad">
              {prio.map((r, i) => {
                const p = scenario === "nino" ? nextPickup(pickups, r.lot.id) : null;
                const cutDate = dates[r.cutIdx!];
                return (
                  <li key={r.lot.id} id={`lote-${r.lot.id}`} className={`rounded-card transition-shadow ${selectedLot === r.lot.id ? "ring-2 ring-grass-500" : ""}`}>
                    <PickupCard
                      priority={i + 1}
                      title={r.client.farm}
                      detail={`${r.lot.name} · ${r.lot.dirtKm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km de tierra · ${tons(r.lot.tonnes)} t ${r.lot.crop}`}
                      cut={{ status: r.access[r.cutIdx!], label: `Corta ${dayShort(cutDate).split(" ")[0]}` }}
                      date={p?.date ?? cutDate}
                      from={p?.from ?? "—"}
                      to={p?.to ?? "—"}
                      trucks={p?.truckIds.length ?? 0}
                      movedByNino={p?.movedByNino}
                      onClick={() => {
                        setSelectedLot(r.lot.id);
                        flyTo(r.centroid);
                      }}
                    />
                  </li>
                );
              })}
            </ol>
          </>
        )}

        <div className="sticky -bottom-5 -mx-5 -mb-5 mt-auto flex gap-2.5 bg-gradient-to-t from-ink-900/90 via-ink-900/70 to-transparent px-5 pb-5 pt-6">
          <Link href="/plan" className={buttonClasses("glass")}>
            <Sparkles size={BUTTON_ICON_SIZE.md} strokeWidth={2.25} aria-hidden /> Plan IA
          </Link>
          <Button icon={confirmed ? Check : ArrowRight} className="flex-1" onClick={() => setConfirmed(true)} disabled={!prio.length || confirmed} aria-live="polite">
            {confirmed ? "Plan confirmado" : "Confirmar plan"}
          </Button>
        </div>
      </SidePanel>
    </>
  );
}
