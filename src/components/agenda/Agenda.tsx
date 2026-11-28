"use client";
import { ChevronLeft, ChevronRight, Menu, Plus, Sparkles, TriangleAlert, Truck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Pickup, RoadStatus } from "@/lib/logistics";
import { isBlocked } from "@/lib/passability";
import { BUTTON_ICON_SIZE, IconButton, ROAD_STATUS, buttonClasses } from "@/components/ui";
import { useShell } from "@/components/shell/ShellContext";
import { dayShort, lotRows, networkDays, tons, type RoadFeature } from "@/components/panel/roads";
import { useRoads } from "@/components/panel/usePanelMap";

const BAR: Record<RoadStatus, string> = { ok: "bg-ok", riesgo: "bg-warn", cortado: "bg-cut", anegado: "bg-water" };
const DAYS_PER_PAGE = 7;

type Kind = "nino" | "confirmado" | "riesgo";
interface Block {
  key: string;
  kind: Kind;
  start: number; // índice de columna
  span: number;
  title: string;
  line: string;
  label: string; // texto completo para lectores de pantalla
}

const KIND_CLS: Record<Kind, string> = {
  nino: "bg-grass-500 text-ink-900 border-grass-500",
  confirmado: "bg-ok/14 text-on-dark border-ok/55",
  riesgo: "bg-warn/14 text-on-dark border-warn/60",
};

const listEs = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`);
const truckNo = (id: string) => `Camión ${id.replace(/\D/g, "").padStart(2, "0")}`;

/** Agenda de retiros (#12, Figma 9-203): camiones × días, con lo que El Niño obligó a mover. */
export function Agenda() {
  const { fleet, schedule, ok, setNavOpen } = useShell();
  // la agenda de /api/schedule se calcula con la réplica El Niño: los días se pintan con ese escenario
  const { roads, error: roadsError } = useRoads("nino");
  const [page, setPage] = useState(0);

  const roadsById = useMemo(() => new Map<number, RoadFeature>((roads?.features ?? []).map((f) => [f.id, f])), [roads]);
  const summary = schedule?.summary ?? null;
  const dates = useMemo(() => summary?.dates ?? roads?.features[0]?.properties.days.map((d) => d.date) ?? [], [summary, roads]);
  const rows = useMemo(() => (fleet && roads ? lotRows(fleet.clients, roadsById, dates.length) : []), [fleet, roads, roadsById, dates.length]);
  const network = useMemo(() => (rows.length ? networkDays(rows, roadsById, dates) : null), [rows, roadsById, dates]);

  const pages = Math.max(1, Math.ceil(dates.length / DAYS_PER_PAGE));
  const cols = dates.slice(page * DAYS_PER_PAGE, page * DAYS_PER_PAGE + DAYS_PER_PAGE);
  const pickups = useMemo(() => schedule?.pickups ?? [], [schedule]);

  const farmOf = useMemo(() => {
    const m = new Map<string, string>();
    fleet?.clients.forEach((c) => c.lots.forEach((l) => m.set(l.id, c.farm)));
    return m;
  }, [fleet]);

  // bloques por camión: un bloque por retiro y día; días seguidos del mismo lote y ventana se juntan
  const truckBlocks = useMemo(() => {
    const out = new Map<string, Block[]>();
    const byTruck = new Map<string, Pickup[]>();
    pickups.forEach((p) => p.truckIds.forEach((t) => byTruck.set(t, [...(byTruck.get(t) ?? []), p])));
    byTruck.forEach((ps, truck) => {
      const blocks: Block[] = [];
      ps.filter((p) => cols.includes(p.date))
        .sort((a, b) => a.date.localeCompare(b.date))
        .forEach((p) => {
          const col = cols.indexOf(p.date);
          const prev = blocks.at(-1);
          const kind: Kind = p.movedByNino ? "nino" : "confirmado";
          const sameRun = prev && prev.key.startsWith(`${p.lotId}|${p.from}|${kind}`) && prev.start + prev.span === col;
          const farm = farmOf.get(p.lotId) ?? p.lotId;
          const perTruck = p.truckIds.length ? p.tonnes / p.truckIds.length : p.tonnes;
          if (sameRun) {
            prev.span += 1;
            prev.line = `${p.from.slice(0, 2)}-${p.to.slice(0, 2)} h · ${prev.span} días`;
            prev.label = `${farm}: ${prev.span} días seguidos, ${p.from} a ${p.to}${p.movedByNino ? ", adelantado por El Niño" : ""}`;
          } else {
            blocks.push({
              key: `${p.lotId}|${p.from}|${kind}|${p.id}`,
              kind,
              start: col,
              span: 1,
              title: farm,
              line: `${p.from.slice(0, 2)}-${p.to.slice(0, 2)} h · ${tons(perTruck)} t`,
              label: `${farm}, ${dayShort(p.date)} de ${p.from} a ${p.to}, ${tons(perTruck)} toneladas a ${p.destinationName}${p.movedByNino ? ", adelantado por El Niño" : ""}`,
            });
          }
        });
      out.set(truck, blocks);
    });
    return out;
  }, [pickups, cols, farmOf]);

  // retiros que la flota no alcanza a hacer antes del corte (sin camión asignado)
  const atRisk = useMemo(() => {
    const byDay = new Map<number, Pickup[]>();
    pickups.filter((p) => p.status === "en_riesgo" && cols.includes(p.date)).forEach((p) => byDay.set(cols.indexOf(p.date), [...(byDay.get(cols.indexOf(p.date)) ?? []), p]));
    return [...byDay.entries()].map(([col, ps]): Block => {
      const t = ps.reduce((a, p) => a + p.tonnes, 0);
      const farms = ps.map((p) => farmOf.get(p.lotId) ?? p.lotId);
      return {
        key: `riesgo-${col}`,
        kind: "riesgo",
        start: col,
        span: 1,
        title: ps.length === 1 ? farms[0] : `${ps.length} campos`,
        line: `riesgo · ${tons(t)} t`,
        label: `En riesgo el ${dayShort(cols[col])}: ${listEs(farms)}. ${tons(t)} toneladas quedan en el campo, embolsar en loma.`,
      };
    });
  }, [pickups, cols, farmOf]);

  // banner
  const firstCut = network?.findIndex((d) => isBlocked(d.status)) ?? -1;
  const peak = network?.reduce((a, d, i) => (["anegado", "cortado", "riesgo", "ok"].indexOf(d.status) < ["anegado", "cortado", "riesgo", "ok"].indexOf(network[a].status) ? i : a), 0) ?? 0;
  const accessIds = [...new Set(rows.flatMap((r) => r.lot.accessRoadIds))];
  const cutAccess = accessIds.filter((id) => roadsById.get(id)?.properties.days.some((d) => isBlocked(d.status))).length;

  const failed = roadsError || ok.fleet === false || ok.schedule === false;
  const loading = !failed && (!fleet || !schedule || !roads);
  const trucks = fleet?.trucks ?? [];

  return (
    <section aria-labelledby="agenda-h" className="glass-dark pointer-events-auto absolute inset-0 flex flex-col rounded-panel p-4 sm:p-6">
      <header className="flex flex-wrap items-start gap-3">
        <IconButton icon={Menu} label="Abrir menú" className="lg:hidden" onClick={() => setNavOpen(true)} />
        <div className="mr-auto min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-grass-500">
            {cols.length ? `${dayShort(cols[0])} — ${dayShort(cols.at(-1)!)}` : "Semana"} · {trucks.length || "…"} camiones · réplica El Niño · abr 2024
          </p>
          <h1 id="agenda-h" className="mt-1 text-[30px] font-bold leading-[1.1] tracking-title sm:text-[36px]">
            Agenda de retiros
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/plan" className={buttonClasses("glass")}>
            <Sparkles size={BUTTON_ICON_SIZE.md} strokeWidth={2.25} aria-hidden /> Reprogramar con IA
          </Link>
          <Link href="/clientes" className={buttonClasses("primary")}>
            <Plus size={BUTTON_ICON_SIZE.md} strokeWidth={2.25} aria-hidden /> Nuevo retiro
          </Link>
        </div>
      </header>

      {failed ? (
        <p role="alert" className="mt-5 flex items-center gap-2 rounded-card border border-cut/50 bg-cut/10 p-4 text-[14px]">
          <TriangleAlert size={16} className="text-cut" aria-hidden /> No pudimos cargar la agenda. Probá recargar en un rato.
        </p>
      ) : loading ? (
        <div className="mt-5 flex-1 animate-pulse rounded-card bg-white/6 motion-reduce:animate-none" aria-busy="true" aria-label="Cargando la agenda" />
      ) : (
        <>
          {firstCut >= 0 && (
            <p className="mt-4 flex gap-2.5 rounded-card border border-nino/55 bg-nino/12 px-4 py-3 text-[14px] leading-snug">
              <TriangleAlert size={18} className="mt-0.5 shrink-0 text-nino" aria-hidden />
              <span>
                Desde el {dayShort(dates[firstCut])} se cortan {cutAccess} de los {accessIds.length} caminos de acceso a tus clientes; el peor día es el {dayShort(dates[peak])}.
                {summary && summary.movedPickups > 0 && ` Movimos ${summary.movedPickups} retiros para sacar el grano antes del corte.`}
                {summary && summary.tonnesAtRisk > 0 && ` ${tons(summary.tonnesAtRisk)} t no llegan a salir: embolsar en loma.`}
              </span>
            </p>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            <p className="text-[13px] text-on-dark/80" aria-live="polite">
              Días {page * DAYS_PER_PAGE + 1}–{page * DAYS_PER_PAGE + cols.length} de {dates.length}
            </p>
            <div className="flex gap-1.5">
              <IconButton icon={ChevronLeft} label="Semana anterior" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="disabled:opacity-40" />
              <IconButton icon={ChevronRight} label="Semana siguiente" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} className="disabled:opacity-40" />
            </div>
          </div>

          <div className="mt-2 min-h-0 flex-1 overflow-auto rounded-card" tabIndex={0} aria-label="Grilla de camiones por día (se desplaza)">
            <table className="w-full min-w-[960px] table-fixed border-separate border-spacing-x-1.5 border-spacing-y-1 text-left">
              <caption className="sr-only">Retiros por camión y día. Los bloques verdes sólidos son retiros adelantados por El Niño.</caption>
              <colgroup>
                <col className="w-[150px]" />
                {cols.map((d) => (
                  <col key={d} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 top-0 z-20 bg-ink-900/90 backdrop-blur-md">
                    <span className="sr-only">Camión</span>
                  </th>
                  {cols.map((d, i) => {
                    const n = network?.[page * DAYS_PER_PAGE + i];
                    const blocked = n && isBlocked(n.status);
                    return (
                      <th key={d} scope="col" className={`sticky top-0 z-10 rounded-t-[12px] px-3 pb-2 pt-3 align-top font-normal backdrop-blur-md ${blocked ? "bg-cut/14" : "bg-ink-900/80"}`}>
                        <span className={`block text-[12px] font-bold uppercase tracking-[0.06em] ${blocked ? "text-[#ff8a85]" : "text-on-dark/80"}`}>{dayShort(d)}</span>
                        <span className="block font-mono text-[13px] text-on-dark/80">{Math.round(n?.rainMm ?? 0)} mm</span>
                        <span className={`mt-2 block h-[3px] rounded-full ${n ? BAR[n.status] : "bg-white/20"}`} aria-hidden />
                        <span className="sr-only">{n ? `, caminos: ${ROAD_STATUS[n.status].label}` : ""}</span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {[...trucks.map((t) => ({ id: t.id, name: truckNo(t.id), sub: t.plate, title: t.driver, blocks: truckBlocks.get(t.id) ?? [] })), { id: "sin-camion", name: "Sin camión", sub: "no llega la flota", title: "", blocks: atRisk }].map((row) => {
                  const cells: React.ReactNode[] = [];
                  for (let c = 0; c < cols.length; c++) {
                    const b = row.blocks.find((x) => x.start === c);
                    const n = network?.[page * DAYS_PER_PAGE + c];
                    const tint = n && isBlocked(n.status) ? "bg-cut/8" : "";
                    if (b) {
                      cells.push(
                        <td key={c} colSpan={b.span} className={`h-[62px] p-0 align-top ${tint}`}>
                          <div className={`h-full rounded-[12px] border px-3 py-2 ${KIND_CLS[b.kind]}`} title={b.label}>
                            <span className="sr-only">{b.label}</span>
                            <span aria-hidden className="block truncate text-[14px] font-bold">
                              {b.kind === "nino" && "✦ "}
                              {b.title}
                            </span>
                            <span aria-hidden className={`block truncate font-mono text-[12px] ${b.kind === "nino" ? "text-ink-900/80" : "text-on-dark/80"}`}>
                              {b.line}
                            </span>
                          </div>
                        </td>,
                      );
                      c += b.span - 1;
                    } else {
                      cells.push(<td key={c} className={`h-[62px] rounded-[4px] ${tint}`} />);
                    }
                  }
                  return (
                    <tr key={row.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-ink-900/90 pr-2 text-left font-normal backdrop-blur-md" title={row.title}>
                        <span className="flex items-center gap-2.5 whitespace-nowrap">
                          {row.id === "sin-camion" ? <TriangleAlert size={17} className="shrink-0 text-warn" aria-hidden /> : <Truck size={17} className="shrink-0 text-on-dark/68" aria-hidden />}
                          <span>
                            <span className="block text-[14px] font-medium">{row.name}</span>
                            <span className="block font-mono text-[12px] text-on-dark/68">{row.sub}</span>
                          </span>
                        </span>
                      </th>
                      {cells}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="sticky left-0 bg-ink-900/90" />
                  {cols.map((d, i) => {
                    const n = network?.[page * DAYS_PER_PAGE + i];
                    return (
                      <td key={d} className={`rounded-b-[12px] px-3 py-2 text-[13px] ${n && isBlocked(n.status) ? "bg-cut/8 text-[#ff8a85]" : ""}`}>
                        {n?.status === "cortado" ? "Tierra cortada" : n?.status === "anegado" ? "Tierra anegada" : ""}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-on-dark/80" aria-label="Referencias">
            <li className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-[4px] bg-grass-500" aria-hidden /> ✦ Reprogramado por El Niño
            </li>
            <li className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-[4px] border border-ok/55 bg-ok/14" aria-hidden /> Retiro confirmado
            </li>
            <li className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-[4px] border border-warn/60 bg-warn/14" aria-hidden /> Retiro en riesgo (sin camión)
            </li>
          </ul>
        </>
      )}
    </section>
  );
}
