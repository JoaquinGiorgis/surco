"use client";
import { Anchor, Waves } from "lucide-react";
import { useEffect, useState } from "react";
import { shortDay } from "@/components/ui";
import type { RoadStatus } from "@/lib/logistics";
import type { PortData } from "@/lib/port";

const PORT_NAME: Record<string, string> = {
  "puerto-pgsm": "PGSM", "puerto-timbues": "Timbúes", "puerto-san-lorenzo": "San Lorenzo",
  "puerto-vgg": "Villa Gdor. Gálvez", "puerto-rosario": "Rosario",
};
const blocked = (s: RoadStatus) => s === "cortado" || s === "anegado";
const fmtM = (m: number) => m.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtT = (t: number) => (t >= 1e6 ? `${(t / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 2 })} Mt` : `${Math.round(t / 1000).toLocaleString("es-AR")} mil t`);
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Net = { date: string; status: RoadStatus; blockedKm: number }[];
/** Día en que la red se reabre (los km cortados bajan a menos del 60% del pico): el grano retenido sale todo junto. */
function findWave(network: Net) {
  let pk = -1;
  for (let i = 0; i < network.length; i++) if (blocked(network[i].status) && (pk < 0 || network[i].blockedKm > network[pk].blockedKm)) pk = i;
  if (pk < 0) return null;
  const peak = network[pk].blockedKm;
  const from = network.findIndex((d) => d.blockedKm >= peak * 0.15);
  for (let i = pk + 1; i < network.length; i++) {
    if (network[i].date && network[i].blockedKm <= peak * 0.6) return { date: network[i].date, firstCut: network[from].date, days: i - from };
  }
  return null;
}

/** Lo que pasa después del lote: la ola de camiones al reabrir los caminos, el río y los buques que esperan en tus terminales. */
export function PortCard({ network, pickups }: {
  network: Net;
  pickups: { destinationId: string; status: string; tonnes: number }[];
}) {
  const [port, setPort] = useState<PortData | null>(null);
  useEffect(() => { fetch("/api/port").then((r) => r.json()).then(setPort).catch(() => {}); }, []);

  const wave = findWave(network);
  const held = pickups.filter((p) => p.status === "en_riesgo").reduce((s, p) => s + p.tonnes, 0);

  const count = new Map<string, number>();
  for (const p of pickups) count.set(p.destinationId, (count.get(p.destinationId) ?? 0) + 1);
  const terminals = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id);

  if (!port) return <div className="glass-dark pointer-events-auto absolute left-[264px] top-4 h-[300px] w-[300px] animate-pulse rounded-panel motion-reduce:animate-none" aria-hidden />;

  const { river } = port;
  const obs = river.obs.slice(-30);
  const last = obs[obs.length - 1];
  const first = obs[0];
  const fc = river.forecast.days.filter((d) => d.m != null && d.date > last.date) as { date: string; m: number; lo: number | null; hi: number | null }[];
  const peak = fc.reduce<(typeof fc)[number] | null>((a, d) => (!a || d.m > a.m ? d : a), null);
  const overAlert = !!peak && peak.m >= river.alert;

  // sparkline: 30 días observados + pronóstico punteado + línea de alerta
  const W = 268, H = 54;
  const t0 = Date.parse(first.date), t1 = Date.parse((fc.at(-1) ?? last).date);
  const vals = [...obs.map((o) => o.m), ...fc.map((d) => d.m), river.alert];
  const lo = Math.min(...vals) - 0.08, hi = Math.max(...vals) + 0.08;
  const x = (d: string) => ((Date.parse(d) - t0) / (t1 - t0 || 1)) * W;
  const y = (m: number) => H - ((m - lo) / (hi - lo)) * H;
  const line = obs.map((o, i) => `${i ? "L" : "M"}${x(o.date).toFixed(1)},${y(o.m).toFixed(1)}`).join("");
  const fline = [last, ...fc].map((o, i) => `${i ? "L" : "M"}${x(o.date).toFixed(1)},${y(o.m).toFixed(1)}`).join("");

  const ann = port.lineup.announced;

  return (
    <section className="glass-dark pointer-events-auto absolute left-[264px] top-4 flex w-[300px] flex-col gap-3 rounded-panel px-4 pb-4 pt-4" aria-label="Puerto y río">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Después del lote · puerto</p>

      {wave && (
        <div className="rounded-card border border-nino/40 bg-nino/10 px-3.5 py-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-nino">Ola de camiones · {shortDay(wave.date).toLowerCase()}</p>
          <p className="mt-1 text-[14px] leading-snug">
            Se reabren los caminos tras {wave.days} días cortados y el grano retenido de toda la zona sale junto
            {held > 0 ? <> (<b className="font-mono">{Math.round(held).toLocaleString("es-AR")} t</b> tuyas)</> : null}.
          </p>
          <p className="mt-1 text-[13px] text-on-dark/68">Pedí los cupos STOP para esa semana antes del {shortDay(wave.firstCut).toLowerCase()}, mientras todavía se puede salir.</p>
        </div>
      )}

      <div>
        <div className="flex items-baseline gap-2">
          <Waves size={15} className="self-center text-water" aria-hidden />
          <span className="text-[13px] font-bold">Paraná en Rosario</span>
          <span className="ml-auto font-mono text-[22px] font-bold leading-none">{fmtM(last.m)} m</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 h-[54px] w-full overflow-visible" role="img"
          aria-label={`Altura del río: ${fmtM(first.m)} m el ${ddmm(first.date)}, ${fmtM(last.m)} m hoy${peak ? `, pronóstico ${fmtM(peak.m)} m el ${ddmm(peak.date)}` : ""}`}>
          <line x1={0} x2={W} y1={y(river.alert)} y2={y(river.alert)} stroke="var(--color-cut)" strokeDasharray="3 3" strokeWidth={1} opacity={0.8} />
          <text x={2} y={y(river.alert) - 3} fontSize={9} fill="var(--color-cut)">alerta {fmtM(river.alert)} m</text>
          <path d={line} fill="none" stroke="var(--color-water)" strokeWidth={2} strokeLinejoin="round" />
          {fc.length > 0 && <path d={fline} fill="none" stroke="var(--color-water)" strokeWidth={2} strokeDasharray="4 3" opacity={0.75} />}
          {peak && <circle cx={x(peak.date)} cy={y(peak.m)} r={3} fill={overAlert ? "var(--color-cut)" : "var(--color-water)"} />}
        </svg>
        <p className="mt-1.5 text-[13px] leading-snug text-on-dark/80">
          {last.m - first.m >= 0 ? "Subió" : "Bajó"} {fmtM(Math.abs(last.m - first.m))} m en 30 días.
          {peak && <> El INA pronostica <b className="font-mono">{fmtM(peak.m)} m</b> el {shortDay(peak.date).toLowerCase()}{overAlert ? ", sobre el nivel de alerta" : ""}.</>}
        </p>
        <p className="mt-1 text-[12px] leading-snug text-on-dark/60">Con el río alto los buques cargan completos: las terminales van a pedir más camiones.</p>
      </div>

      {terminals.length > 0 && (
        <div>
          <p className="flex items-center gap-1.5 text-[13px] font-bold"><Anchor size={14} className="text-grass-500" aria-hidden />Buques anunciados en tus terminales</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {terminals.map((id) => {
              const p = ann.ports[id];
              const grain = p && Object.entries(p.byProduct).find(([k]) => !k.startsWith("Subprod"));
              return (
                <li key={id} className="flex items-baseline gap-2 text-[13px]">
                  <span className="truncate">{PORT_NAME[id] ?? id}</span>
                  <span className="ml-auto shrink-0 font-mono font-bold">{p ? fmtT(p.tonnes) : "—"}</span>
                  {grain && <span className="w-[86px] shrink-0 truncate text-right text-on-dark/60">{grain[0].toLowerCase()} {fmtT(grain[1])}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="text-[11px] leading-snug text-on-dark/50">
        INA · Prefectura{port.live ? " (en vivo)" : ` (al ${ddmm(last.date)})`} · Line-up MAGyP al {ddmm(ann.date)}
      </p>
    </section>
  );
}
