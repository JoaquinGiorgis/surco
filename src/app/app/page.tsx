"use client";
import { CloudRain, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DayCell, KPI, PickupCard, shortDay } from "@/components/ui";
import { FALLBACK_PRICES } from "@/lib/agro";
import type { RoadStatus } from "@/lib/logistics";
import { PortCard } from "./PortCard";
import { useSurco } from "./SurcoProvider";

const CROP: Record<string, string> = { trigo: "trigo", soja: "soja", maiz: "maíz", girasol: "girasol" };
const price = (crop: string) => FALLBACK_PRICES[crop as keyof typeof FALLBACK_PRICES] ?? FALLBACK_PRICES.trigo;

/** Figma "01 · Panel del día": retiros recomendados a la derecha y la red de caminos por día abajo. */
export default function PanelDelDia() {
  const { fleet, pickups, summary, roads, day, setDay, dates, setSelectedLot, accessCutDay, accessStatus, scenario, setScenario, plan, loading } = useSurco();
  const real = scenario === "base";

  const lots = useMemo(() => new Map((fleet?.clients ?? []).flatMap((c) => c.lots.map((l) => [l.id, { ...l, farm: c.farm }]))), [fleet]);

  // un retiro por lote (el próximo programado), ordenado por prioridad de la agenda
  const next = useMemo(() => {
    const seen = new Set<string>();
    return pickups.filter((p) => p.status === "programado" && !seen.has(p.lotId) && seen.add(p.lotId));
  }, [pickups]);
  const atRisk = pickups.filter((p) => p.status === "en_riesgo");

  // reportes de la comunidad sobre el acceso de cada lote: el más grave va como etiqueta en la tarjeta del retiro
  const [reports, setReports] = useState<{ roadId: number | null; status: string }[]>([]);
  useEffect(() => {
    const load = () => fetch("/api/reports").then((r) => r.json()).then((d) => setReports(d.reports ?? [])).catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);
  const reportOf = (lotId: string) => {
    const ids = new Set(lots.get(lotId)?.accessRoadIds ?? []);
    const st = reports.filter((r) => r.roadId != null && ids.has(r.roadId)).map((r) => r.status);
    return st.includes("intransitable") ? { status: "cortado" as const, label: "Reportado intransitable" }
      : st.includes("complicado") ? { status: "riesgo" as const, label: "Reportado complicado" }
      : st.includes("pasable") ? { status: "ok" as const, label: "Reportado pasable" } : undefined;
  };

  // estado de la red por día: lluvia promedio y % de km de tierra bloqueados
  const network = useMemo(() => {
    const n = dates.length || 16;
    return Array.from({ length: n }, (_, i) => {
      let rain = 0, cnt = 0, dirtKm = 0, blockedKm = 0, riskKm = 0;
      for (const r of roads) {
        const d = r.properties.days[i];
        if (!d) continue;
        rain += d.rainMm; cnt++;
        if (r.properties.surface === "asfalto") continue;
        dirtKm += r.properties.lengthKm;
        if (d.status === "cortado" || d.status === "anegado") blockedKm += r.properties.lengthKm;
        else if (d.status === "riesgo") riskKm += r.properties.lengthKm;
      }
      const status: RoadStatus = blockedKm / (dirtKm || 1) > 0.5 && dates[i] && roads.some((r) => r.properties.days[i]?.status === "anegado") ? "anegado"
        : blockedKm / (dirtKm || 1) > 0.15 ? "cortado" : (blockedKm + riskKm) / (dirtKm || 1) > 0.1 ? "riesgo" : "ok";
      return { date: dates[i] ?? "", rainMm: cnt ? rain / cnt : 0, status, blockedKm, riskKm };
    });
  }, [roads, dates]);

  // lotes cuyo acceso se corta: el título usa el PRIMER corte (no el pico) y el valor usa el precio de cada cultivo
  const cutLots = [...lots.values()].map((l) => ({ l, cut: accessCutDay(l.id) })).filter((x) => x.cut >= 0);
  const firstCut = cutLots.length ? Math.min(...cutLots.map((x) => x.cut)) : -1;
  // todo sale de los caminos del escenario elegido (no del resumen del escenario El Niño)
  const argmax = (f: (d: (typeof network)[number]) => number) => network.reduce((b, d, i) => (f(d) > f(network[b]) ? i : b), 0);
  const peakIdx = argmax((d) => d.blockedKm), riskIdx = argmax((d) => d.riskKm), rainIdx = argmax((d) => d.rainMm);
  const lbl = (i: number) => (dates[i] ? shortDay(dates[i]).toLowerCase() : "");
  const hasCuts = (network[peakIdx]?.blockedKm ?? 0) > 0.5;
  const firstRisk = network.findIndex((d) => d.riskKm > 0.5);
  const peak = hasCuts ? lbl(peakIdx) : null;
  const critical = firstCut >= 0 && dates[firstCut] ? lbl(firstCut) : peak;
  const stakeT = cutLots.reduce((a, x) => a + x.l.tonnes, 0);
  const stakeUsd = cutLots.reduce((a, x) => a + x.l.tonnes * price(x.l.crop), 0);
  const today = network[day];
  const fmtT = (t: number) => Math.round(t).toLocaleString("es-AR");
  const fmtMm = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 0 });
  // primer día con el acceso del lote en riesgo (para la etiqueta de la tarjeta cuando no hay corte)
  const riskDay = (lotId: string) => dates.findIndex((_, i) => accessStatus(lotId, i) === "riesgo");

  return (
    <>
      {/* panel derecho */}
      <section className="glass-dark pointer-events-auto absolute bottom-4 right-4 top-4 flex w-[380px] flex-col gap-3.5 overflow-y-auto rounded-panel px-5 pb-4 pt-5" aria-label="Retiros recomendados">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Retiros recomendados · semana</p>
        </div>
        <div role="radiogroup" aria-label="Escenario de lluvia" className="-mt-1 grid grid-cols-2 gap-1 rounded-full bg-white/6 p-1 text-[12.5px] font-bold">
          {([["base", "Pronóstico real"], ["nino", "Escenario El Niño"]] as const).map(([k, t]) => (
            <button key={k} type="button" role="radio" aria-checked={scenario === k} onClick={() => setScenario(k)}
              title={k === "base" ? "Open-Meteo, próximos 16 días" : "La lluvia real de abril 2024 (El Niño) sobre los próximos 16 días"}
              className={`rounded-full px-3 py-1.5 transition ${scenario === k ? (k === "base" ? "bg-grass-500 text-ink-900" : "bg-[#FF6B1A] text-ink-900") : "text-on-dark/70 hover:text-on-dark"}`}>{t}</button>
          ))}
        </div>
        <h1 className="text-[26px] font-bold leading-[1.08] tracking-display">
          {loading || !roads.length ? "Cargando…"
            : critical ? <>Sacá {fmtT(stakeT)} t antes del {critical}</>
            : firstRisk >= 0 ? <>Llueve el {lbl(rainIdx)}: caminos en riesgo</>
            : "Sin cortes en 16 días"}
        </h1>
        <p className="text-[14px] leading-snug text-on-dark/68">
          {!roads.length ? null
            : critical ? <>{real ? "Con el pronóstico real" : "Con lluvias como las de abril 2024"}, los cortes empiezan el {critical} y el {peak} llegan a {fmtT(network[peakIdx].blockedKm)} km de caminos de tierra.</>
            : firstRisk >= 0 ? <>Pronóstico real: {fmtMm(network[rainIdx].rainMm)} mm el {lbl(rainIdx)}. Ningún camino de tierra se corta, pero el {lbl(riskIdx)} quedan {fmtT(network[riskIdx].riskKm)} km en riesgo: conviene retirar antes del {lbl(firstRisk)}.</>
            : <>Pronóstico real: {fmtMm(network[rainIdx]?.rainMm ?? 0)} mm como máximo. Los caminos de tierra aguantan.</>}
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          {critical ? (
            <>
              <KPI label="Sin plan quedan adentro" value={`${fmtT(real ? 0 : summary?.tonnesAtRisk ?? 0)} t`} hint={real ? "la flota llega" : `${atRisk.length} lotes`} tone="warn" />
              <KPI label="En riesgo" value={`US$${(stakeUsd / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })}M`} hint="valor del grano a sacar" tone="nino" />
            </>
          ) : (
            <>
              <KPI label="Lluvia máxima" value={`${fmtMm(network[rainIdx]?.rainMm ?? 0)} mm`} hint={lbl(rainIdx)} tone="warn" />
              <KPI label="Caminos en riesgo" value={`${fmtT(network[riskIdx]?.riskKm ?? 0)} km`} hint={firstRisk >= 0 ? `desde el ${lbl(firstRisk)}` : "ninguno"} tone="nino" />
            </>
          )}
        </div>
        <div className="flex flex-col gap-2" aria-busy={loading}>
          {loading && Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[104px] animate-pulse rounded-card bg-white/6 motion-reduce:animate-none" />)}
          {!loading && !next.length && <p className="rounded-card bg-white/6 px-4 py-3 text-[14px] text-on-dark/68">No hay retiros programados. Cargá un cliente para empezar.</p>}
          {next.slice(0, 6).map((p, i) => {
            const lot = lots.get(p.lotId);
            const cut = accessCutDay(p.lotId);
            return (
              <PickupCard key={p.id} priority={i + 1} title={lot?.farm ?? p.lotId}
                detail={`${lot?.name ?? ""} · ${lot?.dirtKm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km de tierra · ${fmtT(lot?.tonnes ?? 0)} t ${CROP[lot?.crop ?? ""] ?? lot?.crop ?? ""}`}
                report={reportOf(p.lotId)}
                cut={cut >= 0 ? { status: "cortado", label: `Se corta ${lbl(cut)}` }
                  : riskDay(p.lotId) >= 0 ? { status: "riesgo", label: `Riesgo ${lbl(riskDay(p.lotId))}` } : { status: "ok", label: "Sin corte" }}
                date={p.date} from={p.from} to={p.to} trucks={p.truckIds.length} movedByNino={p.movedByNino}
                dest={p.destinationName?.replace("Puerto General San Martín", "Pto. Gral. San Martín")}
                onClick={() => setSelectedLot(p.lotId)} />
            );
          })}
        </div>
        <div className="mt-auto flex gap-2 pt-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(plan?.mensajeChoferes ?? "Plan de retiros de la semana")}`} target="_blank" rel="noreferrer"
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-grass-500 px-4 py-2.5 text-[14px] font-bold text-ink-900"><Send size={16} />Mandar a choferes</a>
        </div>
      </section>

      <PortCard network={network} pickups={pickups} />

      {/* red de caminos por día */}
      <section className="glass-dark pointer-events-auto absolute bottom-4 left-[264px] right-[412px] rounded-panel px-4 pb-3 pt-3" aria-label="Transitabilidad de la red, día por día">
        <div className="mb-2 flex items-center gap-2 text-[12px]">
          <CloudRain size={15} className="text-grass-500" />
          <span className="font-bold uppercase tracking-[0.1em] text-on-dark/80">Tu red de caminos · próximos días</span>
          {today && <span className="ml-auto text-on-dark/68">{shortDay(today.date)} · {today.rainMm.toFixed(0)} mm · {fmtT(today.blockedKm)} km cortados</span>}
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {network.map((d, i) => d.date && <DayCell key={d.date} date={d.date} rainMm={d.rainMm} status={d.status} selected={i === day} onSelect={() => setDay(i)} />)}
        </div>
      </section>
    </>
  );
}
