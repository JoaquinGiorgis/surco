"use client";
import type { Map as MapLibreMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusPill, shortDay } from "@/components/ui";
import type { RoadStatus } from "@/lib/logistics";
import type { RoadFeature } from "./SurcoProvider";

/**
 * Callout de un camino (Figma 7-3), rescatado del PR #27 de Valentino: estado del día elegido,
 * ventana de corte (inicio → reapertura), lluvia y agua. Sigue al punto tocado cuando se mueve el mapa.
 */
const blocked = (s: RoadStatus) => s === "cortado" || s === "anegado";

/** primer corte desde `from` (o el que está en curso) y cuándo vuelve a pasar */
function cutWindow(days: RoadFeature["properties"]["days"], from: number) {
  let start = -1;
  for (let k = from; k >= 0 && blocked(days[k].status); k--) start = k;
  if (start < 0) start = days.findIndex((d, k) => k >= from && blocked(d.status));
  if (start < 0) return null;
  const reopen = days.findIndex((d, k) => k > start && !blocked(d.status));
  return { start, reopen: reopen < 0 ? null : reopen, days: (reopen < 0 ? days.length : reopen) - start };
}

export function RoadCallout({ map, road, lngLat, day, accessOf, onClose }: {
  map: MapLibreMap; road: RoadFeature; lngLat: [number, number]; day: number; accessOf: string | null; onClose: () => void;
}) {
  const [pt, setPt] = useState(() => map.project(lngLat));
  useEffect(() => {
    const move = () => setPt(map.project(lngLat));
    move();
    map.on("move", move);
    return () => { map.off("move", move); };
  }, [map, lngLat]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const days = road.properties.days;
  const today = days[Math.min(day, days.length - 1)];
  if (!today) return null;
  const win = cutWindow(days, day);
  const title = accessOf ? `Camino a ${accessOf}` : road.properties.name ?? "Camino rural s/n";
  const sd = (i: number) => shortDay(days[i].date).toLowerCase();
  const body = blocked(today.status)
    ? `${Math.round(today.rainMm)} mm ese día${today.waterCm > 0 ? ` · ${today.waterCm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} cm de agua` : ""}. ${
        win?.reopen != null ? `Intransitable ${win.days} ${win.days === 1 ? "día" : "días"}: vuelve a pasar el ${sd(win.reopen)}.` : "No se recupera dentro de los 16 días."}`
    : win
      ? `Ese día se pasa (${Math.round(today.rainMm)} mm). Se corta el ${sd(win.start)}${win.reopen != null ? ` hasta el ${sd(win.reopen)}` : ""}.`
      : `${Math.round(today.rainMm)} mm ese día. Transitable los 16 días.`;

  return (
    <div role="dialog" aria-label={title} className="glass-dark pointer-events-auto fixed z-30 w-[min(340px,calc(100vw-2rem))] rounded-card p-4"
      style={{ left: Math.min(pt.x + 14, window.innerWidth - 356), top: Math.max(12, pt.y - 24) }}>
      <div className="flex items-center gap-2 pr-7">
        <StatusPill status={today.status} />
        {win && <span className="font-mono text-[13px] text-on-dark/80">{sd(win.start)} → {win.reopen != null ? sd(win.reopen) : "+16 días"}</span>}
      </div>
      <p className="mt-2 text-[17px] font-bold tracking-title">{title}</p>
      <p className="mt-1 text-[13px] leading-snug text-on-dark/80">{body}</p>
      <p className="mt-2 text-[12px] text-on-dark/68">
        {road.properties.surface} · {road.properties.lengthKm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km{road.properties.name && accessOf ? ` · ${road.properties.name}` : ""}
      </p>
      <button type="button" onClick={onClose} aria-label="Cerrar" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-grass-500">
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
