type Tone = "default" | "ok" | "warn" | "cut" | "water" | "nino";
const TONE: Record<Tone, string> = {
  default: "text-on-dark",
  ok: "text-ok",
  warn: "text-warn",
  cut: "text-cut",
  water: "text-water",
  nino: "text-nino",
};

/** Figma "KPI": label en mayúsculas, valor grande en mono, aclaración abajo. */
export function KPI({ label, value, hint, tone = "default", className = "" }: { label: string; value: string; hint?: string; tone?: Tone; className?: string }) {
  return (
    <div className={`rounded-card border border-white/12 bg-ink-900/45 px-4 py-3.5 ${className}`}>
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark/80">{label}</p>
      <p className={`mt-2 whitespace-nowrap font-mono text-[26px] font-bold leading-none tracking-[-0.02em] 2xl:text-[30px] ${TONE[tone]}`}>{value}</p>
      {hint && <p className="mt-2 text-[13px] text-on-dark/68">{hint}</p>}
    </div>
  );
}
