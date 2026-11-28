/** Misma escala que /api/enso. */
export function ensoStrength(oni: number) {
  const a = Math.abs(oni);
  return a < 0.5 ? "neutral" : a < 1 ? "débil" : a < 1.5 ? "moderado" : a < 2 ? "fuerte" : "muy fuerte";
}

/** Figma "Chip/ElNiño" para la top bar (ONI de NOAA, /api/enso). */
export function ElNinoChip({ oni, className = "" }: { oni: number | null; className?: string }) {
  const phase = oni === null ? "ENSO" : oni >= 0.5 ? "El Niño" : oni <= -0.5 ? "La Niña" : "Neutral";
  const dot = oni === null ? "bg-on-dark/46" : oni >= 0.5 ? "bg-nino shadow-[0_0_8px_var(--color-nino)]" : oni <= -0.5 ? "bg-water shadow-[0_0_8px_var(--color-water)]" : "bg-on-dark/46";
  const value = oni === null ? "…" : `${oni > 0 ? "+" : ""}${oni.toFixed(2)}`;

  return (
    <span className={`inline-flex h-9 items-center gap-2 rounded-full border border-white/14 bg-ink-900/45 px-3.5 text-on-dark backdrop-blur-md ${className}`}>
      <span className={`h-2 w-2 rounded-full ${dot} ${oni !== null && Math.abs(oni) >= 0.5 ? "motion-safe:animate-pulse" : ""}`} aria-hidden />
      <span className="text-[12px] font-bold uppercase tracking-[0.08em]">{phase}</span>
      <span className="sr-only">índice ONI</span>
      <b className="font-mono text-[14px]">{value}</b>
      {oni !== null && phase !== "Neutral" && <span className="text-[13px] text-on-dark/68">{ensoStrength(oni)} · NOAA</span>}
      {phase === "Neutral" && <span className="text-[13px] text-on-dark/68">NOAA</span>}
    </span>
  );
}
