"use client";
import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, StatusPill, shortDay } from "@/components/ui";
import { useSurco } from "../SurcoProvider";
import NewClientModal from "./NewClientModal";

const CROP: Record<string, string> = { trigo: "Trigo", soja: "Soja", maiz: "Maíz", girasol: "Girasol" };
const fmt = (n: number, d = 0) => n.toLocaleString("es-AR", { maximumFractionDigits: d });
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Clientes y lotes: lista con el estado del acceso en el día elegido. Click → ficha del lote. */
export default function ClientesPage() {
  const { fleet, day, dates, selectedLot, setSelectedLot, accessStatus, accessCutDay, loading } = useSurco();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const rows = useMemo(() => {
    const q = norm(query.trim());
    return (fleet?.clients ?? [])
      .flatMap((c) => c.lots.map((l) => ({ client: c, lot: l })))
      .filter(({ client, lot }) => !q || norm(`${client.farm} ${client.producer} ${lot.name} ${lot.crop}`).includes(q));
  }, [fleet, query]);

  const totals = useMemo(() => rows.reduce((a, r) => ({ ha: a.ha + r.lot.hectares, t: a.t + r.lot.tonnes }), { ha: 0, t: 0 }), [rows]);

  return (
    <>
      <section className="glass-dark pointer-events-auto absolute bottom-4 left-[264px] top-[72px] flex w-[420px] flex-col gap-3.5 rounded-panel px-5 pb-4 pt-5" aria-label="Clientes y lotes">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Clientes y lotes</p>
            <h1 className="mt-1 text-[24px] font-bold leading-[1.1] tracking-display">
              {fleet ? `${fleet.clients.length} clientes · ${fmt(totals.t)} t` : loading ? "Cargando…" : "Sin clientes"}
            </h1>
            {dates[day] && <p className="mt-1 text-[13px] text-on-dark/68">Acceso el {shortDay(dates[day]).toLowerCase()} · {fmt(totals.ha)} ha</p>}
          </div>
          <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>Nuevo cliente</Button>
        </div>

        <label className="flex h-11 items-center gap-2 rounded-full border border-white/16 bg-white/6 px-4 focus-within:border-grass-500/70">
          <Search size={16} className="text-on-dark/68" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar campo, productor o cultivo"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-on-dark/46" aria-label="Buscar clientes" />
        </label>

        <ul className="-mx-1 flex flex-1 flex-col gap-1.5 overflow-y-auto px-1">
          {rows.map(({ client, lot }) => {
            const status = accessStatus(lot.id, day);
            const cut = accessCutDay(lot.id);
            const label = status === "ok" && cut >= 0 && dates[cut] ? `Corta ${shortDay(dates[cut]).toLowerCase()}` : undefined;
            return (
              <li key={lot.id}>
                <button type="button" onClick={() => setSelectedLot(lot.id)} aria-pressed={selectedLot === lot.id}
                  className={`flex w-full items-center gap-3 rounded-card border px-3.5 py-3 text-left transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-grass-500 ${
                    selectedLot === lot.id ? "border-grass-500/60 bg-white/10" : "border-white/10 bg-white/5"}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold tracking-title">{client.farm}</p>
                    <p className="truncate text-[12px] text-on-dark/68">{client.producer} · {lot.name}</p>
                    <p className="mt-1 font-mono text-[12px] text-on-dark/80">
                      {CROP[lot.crop] ?? lot.crop} · {fmt(lot.hectares)} ha · {fmt(lot.tonnes)} t · {fmt(lot.dirtKm, 1)} km tierra
                    </p>
                  </div>
                  <StatusPill status={label ? "riesgo" : status} label={label} />
                </button>
              </li>
            );
          })}
          {fleet && rows.length === 0 && <li className="px-1 py-6 text-center text-[14px] text-on-dark/68">No hay lotes que coincidan.</li>}
        </ul>
      </section>

      {creating && <NewClientModal onClose={() => setCreating(false)} />}
    </>
  );
}
