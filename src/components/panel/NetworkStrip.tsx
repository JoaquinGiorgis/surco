"use client";
import { CloudRain } from "lucide-react";
import type { RoadStatus } from "@/lib/logistics";
import { DayCell } from "@/components/ui";
import type { MapDay } from "@/components/shell/ShellContext";

/** Tira "Transitabilidad de tu red · próximos días" (Figma 7-3). Tocar un día recolorea el mapa. */
export function NetworkStrip({
  days,
  day,
  onDay,
  className = "",
}: {
  days: { date: string; rainMm: number; status: RoadStatus }[] | null;
  day: MapDay;
  onDay: (d: MapDay) => void;
  className?: string;
}) {
  return (
    <section aria-labelledby="red-h" className={`min-w-0 ${className}`}>
      <h2 id="red-h" className="mb-2.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark/80">
        <CloudRain size={16} className="text-grass-500" aria-hidden /> Transitabilidad de tu red · próximos días
      </h2>
      {days ? (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Elegí un día para ver los caminos en el mapa">
          {days.map((d) => (
            <DayCell key={d.date} date={d.date} rainMm={d.rainMm} status={d.status} selected={day === d.date} onSelect={() => onDay(d.date)} />
          ))}
        </div>
      ) : (
        <div className="flex gap-1.5" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className="h-[92px] w-14 shrink-0 animate-pulse rounded-[12px] bg-white/6 motion-reduce:animate-none" />
          ))}
        </div>
      )}
    </section>
  );
}
