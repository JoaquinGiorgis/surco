"use client";
import type { Map as MapLibreMap } from "maplibre-gl";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusPill } from "@/components/ui";
import { cutWindow, dayShort, type RoadFeature } from "./roads";

/**
 * Callout de un camino (Figma 7-3): estado del día elegido, tramo de corte (inicio → reapertura),
 * lluvia y agua. Sigue al punto tocado cuando se mueve el mapa.
 */
export function RoadCallout({
  map,
  road,
  lngLat,
  dayIdx,
  accessOf,
  onClose,
}: {
  map: MapLibreMap;
  road: RoadFeature;
  lngLat: [number, number];
  dayIdx: number | null;
  accessOf: string | null; // campo al que lleva este camino, si es acceso de un cliente
  onClose: () => void;
}) {
  const [pt, setPt] = useState(() => map.project(lngLat));
  useEffect(() => {
    const move = () => setPt(map.project(lngLat));
    move();
    map.on("move", move);
    return () => {
      map.off("move", move);
    };
  }, [map, lngLat]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const days = road.properties.days;
  // en "16 días" mostramos el peor día
  const i = dayIdx ?? days.reduce((best, d, k) => (["anegado", "cortado", "riesgo", "ok"].indexOf(d.status) < ["anegado", "cortado", "riesgo", "ok"].indexOf(days[best].status) ? k : best), 0);
  const today = days[i];
  const win = cutWindow(days, i);
  const blockedNow = today.status === "cortado" || today.status === "anegado";
  const title = accessOf ? `Camino a ${accessOf}` : road.properties.name ?? "Camino rural s/n";

  const body = blockedNow
    ? `${Math.round(today.rainMm)} mm ese día${today.waterCm > 0 ? ` · ${today.waterCm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} cm de agua` : ""}. ${
        win?.reopen != null ? `Intransitable ${win.days} ${win.days === 1 ? "día" : "días"}: vuelve a pasar el ${dayShort(days[win.reopen].date)}.` : "No se recupera dentro de los 16 días."
      }`
    : win
      ? `Hoy se pasa (${Math.round(today.rainMm)} mm). Se corta el ${dayShort(days[win.start].date)}${win.reopen != null ? ` hasta el ${dayShort(days[win.reopen].date)}` : ""}.`
      : `${Math.round(today.rainMm)} mm ese día. Transitable los 16 días.`;

  return (
    <div
      role="dialog"
      aria-label={title}
      className="glass-dark pointer-events-auto fixed z-20 w-[min(340px,calc(100vw-2rem))] rounded-card p-4"
      style={{ left: Math.min(pt.x + 14, window.innerWidth - 356), top: Math.max(12, pt.y - 24) }}
    >
      <div className="flex items-center gap-2 pr-7">
        <StatusPill status={today.status} />
        {win && (
          <span className="font-mono text-[13px] text-on-dark/80">
            {dayShort(days[win.start].date)} → {win.reopen != null ? dayShort(days[win.reopen].date) : "+16 días"}
          </span>
        )}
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
