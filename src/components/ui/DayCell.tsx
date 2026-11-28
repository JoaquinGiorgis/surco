import type { RoadStatus } from "@/lib/logistics";
import { ROAD_STATUS } from "./StatusPill";

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const BAR: Record<RoadStatus, string> = { ok: "bg-ok", riesgo: "bg-warn", cortado: "bg-cut", anegado: "bg-water" };
const TINT: Record<RoadStatus, string> = { ok: "", riesgo: "bg-warn/14", cortado: "bg-cut/16", anegado: "bg-water/16" };

/**
 * Figma "Pronóstico/Día": día, barra de estado de la red y mm de lluvia.
 * Con `onSelect` es un botón (recolorea el mapa); sin él, es sólo lectura.
 */
export function DayCell({ date, rainMm, status, selected = false, onSelect }: { date: string; rainMm: number; status: RoadStatus; selected?: boolean; onSelect?: () => void }) {
  const d = new Date(date + "T12:00:00-03:00");
  const label = `${DIAS_LARGO[d.getDay()]} ${d.getDate()}: ${Math.round(rainMm)} mm, ${ROAD_STATUS[status].label}`;
  const cls = `flex w-14 shrink-0 flex-col items-center gap-2 rounded-[12px] py-2.5 transition-colors ${TINT[status]} ${
    selected ? "ring-2 ring-inset ring-on-dark/80" : ""
  } ${onSelect ? "hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-grass-500" : ""}`;

  const body = (
    <>
      <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-on-dark/68">{DIAS[d.getDay()]}</span>
      <span className="text-[19px] font-bold leading-none text-on-dark">{String(d.getDate()).padStart(2, "0")}</span>
      <span className={`h-[3px] w-7 rounded-full ${BAR[status]}`} aria-hidden />
      <span className="font-mono text-[12px] text-on-dark/80">{Math.round(rainMm)} mm</span>
    </>
  );

  return onSelect ? (
    <button type="button" className={cls} onClick={onSelect} aria-pressed={selected} aria-label={label}>
      {body}
    </button>
  ) : (
    <div className={cls} aria-label={label} role="img">
      {body}
    </div>
  );
}
