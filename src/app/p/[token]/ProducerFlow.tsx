"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Box, Check, ChevronLeft, Droplet, LoaderCircle, Pencil, Satellite, Sparkles, Undo2, X, Zap } from "lucide-react";
import { Button, StatusPill, pickupWindow, shortDay } from "@/components/ui";
import type { RoadStatus } from "@/lib/logistics";
import type { Ring } from "@/lib/types";
import s from "./flow.module.css";

const LotMap = dynamic(() => import("./LotMap"), { ssr: false });

// ───────── contrato de /api/producer/[token] (lo que usamos) ─────────
type Crop = "trigo" | "soja" | "maiz";
interface Lot { id: string; name: string; hectares: number; crop: string; cropSource?: string; cropConfidence?: number; tonnes: number; harvestReady: string | null; ring: Ring }
interface Day { date: string; rainMm: number; rainNinoMm: number; roadStatus: RoadStatus }
interface Pickup { date: string; from: string; to: string; trucks: number; tonnes: number; destination: string; movedByNino: boolean; reason?: string }
interface ProducerData {
  producer: { name: string; farm: string };
  carrier: { name: string; phone?: string };
  lots: Lot[];
  forecast: Day[];
  pickup: Pickup | null;
  aiSummary: string;
}
type Detection = { crop: string; confidence: number; source: string };
type Step = "invite" | "lot" | "done";

const CROPS: { id: Crop; label: string }[] = [
  { id: "trigo", label: "Trigo" },
  { id: "soja", label: "Soja" },
  { id: "maiz", label: "Maíz" },
];
const cropName = (c: string) => CROPS.find((x) => x.id === c)?.label.toLowerCase() ?? c;
const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const longDay = (iso: string) => {
  const d = new Date(iso + "T12:00:00-03:00");
  return `${DIAS_LARGOS[d.getDay()]} ${d.getDate()}`;
};
const weekday = (iso: string) => new Date(iso + "T12:00:00-03:00").getDay();
const fmtT = (t: number) => Math.round(t).toLocaleString("es-AR");

/** Superficie de un anillo lng/lat en hectáreas (equirectangular local: sobra a escala de lote). */
function hectares(ring: Ring) {
  const lat0 = (ring.reduce((a, p) => a + p[1], 0) / ring.length) * (Math.PI / 180);
  const kx = 111320 * Math.cos(lat0), ky = 110540;
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
    a += x1 * kx * (y2 * ky) - x2 * kx * (y1 * ky);
  }
  return Math.abs(a) / 2 / 10000;
}

export default function ProducerFlow({ token }: { token: string }) {
  const [data, setData] = useState<ProducerData | null>(null);
  const [error, setError] = useState<"invalid" | "network" | null>(null);
  const [step, setStep] = useState<Step>("invite");

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch(`/api/producer/${encodeURIComponent(token)}`, { cache: "no-store" });
      if (r.status === 404) return setError("invalid");
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as ProducerData;
      if (!d.lots?.length) return setError("invalid");
      setData(d);
    } catch {
      setError("network");
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial del link
    void load();
  }, [load]);

  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-ink-900 md:py-6">
      <div className="relative h-dvh w-full max-w-[430px] overflow-hidden bg-ink-900 text-on-dark md:h-[min(932px,calc(100dvh-48px))] md:rounded-[44px] md:border md:border-white/12 md:shadow-[0_30px_80px_rgba(0,0,0,0.6)]">
        {error ? (
          <ErrorState kind={error} onRetry={load} />
        ) : !data ? (
          <LoadingState />
        ) : (
          <Flow data={data} token={token} step={step} setStep={setStep} reload={load} />
        )}
      </div>
    </main>
  );
}

// ───────── flujo ─────────

function Flow({ data, token, step, setStep, reload }: { data: ProducerData; token: string; step: Step; setStep: (s: Step) => void; reload: () => Promise<void> }) {
  const lot = data.lots[0];
  const firstName = data.producer.name.split(" ")[0];

  const [ring, setRing] = useState<Ring>(lot.ring);
  const [drawn, setDrawn] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Ring>([]);
  const [crop, setCrop] = useState<string>(lot.crop);
  const [detection, setDetection] = useState<Detection>({ crop: lot.crop, confidence: lot.cropConfidence ?? 0, source: lot.cropSource ?? "manual" });
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  // Fechas de "¿cuándo está listo?": hoy + los dos próximos días hábiles del pronóstico (sin domingo)
  const today = data.forecast[0]?.date ?? new Date().toISOString().slice(0, 10);
  const nextDays = useMemo(() => data.forecast.slice(1).filter((d) => weekday(d.date) !== 0).slice(0, 2).map((d) => d.date), [data.forecast]);
  const [ready, setReady] = useState<string>(() => {
    const hr = lot.harvestReady;
    if (!hr || hr <= today) return today;
    return hr;
  });
  const [otherOpen, setOtherOpen] = useState(() => !!lot.harvestReady && lot.harvestReady > today && !nextDays.includes(lot.harvestReady));

  const cut = data.forecast.find((d) => d.roadStatus === "cortado" || d.roadStatus === "anegado");
  const wettest = data.forecast.reduce<Day | null>((m, d) => (!m || d.rainNinoMm > m.rainNinoMm ? d : m), null);
  const ha = Math.round(drawn ? hectares(ring) : lot.hectares);

  // Encuadre: el lote tiene que quedar arriba de la tarjeta inferior
  const sheet = useRef<HTMLDivElement>(null);
  const [sheetH, setSheetH] = useState(360);
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSheetH(Math.round(e.contentRect.height / 40) * 40));
    ro.observe(el);
    return () => ro.disconnect();
  }, [step, editing]);
  const padding = { top: 96, left: 36, right: 36, bottom: Math.min(sheetH + 64, 640) };

  async function finishDrawing() {
    if (draft.length < 3) return;
    const next = draft;
    setRing(next);
    setDrawn(true);
    setEditing(false);
    setDraft([]);
    setDetecting(true);
    try {
      const r = await fetch("/api/crop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ring: next }) });
      const d = (await r.json()) as Detection;
      setDetection(d);
      if (d.source !== "mock" && CROPS.some((c) => c.id === d.crop)) setCrop(d.crop);
    } catch {
      setDetection({ crop, confidence: 0, source: "mock" });
    } finally {
      setDetecting(false);
    }
  }

  async function confirmLot() {
    setSaving(true);
    setSaveError(false);
    try {
      const r = await fetch(`/api/producer/${encodeURIComponent(token)}/ready`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lotId: lot.id, date: ready }),
      });
      if (!r.ok) throw new Error();
      setStep("done");
      void reload(); // refresca el retiro en segundo plano (la API tarda ~3 s)
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <LotMap ring={ring} draft={draft} interactive={step === "lot"} editing={editing} padding={padding} onTap={(p) => setDraft((d) => [...d, p])} />

      {/* oscurecido: fuerte en invitación/confirmación, liviano para ver el lote */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-linear-to-b from-ink-900/75 via-ink-900/25 to-ink-900 transition-opacity duration-500 motion-reduce:transition-none ${step === "lot" ? "opacity-0" : "opacity-100"}`}
      />
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 top-0 h-40 bg-linear-to-b from-ink-900/70 to-transparent transition-opacity duration-500 motion-reduce:transition-none ${step === "lot" ? "opacity-100" : "opacity-0"}`}
      />

      {/* header */}
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 px-4 pt-[max(16px,env(safe-area-inset-top))]">
        {step === "lot" && !editing ? (
          <button type="button" onClick={() => setStep("invite")} aria-label="Volver" className="glass-clear grid size-10 place-items-center rounded-full">
            <ChevronLeft size={20} aria-hidden />
          </button>
        ) : (
          <span className="size-10" />
        )}
        <span className="glass-clear inline-flex h-10 min-w-0 items-center gap-2 rounded-full px-4 text-[14px] font-bold tracking-title">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/isotipo.svg" alt="" width={18} height={18} />
          <span className="truncate">
            surco <span className="font-normal text-on-dark/68">· {data.carrier.name}</span>
          </span>
        </span>
        {step === "lot" && !editing ? (
          <button
            type="button"
            onClick={() => {
              setDraft([]);
              setEditing(true);
            }}
            className="glass-clear inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold"
          >
            <Pencil size={14} aria-hidden /> Editar
          </button>
        ) : (
          <span className="size-10" />
        )}
      </header>

      {/* tarjeta inferior */}
      <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div ref={sheet} key={step + (editing ? "-edit" : "")} className={`glass-dark max-h-[78dvh] overflow-y-auto rounded-[28px] p-5 ${s.rise}`}>
          {step === "invite" && (
            <section aria-labelledby="t-invite">
              <p className="text-[15px] text-on-dark/68">Hola {firstName} 👋</p>
              <h1 id="t-invite" className="mt-1.5 text-[26px] font-bold leading-[1.12] tracking-display text-balance">
                Marcá tu lote para que te retiremos el {cropName(crop)} antes de las lluvias
              </h1>
              <p className="mt-3 text-[15px] leading-snug text-on-dark/68">
                Viene lluvia fuerte por El Niño{cut ? ` y tu camino de tierra se corta el ${shortDay(cut.date).toLowerCase()}` : ""}. Con tu lote marcado armamos el retiro a tiempo.
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {wettest && wettest.rainNinoMm > 0 && (
                  <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full border border-water/60 bg-water/16 px-2.5 text-[11px] font-bold uppercase tracking-[0.08em]">
                    <Droplet size={13} strokeWidth={2.75} className="text-water" aria-hidden />
                    {Math.round(wettest.rainNinoMm)} mm · {shortDay(wettest.date)}
                  </span>
                )}
                {cut && <StatusPill status={cut.roadStatus} label={`Corta ${shortDay(cut.date)}`} />}
              </div>
              <Button className="mt-5 w-full" icon={ArrowRight} onClick={() => setStep("lot")}>
                Ver mi lote
              </Button>
              <p className="mt-3 text-center text-[13px] text-on-dark/68">Tarda 1 minuto. No hace falta crear cuenta.</p>
            </section>
          )}

          {step === "lot" && editing && (
            <section aria-labelledby="t-edit" aria-live="polite">
              <h2 id="t-edit" className="text-[20px] font-bold tracking-title">Tocá las esquinas de tu lote</h2>
              <p className="mt-1 text-[14px] text-on-dark/68">
                {draft.length === 0 ? "Empezá por cualquier esquina y seguí en orden." : `${draft.length} ${draft.length === 1 ? "esquina" : "esquinas"} marcadas${draft.length < 3 ? ". Marcá al menos 3." : "."}`}
              </p>
              <div className="mt-4 flex gap-2">
                <Button variant="glass" icon={X} onClick={() => { setEditing(false); setDraft([]); }}>
                  Cancelar
                </Button>
                <Button variant="glass" icon={Undo2} disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))} aria-label="Deshacer última esquina" />
                <Button className="flex-1" icon={Check} disabled={draft.length < 3} onClick={finishDrawing}>
                  Listo
                </Button>
              </div>
            </section>
          )}

          {step === "lot" && !editing && (
            <section aria-labelledby="t-lot">
              <h2 id="t-lot" className="text-[22px] font-bold tracking-title">
                Tu lote · {ha.toLocaleString("es-AR")} ha
              </h2>
              <p className="mt-0.5 text-[13px] text-on-dark/68">
                {lot.name} · {data.producer.farm}. ¿No es así? Tocá Editar.
              </p>

              <fieldset className="mt-4">
                <legend className="text-[15px] font-bold">¿Qué tenés sembrado?</legend>
                <div className="mt-2 flex gap-2">
                  {CROPS.map((c) => (
                    <Chip key={c.id} selected={crop === c.id} onClick={() => setCrop(c.id)}>
                      {c.label}
                    </Chip>
                  ))}
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-[13px] text-on-dark/68" aria-live="polite">
                  {detecting ? (
                    <>
                      <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> Mirando la foto satelital de tu lote…
                    </>
                  ) : detection.source === "manual" ? (
                    <>
                      <Satellite size={14} aria-hidden /> Tu transportista lo cargó como {cropName(detection.crop)}. Corregilo si no es así.
                    </>
                  ) : detection.source === "mock" ? (
                    <>
                      <Satellite size={14} aria-hidden /> No pudimos leer el satélite ahora. Elegí vos el cultivo.
                    </>
                  ) : CROPS.some((c) => c.id === detection.crop) ? (
                    <>
                      <Satellite size={14} className="text-grass-500" aria-hidden /> Detectamos {cropName(detection.crop)} por satélite ({Math.round(detection.confidence * 100)}%)
                    </>
                  ) : (
                    <>
                      <Satellite size={14} aria-hidden /> Por satélite no parece trigo, soja ni maíz. Elegí vos.
                    </>
                  )}
                </p>
              </fieldset>

              <fieldset className="mt-4">
                <legend className="text-[15px] font-bold">¿Cuándo está listo para cosechar?</legend>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  <Chip selected={!otherOpen && ready === today} onClick={() => { setOtherOpen(false); setReady(today); }}>
                    Ya está
                  </Chip>
                  {nextDays.map((d) => (
                    <Chip key={d} selected={!otherOpen && ready === d} onClick={() => { setOtherOpen(false); setReady(d); }}>
                      {shortDay(d)}
                    </Chip>
                  ))}
                  <Chip selected={otherOpen} onClick={() => setOtherOpen(true)}>
                    Otro día
                  </Chip>
                </div>
                {otherOpen && (
                  <label className="mt-2.5 flex items-center justify-between gap-3 rounded-card border border-white/16 bg-white/6 px-3.5 py-2.5 text-[14px]">
                    <span className="text-on-dark/68">Fecha</span>
                    <input
                      type="date"
                      min={today}
                      value={ready}
                      onChange={(e) => e.target.value && setReady(e.target.value)}
                      className="bg-transparent text-right font-bold text-on-dark outline-none [color-scheme:dark]"
                    />
                  </label>
                )}
              </fieldset>

              {saveError && <p className="mt-3 text-[13px] text-cut" role="alert">No se pudo guardar. Revisá la señal y probá de nuevo.</p>}
              <Button className="mt-5 w-full" icon={saving ? undefined : Check} disabled={saving || detecting} onClick={confirmLot}>
                {saving ? (
                  <>
                    <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden /> Guardando…
                  </>
                ) : (
                  "Confirmar lote"
                )}
              </Button>
            </section>
          )}

          {step === "done" && <Confirmation data={data} token={token} cut={cut} />}
        </div>
      </div>
    </>
  );
}

function Confirmation({ data, token, cut }: { data: ProducerData; token: string; cut?: Day }) {
  const p = data.pickup;
  const [asking, setAsking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  async function requestEarlier() {
    setAsking(true);
    try {
      const r = await fetch(`/api/producer/${encodeURIComponent(token)}/pickup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "request-earlier" }),
      });
      if (!r.ok) throw new Error();
      setToast(`Listo. ${data.carrier.name} ya ve tu pedido en su agenda.`);
    } catch {
      setToast("No se pudo enviar. Probá de nuevo en un rato.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <section aria-labelledby="t-done">
      <div className={`grid size-14 place-items-center rounded-full bg-grass-500 text-ink-900 ${s.pop}`}>
        <Check size={30} strokeWidth={3} aria-hidden />
      </div>
      {p ? (
        <>
          <h1 id="t-done" className="mt-4 text-[26px] font-bold leading-[1.12] tracking-display text-balance">
            Tu retiro es el {longDay(p.date)}, de {p.from} a {p.to}
          </h1>
          <p className="mt-2.5 text-[15px] leading-snug text-on-dark/68">
            Van {p.trucks} camiones a buscar {fmtT(p.tonnes)} t y las llevan a {p.destination}. Tené la tranquera abierta desde temprano.
          </p>
          <dl className="mt-4 divide-y divide-white/10 rounded-card border border-white/12 bg-white/4 text-[14px]">
            <Row k="Camiones" v={String(p.trucks)} />
            <Row k="Ventana" v={pickupWindow(p.from, p.to) ?? "A confirmar"} />
            <Row k="Corte previsto" v={cut ? <StatusPill status={cut.roadStatus} label={`Corta ${shortDay(cut.date)}`} /> : "Sin corte a la vista"} />
          </dl>
        </>
      ) : (
        <>
          <h1 id="t-done" className="mt-4 text-[26px] font-bold leading-[1.12] tracking-display">Listo, tu lote quedó marcado</h1>
          <p className="mt-2.5 text-[15px] leading-snug text-on-dark/68">
            {data.carrier.name} está armando el retiro. Te avisamos por WhatsApp el día y la hora.
          </p>
        </>
      )}

      {data.aiSummary && (
        <p className="mt-3 flex gap-2.5 rounded-card border border-grass-500/30 bg-grass-500/10 px-3.5 py-3 text-[14px] leading-snug">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-grass-500" aria-hidden />
          <span>{data.aiSummary}</span>
        </p>
      )}

      <div className="mt-5 flex flex-col gap-2.5">
        <Link
          href="/3d"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-grass-500 px-5 text-[15px] font-bold tracking-title text-ink-900 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-500"
        >
          <Box size={18} strokeWidth={2.25} aria-hidden /> Ver mi lote en 3D
        </Link>
        {p && (
          <Button variant="glass" icon={asking ? undefined : Zap} disabled={asking} onClick={requestEarlier}>
            {asking ? "Enviando…" : "Pedir adelantar"}
          </Button>
        )}
      </div>

      {toast && (
        <div role="status" className={`glass-dark fixed left-1/2 top-[max(72px,calc(env(safe-area-inset-top)+64px))] z-30 w-[min(398px,calc(100vw-32px))] rounded-card px-4 py-3 text-[14px] font-bold ${s.toast}`}>
          {toast}
        </div>
      )}
    </section>
  );
}

// ───────── piezas ─────────

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`h-9 whitespace-nowrap rounded-full border px-3 text-[13px] font-bold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grass-500 ${
        selected ? "border-grass-500 bg-grass-500 text-ink-900" : "border-white/20 bg-white/6 text-on-dark hover:bg-white/12"
      }`}
    >
      {children}
    </button>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-3.5 py-2">
      <dt className="text-on-dark/68">{k}</dt>
      <dd className="font-bold">{v}</dd>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="grid h-full place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/isotipo.svg" alt="" width={56} height={56} className="animate-pulse motion-reduce:animate-none" />
        <p className="text-[15px] text-on-dark/68">Buscando tu lote…</p>
      </div>
    </div>
  );
}

function ErrorState({ kind, onRetry }: { kind: "invalid" | "network"; onRetry: () => void }) {
  return (
    <div className="flex h-full flex-col justify-end bg-linear-to-b from-ink-900 to-grass-700/25 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <div className={`glass-dark rounded-[28px] p-5 ${s.rise}`} role="alert">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/isotipo.svg" alt="" width={36} height={36} />
        {kind === "invalid" ? (
          <>
            <h1 className="mt-4 text-[24px] font-bold leading-tight tracking-display">Este link no funciona</h1>
            <p className="mt-2 text-[15px] leading-snug text-on-dark/68">Puede que esté vencido o mal copiado. Pedile a tu transportista que te mande uno nuevo por WhatsApp.</p>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-[24px] font-bold leading-tight tracking-display">No pudimos cargar tu lote</h1>
            <p className="mt-2 text-[15px] leading-snug text-on-dark/68">Parece que hay poca señal. Probá de nuevo en un ratito.</p>
            <Button className="mt-5 w-full" onClick={onRetry}>
              Reintentar
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
