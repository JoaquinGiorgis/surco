"use client";
import { Bell, Check, ChevronDown, Layers, Menu, Search } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Scenario } from "@/lib/logistics";
import { ElNinoChip, IconButton, Segmented, shortDay, type SegmentedOption } from "@/components/ui";
import { SCENARIO_LABEL, useShell, type MapDay } from "./ShellContext";

const DIAS_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const longDay = (iso: string) => {
  const d = new Date(iso + "T12:00:00-03:00");
  return `${DIAS_LARGO[d.getDay()]} ${d.getDate()}`;
};
/** hoy y mañana en Argentina, por si /api/schedule no responde */
const localDates = () => {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  const t = new Date(today + "T12:00:00-03:00");
  t.setDate(t.getDate() + 1);
  return [today, t.toISOString().slice(0, 10)];
};

const SCENARIO_HINT: Record<Scenario, string> = {
  nino: "La lluvia real del evento El Niño de abril 2024, re-fechada desde hoy.",
  base: "Pronóstico Open-Meteo de 16 días, sin El Niño.",
};

/** Chip El Niño que abre el selector de escenario. <details> nativo: teclado y lector de pantalla sin JS extra. */
function ScenarioMenu() {
  const { enso, scenario, setScenario } = useShell();
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current?.open && !ref.current.contains(e.target as Node) && (ref.current.open = false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && ref.current?.open && (ref.current.open = false);
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  return (
    <details ref={ref} className="group relative min-w-0 flex-1 sm:flex-none">
      <summary className="flex list-none rounded-full focus-visible:outline-2 focus-visible:outline-grass-500 [&::-webkit-details-marker]:hidden" aria-label={`Escenario: ${SCENARIO_LABEL[scenario]}. Cambiar escenario`}>
        <ElNinoChip oni={enso?.oni ?? null} detail={SCENARIO_LABEL[scenario]} compact className="cursor-pointer hover:bg-white/8">
          <ChevronDown size={15} className="text-on-dark/68 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </ElNinoChip>
      </summary>
      <div className="glass-dark absolute left-0 top-full z-30 mt-2 w-[min(320px,calc(100vw-2rem))] rounded-card p-1.5" role="radiogroup" aria-label="Escenario de lluvia">
        {(["nino", "base"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={scenario === s}
            onClick={() => {
              setScenario(s);
              if (ref.current) ref.current.open = false;
            }}
            className="flex w-full gap-3 rounded-[12px] p-3 text-left hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-grass-500"
          >
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${scenario === s ? "border-grass-500 bg-grass-500 text-ink-900" : "border-white/30"}`} aria-hidden>
              {scenario === s && <Check size={13} strokeWidth={3} />}
            </span>
            <span>
              <span className="block text-[14px] font-bold">{SCENARIO_LABEL[s]}</span>
              <span className="block text-[13px] text-on-dark/68">{SCENARIO_HINT[s]}</span>
            </span>
          </button>
        ))}
        {enso && <p className="px-3 pb-2 pt-1 text-[12px] text-on-dark/68">ONI {enso.oni > 0 ? "+" : ""}{enso.oni.toFixed(2)} · {enso.season} · {enso.strength} · NOAA</p>}
      </div>
    </details>
  );
}

/** Top bar (Figma 7-3): escenario + El Niño, día del mapa, buscar, notificaciones, capas. */
export function TopBar() {
  const { schedule, day, setDay, navOpen, setNavOpen } = useShell();
  const summary = schedule?.summary;
  const [today, tomorrow] = summary?.dates ?? localDates();
  const critical = summary?.criticalDate && ![today, tomorrow].includes(summary.criticalDate) ? summary.criticalDate : null;

  const options: SegmentedOption<MapDay>[] = [
    { value: today, label: "Hoy", ariaLabel: `Hoy, ${longDay(today)}` },
    { value: tomorrow, label: "Mañana", ariaLabel: `Mañana, ${longDay(tomorrow)}` },
    ...(critical ? [{ value: critical, label: shortDay(critical), ariaLabel: `${longDay(critical)}, día con más caminos cortados` }] : []),
    { value: "all", label: "16 días", ariaLabel: "Los 16 días del pronóstico" },
  ];
  // si el día elegido no está entre las opciones (p. ej. lo eligieron en la tira de días), se muestra igual
  const extra = !options.some((o) => o.value === day) && day !== "all" ? [{ value: day, label: shortDay(day), ariaLabel: longDay(day) }] : [];

  return (
    <header className="pointer-events-auto flex flex-wrap items-center gap-2">
      <IconButton icon={Menu} label="Abrir menú" className="lg:hidden" aria-expanded={navOpen} aria-controls="app-nav" onClick={() => setNavOpen(true)} />
      <ScenarioMenu />
      <Segmented className="max-w-full basis-full overflow-x-auto sm:basis-auto" label="Día del mapa" options={[...options.slice(0, -1), ...extra, options.at(-1)!]} value={day} onChange={setDay} />
      <div className="ml-auto hidden gap-2 sm:flex">
        <IconButton icon={Search} label="Buscar cliente o lote" className="hidden min-[1400px]:grid" />
        <IconButton icon={Bell} label="Notificaciones" className="hidden min-[1400px]:grid" />
        <IconButton icon={Layers} label="Capas del mapa" />
      </div>
    </header>
  );
}
