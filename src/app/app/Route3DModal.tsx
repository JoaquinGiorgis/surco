"use client";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { shortDay } from "@/components/ui";
import type { RoadStatus } from "@/lib/logistics";

const Sim3D = dynamic(() => import("@/components/Sim3D"), { ssr: false });

const COLOR: Record<RoadStatus, string> = { ok: "#3CCB4E", riesgo: "#E89B00", cortado: "#E0433F", anegado: "#4F8FC0" };

/** Recorrido POV 3D en grande para un lote y un día, con la tira de días para cambiar de condición. */
export default function Route3DModal({ token, lotId, title, day, dates, statusOf, onDay, onClose }: {
  token: string; lotId: string; title: string; day: number; dates: string[];
  statusOf: (i: number) => RoadStatus; onDay: (i: number) => void; onClose: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-ink-900/80 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Recorrido del camión · ${title}`}
        className="glass-dark flex h-[min(900px,94vh)] w-[min(1480px,96vw)] flex-col overflow-hidden rounded-sheet">
        <div className="relative min-h-0 flex-1">
          <Sim3D token={token} lot={lotId} day={day} compact onClose={onClose} />
        </div>
        <div className="flex items-center gap-4 border-t border-white/10 px-5 py-3">
          <div className="min-w-0 shrink-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-grass-500">Recorrido del camión</p>
            <p className="truncate text-[15px] font-bold">{title}</p>
          </div>
          <div className="flex flex-1 gap-1 overflow-x-auto" role="radiogroup" aria-label="Elegí el día">
            {dates.map((d, i) => (
              <button key={d} type="button" role="radio" aria-checked={i === day} onClick={() => onDay(i)}
                className={`flex min-w-[52px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 ${i === day ? "bg-white/12 ring-1 ring-white/40" : "hover:bg-white/6"}`}>
                <span className="text-[11px] font-bold uppercase text-on-dark/70">{shortDay(d).split(" ")[0]}</span>
                <span className="font-mono text-[15px] font-bold">{d.slice(8)}</span>
                <span className="h-1 w-7 rounded-full" style={{ background: COLOR[statusOf(i)] }} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
