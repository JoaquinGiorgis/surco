import type { ReactNode } from "react";

/** Misma escala que /api/enso. */
export function ensoStrength(oni: number) {
  const a = Math.abs(oni);
  return a < 0.5 ? "neutral" : a < 1 ? "débil" : a < 1.5 ? "moderado" : a < 2 ? "fuerte" : "muy fuerte";
}

/**
 * Figma "Chip/ElNiño" (ONI de NOAA, /api/enso).
 * `detail` reemplaza "muy fuerte · NOAA" (el top bar muestra ahí el escenario); `children` va al final (p. ej. un chevron).
 * `compact` oculta la palabra de fase debajo de 2xl (el lector de pantalla la sigue leyendo).
 */
export function ElNinoChip({ oni, detail, compact = false, className = "", children }: { oni: number | null; detail?: string; compact?: boolean; className?: string; children?: ReactNode }) {
  const phase = oni === null ? "ENSO" : oni >= 0.5 ? "El Niño" : oni <= -0.5 ? "La Niña" : "Neutral";
  const dot = oni === null ? "bg-on-dark/46" : oni >= 0.5 ? "bg-nino shadow-[0_0_8px_var(--color-nino)]" : oni <= -0.5 ? "bg-water shadow-[0_0_8px_var(--color-water)]" : "bg-on-dark/46";
  const value = oni === null ? "…" : `${oni > 0 ? "+" : ""}${oni.toFixed(2)}`;
  const text = detail ?? (oni === null ? null : phase === "Neutral" ? "NOAA" : `${ensoStrength(oni)} · NOAA`);

  return (
    <span className={`inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-full border border-white/14 bg-ink-900/45 px-3.5 text-on-dark backdrop-blur-md ${className}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot} ${oni !== null && Math.abs(oni) >= 0.5 ? "motion-safe:animate-pulse" : ""}`} aria-hidden />
      <span className={`whitespace-nowrap text-[12px] font-bold uppercase tracking-[0.08em] ${compact ? "sr-only 2xl:not-sr-only" : ""}`}>{phase}</span>
      <span className="sr-only">índice ONI</span>
      <b className="font-mono text-[14px]">{value}</b>
      {text && <span className="min-w-0 truncate whitespace-nowrap text-[13px] text-on-dark/68">{text}</span>}
      {children}
    </span>
  );
}
