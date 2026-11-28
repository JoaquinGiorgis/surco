"use client";
import { Anchor, ArrowRight, CircleCheck, Moon, Ship, Truck, Waves, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { shortDay } from "@/components/ui";
import type { RoadStatus } from "@/lib/logistics";
import { findWave, NORMAL_TRUCKS_DAY, type PortData, waveOutlook } from "@/lib/port";

const PORT_NAME: Record<string, string> = {
  "puerto-pgsm": "San Martín", "puerto-timbues": "Timbúes", "puerto-san-lorenzo": "San Lorenzo",
  "puerto-vgg": "Villa Gdor. Gálvez", "puerto-rosario": "Rosario",
};
const GRAIN_COLOR: Record<string, string> = { Trigo: "#E8B84A", Maiz: "#F2D45C", Soja: "#3CCB4E", Sorgo: "#C9783A", Cebada: "#D9C08A" };
const grainColor = (k: string) => GRAIN_COLOR[k] ?? (k.startsWith("Subprod") ? "rgba(244,247,242,.35)" : "rgba(244,247,242,.55)");
const grainLabel = (k: string) => (k === "Maiz" ? "Maíz" : k === "Subprod" ? "Subproductos" : k);
/** junta "Subprod Paraguay" con "Subprod" y "Maiz Paraguay" con "Maiz" */
const byGrain = (bp: Record<string, number>) => {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(bp)) { const g = k.replace(" Paraguay", ""); out[g] = (out[g] ?? 0) + v; }
  return Object.entries(out).sort((a, b) => (a[0] === "Subprod" ? 1 : b[0] === "Subprod" ? -1 : b[1] - a[1]));
};

const fmtM = (m: number) => m.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtT = (t: number) => (t >= 1e6 ? `${(t / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 2 })} Mt` : `${Math.round(t / 1000).toLocaleString("es-AR")} mil t`);
const fmtN = (n: number) => Math.round(n).toLocaleString("es-AR");
const day = (iso: string) => shortDay(iso).toLowerCase();
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

type Net = { date: string; status: RoadStatus; blockedKm: number }[];
type Pick = { destinationId: string; status: string; tonnes: number };
type Wave = NonNullable<ReturnType<typeof findWave>>;
type Outlook = ReturnType<typeof waveOutlook>;

/** Acceso chico arriba del sidebar: la ola en una línea y el río. Abre el modal con todo. */
export function PortCard({ network, pickups }: { network: Net; pickups: Pick[] }) {
  const [port, setPort] = useState<PortData | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { fetch("/api/port").then((r) => r.json()).then(setPort).catch(() => {}); }, []);

  const wave = findWave(network);
  const outlook = wave ? waveOutlook(wave) : null;
  const last = port?.river.obs.at(-1);

  return (
    <>
      <button type="button" onClick={() => port && setOpen(true)} disabled={!port}
        className="glass-dark group pointer-events-auto absolute bottom-[390px] left-4 w-[232px] rounded-panel px-4 pb-3.5 pt-3.5 text-left transition hover:bg-white/6 focus-visible:outline-2 focus-visible:outline-grass-500 disabled:cursor-wait"
        aria-haspopup="dialog">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Después del lote · puerto</p>
        {wave && outlook ? (
          <>
            <p className="mt-1.5 text-[16px] font-bold leading-tight">Ola de camiones el {day(wave.date)}</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-on-dark/70">
              <Truck size={14} className="shrink-0 text-nino" aria-hidden />~{fmtN(outlook.trucksPerDay)} por día, el doble
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-[16px] font-bold leading-tight">Puerto y río</p>
        )}
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-on-dark/70">
          <Waves size={14} className="shrink-0 text-water" aria-hidden />Paraná {last ? `${fmtM(last.m)} m` : "…"}
        </p>
        <span className="mt-2.5 flex items-center gap-1 text-[13px] font-bold text-grass-500">
          Ver puerto y río <ArrowRight size={14} className="transition group-hover:translate-x-0.5" aria-hidden />
        </span>
      </button>
      {open && port && createPortal(<PortModal port={port} network={network} pickups={pickups} wave={wave} outlook={outlook} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function PortModal({ port, network, pickups, wave, outlook, onClose }: {
  port: PortData; network: Net; pickups: Pick[]; wave: Wave | null; outlook: Outlook | null; onClose: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const held = pickups.filter((p) => p.status === "en_riesgo").reduce((s, p) => s + p.tonnes, 0);
  const count = new Map<string, number>();
  for (const p of pickups) count.set(p.destinationId, (count.get(p.destinationId) ?? 0) + 1);
  const terminals = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id);

  return (
    <div className="pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-ink-900/80 p-4 text-on-dark backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Después del lote: puerto y río"
        className="glass-dark flex max-h-[94vh] w-[min(1180px,96vw)] flex-col overflow-hidden rounded-sheet">
        <header className="flex items-start gap-4 border-b border-white/10 px-7 pb-5 pt-6">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Después del lote · Gran Rosario</p>
            <h2 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-display">
              {wave ? <>El {day(wave.date)} se viene la <span className="text-nino">ola de camiones</span></> : "Puerto y río"}
            </h2>
            {wave && outlook && (
              <p className="mt-2 max-w-[72ch] text-[15px] leading-snug text-on-dark/75">
                Ese día se reabren los caminos después de {wave.days} días cortados y sale junto todo el grano que quedó adentro.
                Las terminales van a recibir el doble de camiones que en un día normal hasta el {day(outlook.until)}.
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/8 hover:bg-white/14">
            <X size={18} />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[1fr_340px] gap-5 overflow-y-auto px-7 py-6">
          <section className="rounded-card border border-white/10 bg-white/4 px-5 pb-4 pt-4" aria-label="Camiones por día hacia el Gran Rosario">
            <div className="flex items-baseline gap-3">
              <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-on-dark/80">Camiones por día hacia el Gran Rosario</p>
              <p className="ml-auto text-[12px] text-on-dark/55">estimado</p>
            </div>
            <WaveChart network={network} wave={wave} outlook={outlook} />
          </section>

          <div className="flex flex-col gap-3">
            {outlook && <Stat tone="nino" value={`~${fmtN(outlook.trucksPerDay)}`} label="camiones por día en la ola" hint={`un día normal: ~${fmtN(outlook.normalTrucksPerDay)}`} />}
            {held > 0 && <Stat value={fmtN(held / 30)} label="viajes tuyos retenidos" hint={`${fmtN(held)} t en lotes que se cortan`} />}
            {wave && <Stat tone="cut" value={`${wave.days} días`} label="de caminos cortados" hint={`desde el ${day(wave.firstCut)}`} />}
          </div>

          {wave && outlook && (
            <section className="col-span-2" aria-label="Cuándo conviene ir">
              <p className="mb-2.5 text-[13px] font-bold uppercase tracking-[0.08em] text-on-dark/80">Cuándo conviene ir</p>
              <div className="grid grid-cols-3 gap-3">
                <Tip tone="ok" icon={<CircleCheck size={16} />} when={`Hasta el ${day(outlook.lastOpen)}`} title="Mejor ya"
                  text="Caminos transitables y terminales normales. Adelantá todo lo que puedas: cada viaje que sale ahora no hace fila después." />
                <Tip tone="nino" icon={<Moon size={16} />} when={`Del ${day(wave.date)} al ${day(outlook.until)}`} title="Solo con cupo, de noche"
                  text="Con turno STOP confirmado antes de salir, y llegando entre las 22 y las 6 h, cuando la fila en los accesos es más corta." />
                <Tip tone="muted" icon={<CircleCheck size={16} />} when={`Desde el ${day(outlook.normalFrom)}`} title="Vuelve a lo normal"
                  text="Se descomprimen las terminales. Lo que no sea urgente, programalo para estos días." />
              </div>
            </section>
          )}

          <section className="rounded-card border border-white/10 bg-white/4 px-5 pb-4 pt-4" aria-label="Paraná en Rosario">
            <RiverChart port={port} />
          </section>

          <section className="rounded-card border border-white/10 bg-white/4 px-5 pb-4 pt-4" aria-label="Buques anunciados en tus terminales">
            <Terminals port={port} ids={terminals} />
          </section>
        </div>

        <footer className="border-t border-white/10 px-7 py-3 text-[12px] leading-snug text-on-dark/50">
          Ola estimada con el ingreso normal de la BCR (~{fmtN(NORMAL_TRUCKS_DAY)} camiones por día en cosecha fina), el salto de +105% tras las lluvias de abril 2025 y el pronóstico de caminos de Surco; 30 t por viaje.
          Río: INA · Prefectura{port.live ? " (en vivo)" : ""}. Buques: line-up MAGyP al {ddmm(port.lineup.announced.date)}.
        </footer>
      </div>
    </div>
  );
}

function Stat({ value, label, hint, tone }: { value: string; label: string; hint: string; tone?: "nino" | "cut" }) {
  const c = tone === "nino" ? "text-nino" : tone === "cut" ? "text-cut" : "text-on-dark";
  return (
    <div className="flex flex-1 flex-col justify-center rounded-card border border-white/10 bg-white/4 px-4 py-3">
      <p className={`font-mono text-[30px] font-bold leading-none tracking-[-0.02em] ${c}`}>{value}</p>
      <p className="mt-1.5 text-[14px] font-bold">{label}</p>
      <p className="text-[13px] text-on-dark/60">{hint}</p>
    </div>
  );
}

function Tip({ tone, icon, when, title, text }: { tone: "ok" | "nino" | "muted"; icon: ReactNode; when: string; title: string; text: string }) {
  const box = tone === "ok" ? "border-grass-500/35 bg-grass-500/8" : tone === "nino" ? "border-nino/40 bg-nino/10" : "border-white/12 bg-white/4";
  const ink = tone === "ok" ? "text-grass-500" : tone === "nino" ? "text-nino" : "text-on-dark/60";
  return (
    <div className={`rounded-card border px-4 py-3.5 ${box}`}>
      <p className={`flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em] ${ink}`}>{icon}{when}</p>
      <p className="mt-1.5 text-[17px] font-bold leading-tight">{title}</p>
      <p className="mt-1 text-[13px] leading-snug text-on-dark/70">{text}</p>
    </div>
  );
}

/** Barras por día: normal antes del corte, caída mientras está cortado, la ola al reabrir y la vuelta a lo normal. */
function WaveChart({ network, wave, outlook }: { network: Net; wave: Wave | null; outlook: Outlook | null }) {
  const normal = NORMAL_TRUCKS_DAY;
  const start = network[0]?.date;
  if (!start) return null;
  const peakKm = Math.max(1, ...network.map((d) => d.blockedKm));
  const end = outlook ? addDays(outlook.normalFrom, 2) : network[network.length - 1].date;
  const n = Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1;
  type Kind = "open" | "cut" | "wave" | "normal";
  const bars = Array.from({ length: n }, (_, i): { date: string; trucks: number; kind: Kind } => {
    const date = addDays(start, i);
    if (wave && outlook && date >= wave.date && date <= outlook.until) {
      // la ola arranca en el pico y se va desinflando
      const k = (Date.parse(date) - Date.parse(wave.date)) / (Date.parse(outlook.until) - Date.parse(wave.date) || 1);
      return { date, trucks: outlook.trucksPerDay * (1 - 0.3 * k), kind: "wave" };
    }
    if (outlook && date > outlook.until) return { date, trucks: normal, kind: "normal" };
    const d = network.find((x) => x.date === date);
    const frac = d ? d.blockedKm / peakKm : 0;
    return { date, trucks: normal * (1 - 0.75 * frac), kind: frac >= 0.15 ? "cut" : "open" };
  });

  const W = 760, H = 230, top = 30, bottom = 34, left = 4;
  const max = normal * 2.15;
  const bw = (W - left) / n;
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
  const color: Record<Kind, string> = { open: "var(--color-grass-500)", cut: "var(--color-cut)", wave: "var(--color-nino)", normal: "rgba(244,247,242,.45)" };
  const labels: [Kind, string, string][] = [["open", "Mejor ir ya", "var(--color-grass-500)"], ["cut", "Caminos cortados", "var(--color-cut)"], ["wave", "La ola", "var(--color-nino)"], ["normal", "Normal", "rgba(244,247,242,.6)"]];
  const span = (kind: Kind) => {
    const idx = bars.flatMap((b, i) => (b.kind === kind ? [i] : []));
    return idx.length ? [idx[0], idx[idx.length - 1]] : null;
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img"
      aria-label={`Camiones por día estimados: normal ${fmtN(normal)}${wave && outlook ? `, pico de ${fmtN(outlook.trucksPerDay)} el ${ddmm(wave.date)}, normal desde el ${ddmm(outlook.normalFrom)}` : ", sin ola prevista"}`}>
      {labels.map(([k, text, c]) => {
        const s = span(k);
        if (!s) return null;
        const x0 = left + s[0] * bw + 3, x1 = left + (s[1] + 1) * bw - 3;
        return (
          <g key={k}>
            <line x1={x0} x2={x1} y1={8} y2={8} stroke={c} strokeWidth={2.5} strokeLinecap="round" />
            <text x={(x0 + x1) / 2} y={22} textAnchor="middle" fontSize={11} fontWeight={700} fill={c}>{text}</text>
          </g>
        );
      })}
      <line x1={left} x2={W} y1={y(normal)} y2={y(normal)} stroke="rgba(244,247,242,.35)" strokeDasharray="4 4" />
      <text x={W - 2} y={y(normal) - 5} textAnchor="end" fontSize={10} fill="rgba(244,247,242,.6)">normal ~{fmtN(normal)}</text>
      {bars.map((b, i) => {
        const x = left + i * bw;
        const isPeak = wave?.date === b.date;
        return (
          <g key={b.date}>
            <rect x={x + bw * 0.16} y={y(b.trucks)} width={bw * 0.68} height={H - bottom - y(b.trucks)} rx={3}
              fill={color[b.kind]} opacity={b.kind === "normal" ? 0.6 : 0.9} />
            {isPeak && <text x={x + bw / 2} y={y(b.trucks) - 6} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--color-nino)">{fmtN(b.trucks)}</text>}
            <text x={x + bw / 2} y={H - bottom + 14} textAnchor="middle" fontSize={10} fill="rgba(244,247,242,.75)" fontWeight={isPeak ? 700 : 400}>{b.date.slice(8)}</text>
            {(i === 0 || b.date.endsWith("-01")) && (
              <text x={x + 2} y={H - bottom + 28} fontSize={9} fill="rgba(244,247,242,.5)">{b.date.slice(5, 7) === "12" ? "diciembre" : "noviembre"}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Altura del Paraná: 45 días observados, pronóstico del INA con su banda y el nivel de alerta. */
function RiverChart({ port }: { port: PortData }) {
  const { river } = port;
  const obs = river.obs.slice(-45);
  const last = obs[obs.length - 1], first = obs[0];
  const fc = river.forecast.days.filter((d) => d.m != null && d.date > last.date) as { date: string; m: number; lo: number | null; hi: number | null }[];
  const peak = fc.reduce<(typeof fc)[number] | null>((a, d) => (!a || d.m > a.m ? d : a), null);
  const overAlert = !!peak && peak.m >= river.alert;
  const monthAgo = river.obs[Math.max(0, river.obs.length - 30)];

  const W = 520, H = 170, padL = 30, padB = 18, padT = 8;
  const t0 = Date.parse(first.date), t1 = Date.parse((fc[fc.length - 1] ?? last).date);
  const vals = [...obs.map((o) => o.m), ...fc.flatMap((d) => [d.m, d.hi ?? d.m, d.lo ?? d.m]), river.alert];
  const lo = Math.floor((Math.min(...vals) - 0.1) * 2) / 2, hi = Math.ceil((Math.max(...vals) + 0.1) * 2) / 2;
  const x = (d: string) => padL + ((Date.parse(d) - t0) / (t1 - t0 || 1)) * (W - padL - 6);
  const y = (m: number) => padT + (1 - (m - lo) / (hi - lo)) * (H - padT - padB);
  const line = obs.map((o, i) => `${i ? "L" : "M"}${x(o.date).toFixed(1)},${y(o.m).toFixed(1)}`).join("");
  const area = `${line}L${x(last.date).toFixed(1)},${H - padB}L${x(first.date).toFixed(1)},${H - padB}Z`;
  const fpts = [{ date: last.date, m: last.m, lo: last.m, hi: last.m }, ...fc];
  const band = [...fpts.map((d) => `${x(d.date).toFixed(1)},${y(d.hi ?? d.m).toFixed(1)}`), ...[...fpts].reverse().map((d) => `${x(d.date).toFixed(1)},${y(d.lo ?? d.m).toFixed(1)}`)].join(" ");
  const fline = fpts.map((d, i) => `${i ? "L" : "M"}${x(d.date).toFixed(1)},${y(d.m).toFixed(1)}`).join("");
  const ticks = Array.from({ length: Math.round((hi - lo) / 0.5) + 1 }, (_, i) => lo + i * 0.5);

  return (
    <>
      <div className="flex items-baseline gap-2">
        <Waves size={16} className="self-center text-water" aria-hidden />
        <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-on-dark/80">Paraná en Rosario</p>
        <p className="ml-auto font-mono text-[28px] font-bold leading-none">{fmtM(last.m)} m</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img"
        aria-label={`Altura del Paraná: ${fmtM(first.m)} m el ${ddmm(first.date)}, ${fmtM(last.m)} m hoy${peak ? `, pronóstico ${fmtM(peak.m)} m el ${ddmm(peak.date)}` : ""}. Alerta ${fmtM(river.alert)} m.`}>
        <defs>
          <linearGradient id="river-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--color-water)" stopOpacity={0.35} />
            <stop offset="1" stopColor="var(--color-water)" stopOpacity={0} />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(244,247,242,.08)" />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="rgba(244,247,242,.5)">{t.toFixed(1)}</text>
          </g>
        ))}
        <path d={area} fill="url(#river-fill)" />
        <polygon points={band} fill="var(--color-water)" opacity={0.18} />
        <line x1={padL} x2={W} y1={y(river.alert)} y2={y(river.alert)} stroke="var(--color-cut)" strokeDasharray="5 4" />
        <text x={padL + 4} y={y(river.alert) - 5} fontSize={10} fontWeight={700} fill="var(--color-cut)">alerta {fmtM(river.alert)} m</text>
        <path d={line} fill="none" stroke="var(--color-water)" strokeWidth={2.5} strokeLinejoin="round" />
        <path d={fline} fill="none" stroke="var(--color-water)" strokeWidth={2.5} strokeDasharray="5 4" />
        <circle cx={x(last.date)} cy={y(last.m)} r={4} fill="var(--color-water)" stroke="var(--color-ink-900)" strokeWidth={2} />
        {peak && <circle cx={x(peak.date)} cy={y(peak.m)} r={4.5} fill={overAlert ? "var(--color-cut)" : "var(--color-water)"} stroke="var(--color-ink-900)" strokeWidth={2} />}
        <text x={x(first.date)} y={H - 3} fontSize={10} fill="rgba(244,247,242,.5)">{ddmm(first.date)}</text>
        <text x={x(last.date)} y={H - 3} textAnchor="middle" fontSize={10} fontWeight={700} fill="rgba(244,247,242,.8)">hoy</text>
        {fc.length > 0 && <text x={W - 2} y={H - 3} textAnchor="end" fontSize={10} fill="rgba(244,247,242,.5)">{ddmm(fc[fc.length - 1].date)}</text>}
      </svg>
      <p className="mt-2 text-[14px] leading-snug">
        {last.m - monthAgo.m >= 0 ? "Subió" : "Bajó"} <b className="font-mono">{fmtM(Math.abs(last.m - monthAgo.m))} m</b> en 30 días.
        {peak && <> El INA pronostica <b className="font-mono">{fmtM(peak.m)} m</b> el {day(peak.date)}{overAlert ? <span className="text-cut">, sobre el nivel de alerta</span> : null}.</>}
      </p>
      <p className="mt-1 text-[13px] leading-snug text-on-dark/60">Con el río alto los buques salen con carga completa: más toneladas por barco y más camiones pedidos por las terminales.</p>
    </>
  );
}

/** Buques anunciados por terminal (line-up MAGyP), apilados por grano. */
function Terminals({ port, ids }: { port: PortData; ids: string[] }) {
  const ann = port.lineup.announced;
  const rows = ids.flatMap((id) => (ann.ports[id] ? [{ id, p: ann.ports[id] }] : []));
  const max = Math.max(1, ...rows.map((r) => r.p.tonnes));
  const products = [...new Set(rows.flatMap((r) => byGrain(r.p.byProduct).map(([k]) => k)))];
  return (
    <>
      <div className="flex items-baseline gap-2">
        <Ship size={16} className="self-center text-grass-500" aria-hidden />
        <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-on-dark/80">Buques anunciados en tus terminales</p>
      </div>
      <ul className="mt-4 flex flex-col gap-4">
        {rows.map(({ id, p }) => (
          <li key={id}>
            <div className="flex items-baseline gap-2 text-[14px]">
              <Anchor size={13} className="self-center text-on-dark/50" aria-hidden />
              <span className="font-bold">{PORT_NAME[id] ?? id}</span>
              <span className="text-[12px] text-on-dark/50">{p.berths} muelles</span>
              <span className="ml-auto font-mono font-bold">{fmtT(p.tonnes)}</span>
            </div>
            <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-white/6" style={{ width: `${(p.tonnes / max) * 100}%` }}
              role="img" aria-label={byGrain(p.byProduct).map(([k, v]) => `${grainLabel(k)} ${fmtT(v)}`).join(", ")}>
              {byGrain(p.byProduct).map(([k, v]) => (
                <span key={k} style={{ width: `${(v / p.tonnes) * 100}%`, background: grainColor(k) }} className="h-full border-r border-ink-900/60 last:border-0" />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-on-dark/70">
        {products.map((k) => (
          <li key={k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: grainColor(k) }} />{grainLabel(k)}</li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] leading-snug text-on-dark/60">Toneladas en barcos que van a cargar en las próximas semanas. Con tanto trigo anunciado, las terminales necesitan que llegue el grano.</p>
    </>
  );
}
