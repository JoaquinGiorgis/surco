"use client";
import { CloudRain, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { DayCell, KPI, PickupCard, shortDay } from "@/components/ui";
import type { RoadStatus } from "@/lib/logistics";
import { useSurco } from "./SurcoProvider";

/** Figma "01 · Panel del día": retiros recomendados a la derecha y la red de caminos por día abajo. */
export default function PanelDelDia() {
  const { fleet, pickups, summary, roads, day, setDay, dates, setSelectedLot, accessCutDay, plan, loading, issues } = useSurco();
  // sin agenda (y sin copia guardada) no mostramos ceros que parezcan "no pasa nada"
  const agendaDown = !loading && !summary && issues.some((i) => i.source === "agenda" && !i.cachedAt);

  const lots = useMemo(() => new Map((fleet?.clients ?? []).flatMap((c) => c.lots.map((l) => [l.id, { ...l, farm: c.farm }]))), [fleet]);

  // un retiro por lote (el próximo programado), ordenado por prioridad de la agenda
  const next = useMemo(() => {
    const seen = new Set<string>();
    return pickups.filter((p) => p.status === "programado" && !seen.has(p.lotId) && seen.add(p.lotId));
  }, [pickups]);
  const atRisk = pickups.filter((p) => p.status === "en_riesgo");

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
      return { date: dates[i] ?? "", rainMm: cnt ? rain / cnt : 0, status, blockedKm };
    });
  }, [roads, dates]);

  const critical = summary?.criticalDate ? shortDay(summary.criticalDate) : null;
  const today = network[day];
  const fmtT = (t: number) => Math.round(t).toLocaleString("es-AR");

  return (
    <>
      {/* panel derecho */}
      <section className="glass-dark pointer-events-auto absolute bottom-4 right-4 top-4 flex w-[380px] flex-col gap-3.5 overflow-y-auto rounded-panel px-5 pb-4 pt-5" aria-label="Retiros recomendados">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Retiros recomendados · semana</p>
        <h1 className="text-[26px] font-bold leading-[1.08] tracking-display">
          {summary && critical ? <>Sacá {fmtT(summary.tonnesAtStake)} t antes del {critical}</> : loading ? "Cargando…" : agendaDown ? "No pudimos cargar la agenda" : "Sin cortes previstos"}
        </h1>
        <p className="text-[14px] leading-snug text-on-dark/68">
          {summary ? <>Si se repite la lluvia de abril 2024, el {critical} quedan cortados {fmtT(summary.cutRoadsKm)} km de caminos de tierra.</> : null}
          {agendaDown && <>El mapa y los caminos se siguen viendo. Los retiros y las toneladas vuelven cuando responda el servidor.</>}
        </p>
        {!agendaDown && <div className="grid grid-cols-2 gap-2.5">
          <KPI label="No salen sin plan" value={`${fmtT(summary?.tonnesAtRisk ?? 0)} t`} hint={`${atRisk.length} lotes`} tone="warn" />
          <KPI label="En juego" value={`US$${((summary?.usdAtStake ?? 0) / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })}M`} hint="grano detrás de tierra" tone="nino" />
        </div>}
        <div className="flex flex-col gap-2" aria-busy={loading}>
          {loading && Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[104px] animate-pulse rounded-card bg-white/6 motion-reduce:animate-none" />)}
          {!loading && !agendaDown && !next.length && <p className="rounded-card bg-white/6 px-4 py-3 text-[14px] text-on-dark/68">No hay retiros programados. Cargá un cliente para empezar.</p>}
          {next.slice(0, 6).map((p, i) => {
            const lot = lots.get(p.lotId);
            const cut = accessCutDay(p.lotId);
            return (
              <PickupCard key={p.id} priority={i + 1} title={lot?.farm ?? p.lotId}
                detail={`${lot?.name ?? ""} · ${lot?.dirtKm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km de tierra · ${fmtT(lot?.tonnes ?? 0)} t ${lot?.crop ?? ""}`}
                cut={cut >= 0 ? { status: "cortado", label: `Corta ${shortDay(dates[cut]).toLowerCase()}` } : { status: "ok", label: "Sin corte" }}
                date={p.date} from={p.from} to={p.to} trucks={p.truckIds.length} movedByNino={p.movedByNino}
                onClick={() => setSelectedLot(p.lotId)} />
            );
          })}
        </div>
        <div className="mt-auto flex gap-2 pt-2">
          <Link href="/app/plan" className="glass-clear flex items-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-bold"><Sparkles size={16} />Plan IA</Link>
          <a href={`https://wa.me/?text=${encodeURIComponent(plan?.mensajeChoferes ?? "Plan de retiros de la semana")}`} target="_blank" rel="noreferrer"
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-grass-500 px-4 py-2.5 text-[14px] font-bold text-ink-900"><Send size={16} />Mandar a choferes</a>
        </div>
      </section>

      {/* red de caminos por día */}
      <section className="glass-dark pointer-events-auto absolute bottom-4 left-[264px] right-[412px] rounded-panel px-4 pb-3 pt-3" aria-label="Transitabilidad de la red, día por día">
        <div className="mb-2 flex items-center gap-2 text-[12px]">
          <CloudRain size={15} className="text-grass-500" />
          <span className="font-bold uppercase tracking-[0.1em] text-on-dark/80">Tu red de caminos · próximos días</span>
          {today?.date && <span className="ml-auto text-on-dark/68">{shortDay(today.date)} · {today.rainMm.toFixed(0)} mm · {fmtT(today.blockedKm)} km cortados</span>}
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {network.map((d, i) => d.date && <DayCell key={d.date} date={d.date} rainMm={d.rainMm} status={d.status} selected={i === day} onSelect={() => setDay(i)} />)}
        </div>
      </section>
    </>
  );
}
