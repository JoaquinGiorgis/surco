"use client";
import { Loader2, Plus, Sparkles, TriangleAlert, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Button, ROAD_STATUS, pickupWindow, shortDay } from "@/components/ui";
import type { Pickup, RoadStatus } from "@/lib/logistics";
import { useSurco } from "../SurcoProvider";

/** Figma "Agenda" (9:203): camiones × días, con los retiros adelantados por El Niño. */
export default function AgendaPage() {
  const router = useRouter();
  const { fleet, pickups, roads, dates, regeneratePlan, planLoading, setSelectedLot, loading } = useSurco();

  const farms = useMemo(() => new Map((fleet?.clients ?? []).flatMap((c) => c.lots.map((l) => [l.id, { farm: c.farm, lot: l.name }]))), [fleet]);
  const trucks = fleet?.trucks ?? [];

  const cols = useMemo(() => (dates.length ? dates : []).slice(0, 16), [dates]);

  // estado de la red por día: lluvia promedio y % de km de tierra cortados
  const network = useMemo(
    () =>
      cols.map((date, i) => {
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
        const cutShare = blockedKm / (dirtKm || 1);
        const status: RoadStatus = cutShare > 0.15 ? "cortado" : (blockedKm + riskKm) / (dirtKm || 1) > 0.1 ? "riesgo" : "ok";
        return { date, rainMm: cnt ? rain / cnt : 0, status, cut: cutShare > 0.15 };
      }),
    [roads, cols],
  );

  // retiros con camión, indexados por camión+fecha
  const byCell = useMemo(() => {
    const m = new Map<string, Pickup[]>();
    for (const p of pickups) {
      if (p.status === "en_riesgo") continue;
      for (const t of p.truckIds) {
        const k = `${t}|${p.date}`;
        const arr = m.get(k) ?? [];
        arr.push(p);
        m.set(k, arr);
      }
    }
    for (const arr of m.values()) arr.sort((a, b) => a.from.localeCompare(b.from));
    return m;
  }, [pickups]);

  const atRisk = pickups.filter((p) => p.status === "en_riesgo");
  const moved = pickups.filter((p) => p.movedByNino);
  const cutDays = network.filter((d) => d.cut);
  const fmtT = (t: number) => Math.round(t).toLocaleString("es-AR");

  const openLot = (lotId: string) => {
    setSelectedLot(lotId);
    router.push("/app");
  };

  return (
    <section
      className="glass-dark pointer-events-auto absolute bottom-4 left-[264px] right-4 top-[76px] flex flex-col gap-4 overflow-auto rounded-panel px-6 pb-5 pt-5"
      aria-label="Agenda de retiros"
    >
      {/* encabezado */}
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Semana · {trucks.length} camiones</p>
          <h1 className="text-[28px] font-bold leading-[1.08] tracking-display">Agenda de retiros</h1>
        </div>
        <Button variant="glass" size="sm" icon={planLoading ? Loader2 : Sparkles} onClick={() => void regeneratePlan()} disabled={planLoading}
          className={planLoading ? "[&>svg]:animate-spin" : ""}>
          {planLoading ? "Reprogramando… (~45 s)" : "Reprogramar con IA"}
        </Button>
        <Link href="/app/clientes" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-grass-500 px-4 text-[13px] font-bold text-ink-900 hover:brightness-110">
          <Plus size={15} strokeWidth={2.25} aria-hidden />Nuevo retiro
        </Link>
      </header>

      {/* banner El Niño */}
      {moved.length > 0 && (
        <div className="flex items-center gap-3 rounded-card border border-nino/50 bg-nino/14 px-4 py-3 text-[14px]">
          <TriangleAlert size={18} className="shrink-0 text-nino" aria-hidden />
          <p>
            {cutDays.length > 0 ? (
              <>Del <b>{shortDay(cutDays[0].date).toLowerCase()}</b> al <b>{shortDay(cutDays[cutDays.length - 1].date).toLowerCase()}</b> se cortan caminos de tierra. </>
            ) : null}
            Movimos <b>{moved.length} retiros</b> antes del corte.
          </p>
        </div>
      )}

      {loading && !fleet ? (
        <p className="text-on-dark/68">Cargando agenda…</p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-white/10">
          <div className="grid min-w-max" style={{ gridTemplateColumns: `180px repeat(${network.length}, 132px)` }}>
            {/* cabecera de días */}
            <div className="sticky left-0 z-20 border-b border-white/10 bg-ink-900/85 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-on-dark/46 backdrop-blur">
              Camión
            </div>
            {network.map((d) => (
              <div key={d.date} className={`border-b border-l border-white/10 px-2.5 py-2 ${d.cut ? "bg-cut/12" : ""}`}>
                <div className="flex items-baseline justify-between">
                  <span className="text-[13px] font-bold">{shortDay(d.date)}</span>
                  <span className="font-mono text-[11px] text-on-dark/68">{d.rainMm.toFixed(0)} mm</span>
                </div>
                <div className="mt-1.5 h-1 rounded-full" style={{ background: ROAD_STATUS[d.status].hex }} />
                {d.cut && <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.08em] text-cut">Tierra cortada</p>}
              </div>
            ))}

            {/* filas por camión */}
            {trucks.map((t) => (
              <Row key={t.id}>
                <div className="sticky left-0 z-10 border-b border-white/8 bg-ink-900/85 px-3 py-2 backdrop-blur">
                  <p className="font-mono text-[13px] font-bold">{t.plate}</p>
                  <p className="truncate text-[12px] text-on-dark/68">{t.driver}</p>
                </div>
                {network.map((d) => {
                  const cell = byCell.get(`${t.id}|${d.date}`) ?? [];
                  return (
                    <div key={d.date} className={`flex flex-col gap-1 border-b border-l border-white/8 p-1 ${d.cut ? "bg-cut/8" : ""}`}>
                      {cell.map((p) => {
                        const f = farms.get(p.lotId);
                        const perTruck = p.tonnes / (p.truckIds.length || 1);
                        return (
                          <button key={p.id} type="button" onClick={() => openLot(p.lotId)} title={p.reason ?? undefined}
                            className={`rounded-chip px-2 py-1.5 text-left transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-grass-500 ${
                              p.movedByNino ? "bg-grass-500 text-ink-900" : "border border-grass-500/40 bg-grass-500/18 text-on-dark"
                            }`}>
                            <p className="truncate text-[12px] font-bold leading-tight">{p.movedByNino && "✦ "}{f?.farm ?? p.lotId}</p>
                            <p className={`font-mono text-[11px] ${p.movedByNino ? "text-ink-900/75" : "text-on-dark/68"}`}>
                              {pickupWindow(p.from, p.to) ?? "—"} · {fmtT(perTruck)} t
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </Row>
            ))}
          </div>
        </div>
      )}

      {/* retiros que no llegan */}
      {atRisk.length > 0 && (
        <div className="rounded-card border border-warn/45 bg-warn/10 px-4 py-3">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-bold">
            <Warehouse size={16} className="text-warn" aria-hidden />
            No llegan antes del corte → embolsar en loma
            <span className="ml-auto font-mono text-[12px] text-on-dark/68">{fmtT(atRisk.reduce((s, p) => s + p.tonnes, 0))} t</span>
          </p>
          <ul className="flex flex-wrap gap-2">
            {atRisk.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => openLot(p.lotId)}
                  className="rounded-chip border border-white/14 bg-white/5 px-3 py-1.5 text-left text-[13px] transition hover:bg-white/10">
                  <b>{farms.get(p.lotId)?.farm ?? p.lotId}</b>
                  <span className="ml-2 font-mono text-on-dark/68">{fmtT(p.tonnes)} t · corta {shortDay(p.date).toLowerCase()}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* leyenda */}
      <footer className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-on-dark/68">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-[4px] bg-grass-500" />✦ Adelantado por El Niño</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-[4px] border border-grass-500/40 bg-grass-500/18" />Retiro programado</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-[4px] bg-cut/30" />Tierra cortada (&gt;15% de km)</span>
        {(["ok", "riesgo", "cortado"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5"><span className="h-1 w-5 rounded-full" style={{ background: ROAD_STATUS[s].hex }} />{ROAD_STATUS[s].label}</span>
        ))}
      </footer>
    </section>
  );
}

/** fila del grid (display: contents para que las celdas caigan en la grilla) */
function Row({ children }: { children: React.ReactNode }) {
  return <div className="contents">{children}</div>;
}
