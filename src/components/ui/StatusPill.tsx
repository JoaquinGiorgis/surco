import { Check, Droplet, TriangleAlert, X, type LucideIcon } from "lucide-react";
import type { RoadStatus } from "@/lib/logistics";

/** Estado del camino (Figma "Status/Camino"): color + ícono + texto, nunca sólo color. */
export const ROAD_STATUS: Record<RoadStatus, { label: string; icon: LucideIcon; hex: string; pill: string; iconClass: string }> = {
  ok: { label: "Transitable", icon: Check, hex: "#1f9d47", pill: "bg-ok/14 border-ok/55", iconClass: "text-ok" },
  riesgo: { label: "Riesgo", icon: TriangleAlert, hex: "#e89b00", pill: "bg-warn/14 border-warn/55", iconClass: "text-warn" },
  cortado: { label: "Cortado", icon: X, hex: "#e0433f", pill: "bg-cut/14 border-cut/55", iconClass: "text-cut" },
  anegado: { label: "Anegado", icon: Droplet, hex: "#2f7df6", pill: "bg-water/16 border-water/60", iconClass: "text-water" },
};

/**
 * `label` reemplaza el texto por defecto manteniendo color e ícono del estado,
 * p. ej. <StatusPill status="riesgo" label="Corta jue" />.
 */
export function StatusPill({ status, label, className = "" }: { status: RoadStatus; label?: string; className?: string }) {
  const s = ROAD_STATUS[status];
  const Icon = s.icon;
  return (
    <span className={`inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark ${s.pill} ${className}`}>
      <Icon size={13} strokeWidth={2.75} className={s.iconClass} aria-hidden />
      {label ?? s.label}
    </span>
  );
}
