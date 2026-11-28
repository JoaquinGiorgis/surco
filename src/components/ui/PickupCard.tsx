import { Anchor, CalendarDays, Truck } from "lucide-react";
import type { RoadStatus } from "@/lib/logistics";
import { StatusPill } from "./StatusPill";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/** "2026-12-01" → "Mar 01" */
export const shortDay = (iso: string) => {
  const d = new Date(iso + "T12:00:00-03:00");
  return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}`;
};
/** "06:00","14:00" → "06-14 h"; sin ventana (retiro en riesgo) → null */
export const pickupWindow = (from: string, to: string) => (from.includes(":") && to.includes(":") ? `${from.slice(0, 2)}-${to.slice(0, 2)} h` : null);

export interface PickupCardProps {
  /** número de prioridad (coincide con el pin del mapa) */
  priority?: number;
  /** campo o cliente: "Est. La Esperanza" */
  title: string;
  /** "Lote 4 · 38 km de tierra · 1.200 t trigo" */
  detail: string;
  /** corte del acceso: <StatusPill status label="Corta jue" /> */
  cut?: { status: RoadStatus; label: string };
  /** reporte de la comunidad sobre el acceso: "Reportado intransitable" */
  report?: { status: RoadStatus; label: string };
  date: string; // YYYY-MM-DD
  from: string; // HH:MM o "—"
  to: string;
  trucks: number;
  movedByNino?: boolean;
  /** terminal de destino: "Timbúes" */
  dest?: string;
  onClick?: () => void;
}

/** Figma "Card/Retiro". Los datos salen de /api/schedule + /api/fleet. */
export function PickupCard({ priority, title, detail, cut, report, date, from, to, trucks, dest, onClick }: PickupCardProps) {
  const slot = pickupWindow(from, to);
  const Tag = onClick ? "button" : "article";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={`w-full rounded-card border border-white/12 bg-white/4 px-4 py-3.5 text-left ${onClick ? "transition hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-grass-500" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        {priority !== undefined && (
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-grass-500 font-mono text-[12px] font-bold text-ink-900">{priority}</span>
        )}
        <span className="text-[17px] font-bold tracking-title text-on-dark">{title}</span>
        {cut && <StatusPill status={cut.status} label={cut.label} />}
        {report && <StatusPill status={report.status} label={report.label} />}
      </div>
      <p className="mt-1.5 text-[13px] text-on-dark/68">{detail}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[13px] text-on-dark/80">
        <span className="inline-flex items-center gap-1.5 text-on-dark">
          <CalendarDays size={15} className="text-grass-500" aria-hidden />
          {shortDay(date)} · {slot ?? "sin ventana"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Truck size={15} aria-hidden />
          {trucks} {trucks === 1 ? "camión" : "camiones"}
        </span>
        {dest && (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Anchor size={14} aria-hidden />
            <span className="truncate">{dest}</span>
          </span>
        )}
      </p>
    </Tag>
  );
}
