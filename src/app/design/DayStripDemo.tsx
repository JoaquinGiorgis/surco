"use client";
import { CloudRain } from "lucide-react";
import { useState } from "react";
import type { RoadStatus } from "@/lib/logistics";
import { DayCell } from "@/components/ui";

// Tira "Transitabilidad de tu red · próximos días" del Panel (Figma 7-3).
const DAYS: { date: string; rainMm: number; status: RoadStatus }[] = [
  { date: "2026-11-28", rainMm: 0, status: "ok" },
  { date: "2026-11-29", rainMm: 2, status: "ok" },
  { date: "2026-11-30", rainMm: 8, status: "ok" },
  { date: "2026-12-01", rainMm: 14, status: "riesgo" },
  { date: "2026-12-02", rainMm: 36, status: "riesgo" },
  { date: "2026-12-03", rainMm: 78, status: "cortado" },
  { date: "2026-12-04", rainMm: 41, status: "cortado" },
  { date: "2026-12-05", rainMm: 6, status: "anegado" },
  { date: "2026-12-06", rainMm: 0, status: "riesgo" },
  { date: "2026-12-07", rainMm: 3, status: "ok" },
  { date: "2026-12-08", rainMm: 22, status: "riesgo" },
  { date: "2026-12-09", rainMm: 5, status: "ok" },
];

export function DayStripDemo() {
  const [day, setDay] = useState(5);
  return (
    <div className="min-w-0 rounded-panel glass-dark p-4">
      <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark/80">
        <CloudRain size={16} className="text-grass-500" aria-hidden /> Transitabilidad de tu red · próximos días
      </p>
      <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label="Elegí un día para recolorear el mapa">
        {DAYS.map((d, i) => (
          <DayCell key={d.date} {...d} selected={i === day} onSelect={() => setDay(i)} />
        ))}
      </div>
    </div>
  );
}
