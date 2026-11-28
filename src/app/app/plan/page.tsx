"use client";
import { Check, Copy, Loader2, RefreshCw, Send, Sparkles, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
import { useSurco, type Plan } from "../SurcoProvider";

const RIESGO: Record<Plan["nivelRiesgo"], { label: string; cls: string }> = {
  bajo: { label: "Riesgo bajo", cls: "bg-ok/20 border-ok/60" },
  medio: { label: "Riesgo medio", cls: "bg-warn/20 border-warn/60" },
  alto: { label: "Riesgo alto", cls: "bg-nino/22 border-nino/70" },
  critico: { label: "Riesgo crítico", cls: "bg-cut/24 border-cut/70" },
};

const fmtArs = (n: number) => `$${(n / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M`;
const fmtHour = (iso?: string) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
};

/** Figma "Plan IA" (11:515): drawer derecho con el plan que arma Claude. */
export default function PlanPage() {
  const { plan, planLoading, regeneratePlan, loading } = useSurco();
  const hour = fmtHour(plan?.generatedAt);

  return (
    <aside className="glass-dark pointer-events-auto absolute bottom-4 right-4 top-4 flex w-[500px] flex-col rounded-panel" aria-label="Plan IA">
      <header className="flex items-center gap-3 border-b border-white/10 px-5 pb-4 pt-5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-chip bg-gradient-to-br from-grass-500 to-grass-700 text-ink-900">
          <Sparkles size={20} strokeWidth={2.25} aria-hidden />
        </span>
        <div>
          <h1 className="text-[22px] font-bold leading-tight tracking-display">Plan de la semana</h1>
          <p className="text-[13px] text-on-dark/68">Claude Opus 5.5{hour ? ` · ${hour}` : ""}</p>
        </div>
      </header>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        {!plan ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-[15px] text-on-dark/68">{loading ? "Cargando plan…" : "Todavía no hay plan para esta semana."}</p>
            {!loading && (
              <Button icon={planLoading ? Loader2 : Sparkles} onClick={() => void regeneratePlan()} disabled={planLoading}
                className={planLoading ? "[&>svg]:animate-spin" : ""}>
                {planLoading ? "Generando… tarda ~45 s" : "Generar plan con IA"}
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* resumen de riesgo */}
            <section className="rounded-card border border-nino/50 bg-nino/12 px-4 py-3.5">
              <div className="mb-2 flex items-center gap-2">
                <TriangleAlert size={16} className="text-nino" aria-hidden />
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-nino">Resumen</span>
                <span className={`ml-auto rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] ${RIESGO[plan.nivelRiesgo]?.cls ?? RIESGO.alto.cls}`}>
                  {RIESGO[plan.nivelRiesgo]?.label ?? plan.nivelRiesgo}
                </span>
              </div>
              <p className="text-[14px] leading-snug">{plan.resumen}</p>
            </section>

            {/* plan de acción */}
            <section>
              <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Plan de acción</h2>
              <ol className="flex flex-col gap-2">
                {plan.acciones.map((a, i) => (
                  <li key={i} className="flex gap-3 rounded-card border border-white/10 bg-white/4 px-3.5 py-3">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-grass-500 font-mono text-[12px] font-bold text-ink-900">{i + 1}</span>
                    <div className="min-w-0 text-[14px] leading-snug">
                      <p className="font-mono text-[12px] text-grass-500">{a.cuando}</p>
                      <p className="font-bold">{a.accion}</p>
                      <p className="mt-0.5 text-[13px] text-on-dark/68">{a.porque}</p>
                      {a.evitaArs > 0 && <p className="mt-1 text-[12px] font-bold text-nino">Evita {fmtArs(a.evitaArs)}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <MessageBox title="Mensaje para choferes" text={plan.mensajeChoferes} />
            <MessageBox title="Mensaje para productores" text={plan.mensajeProductores} />
          </>
        )}
      </div>

      {plan && (
        <footer className="flex items-center gap-3 border-t border-white/10 px-5 py-4">
          <Button icon={planLoading ? Loader2 : RefreshCw} onClick={() => void regeneratePlan()} disabled={planLoading}
            className={`flex-1 ${planLoading ? "[&>svg]:animate-spin" : ""}`}>
            {planLoading ? "Regenerando…" : "Regenerar con IA"}
          </Button>
          <span className="text-[12px] text-on-dark/68">tarda ~45 s</span>
        </footer>
      )}
    </aside>
  );
}

function MessageBox({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sin permiso de portapapeles */
    }
  };
  return (
    <section className="rounded-card border border-white/12 bg-white/4 px-4 py-3.5">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-on-dark/80">{title}</h2>
        <button type="button" onClick={() => void copy()} aria-label={`Copiar ${title.toLowerCase()}`}
          className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] text-on-dark/68 transition hover:bg-white/10 hover:text-on-dark">
          {copied ? <Check size={14} className="text-grass-500" aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className="whitespace-pre-line text-[14px] leading-snug">{text}</p>
      <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
        className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-grass-500 px-3.5 py-2 text-[13px] font-bold text-ink-900 hover:brightness-110">
        <Send size={14} aria-hidden />Mandar por WhatsApp
      </a>
    </section>
  );
}
