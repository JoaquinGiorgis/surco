"use client";
import { Box, CalendarPlus, Link2, Route, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { DayCell, StatusPill, shortDay } from "@/components/ui";
import type { LngLat, RoadStatus } from "@/lib/logistics";
import { useSurco } from "./SurcoProvider";

const Sim3D = dynamic(() => import("@/components/Sim3D"), { ssr: false });

type Leg = { id: number; name: string; surface: string; km: number; status: RoadStatus; cutFrom: string | null; reopens: string | null };
type Producer = {
  access: { legs: Leg[] };
  forecast: { date: string; rainMm: number; rainNinoMm: number; roadStatus: RoadStatus }[];
  aiSummary: string;
};

const CROP: Record<string, string> = { trigo: "Trigo", soja: "Soja", maiz: "Maíz", girasol: "Girasol" };
const SOURCE: Record<string, string> = { inta: "INTA", satellite: "satélite", manual: "declarado" };
const fmt = (n: number, d = 0) => n.toLocaleString("es-AR", { maximumFractionDigits: d });
const low = (iso: string) => shortDay(iso).toLowerCase();

/** Figma "Modal cliente" (10:262): ficha del lote elegido, sobre el mapa atenuado. */
export default function LotSheet() {
  const { fleet, selectedLot, setSelectedLot, scenario, dates, day, setDay, pickups, accessStatus, accessCutDay } = useSurco();
  const [res, setRes] = useState<{ key: string; data: Producer | null } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [bigLot, setBigLot] = useState<string | null>(null); // recorrido 3D en grande
  const big = !!selectedLot && bigLot === selectedLot;

  const fClient = fleet?.clients.find((c) => c.lots.some((l) => l.id === selectedLot));
  const fLot = fClient?.lots.find((l) => l.id === selectedLot);
  const found = fClient && fLot ? { client: fClient, lot: fLot } : null;

  const token = found?.client.token ?? null;
  const key = token ? `${token}|${scenario}` : "";
  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetch(`/api/producer/${token}?scenario=${scenario}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((data) => alive && setRes({ key: `${token}|${scenario}`, data }));
    return () => { alive = false; };
  }, [token, scenario]);
  const data = res?.key === key ? res.data : null;

  useEffect(() => {
    if (!selectedLot) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (big) setBigLot(null); else setSelectedLot(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedLot, setSelectedLot, big]);

  // prioridad = orden del lote en la agenda (un retiro programado por lote)
  const { priority, next } = useMemo(() => {
    const seen = new Set<string>();
    const order = pickups.filter((p) => p.status === "programado" && !seen.has(p.lotId) && seen.add(p.lotId));
    const i = order.findIndex((p) => p.lotId === selectedLot);
    return { priority: i >= 0 ? i + 1 : null, next: i >= 0 ? order[i] : null };
  }, [pickups, selectedLot]);

  if (!found) return null;
  const { client, lot } = found;
  const cut = accessCutDay(lot.id);
  const legs = data?.access.legs ?? [];
  const strip = dates.slice(0, 12);
  const link = typeof window !== "undefined" ? `${window.location.origin}/p/${client.token}` : `/p/${client.token}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(
    `Hola ${client.producer}, Transportes Pampa organiza los retiros de la semana. Marcá tu lote y confirmá cuándo está lista la cosecha: ${link}`,
  )}`;

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink-900/55 p-4 backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && setSelectedLot(null)}>
      <div role="dialog" aria-modal="true" aria-labelledby="lot-sheet-title"
        className="glass-dark relative flex max-h-full w-full max-w-[600px] flex-col gap-4 overflow-y-auto rounded-sheet bg-ink-900/70 p-6">
        <button ref={closeRef} type="button" onClick={() => setSelectedLot(null)} aria-label="Cerrar"
          className="absolute right-5 top-5 grid size-9 place-items-center rounded-full bg-white/10 text-on-dark transition hover:bg-white/18 focus-visible:outline-2 focus-visible:outline-grass-500">
          <X size={18} strokeWidth={2.5} />
        </button>

        {/* encabezado */}
        <header className="flex gap-4 pr-10">
          <LotThumb ring={lot.ring} />
          <div className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Cliente{priority ? ` · prioridad ${priority}` : ""}</p>
            <h2 id="lot-sheet-title" className="text-[24px] font-bold leading-[1.1] tracking-display">{client.farm} · {lot.name}</h2>
            <p className="text-[13px] text-on-dark/68">{client.producer}{client.phone ? ` · ${client.phone}` : ""}</p>
            <div className="mt-1">
              {cut >= 0 && dates[cut]
                ? <StatusPill status={accessStatus(lot.id, cut)} label={`Acceso corta ${low(dates[cut])}`} />
                : <StatusPill status="ok" label="Transitable" />}
            </div>
          </div>
        </header>

        {/* datos */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Superficie" value={`${fmt(lot.hectares)} ha`} hint={`${fmt(lot.dirtKm, 1)} km de tierra`} />
          <Stat label="Cultivo" value={CROP[lot.crop] ?? lot.crop}
            hint={`${SOURCE[lot.cropSource] ?? lot.cropSource}${lot.cropConfidence != null ? ` · ${Math.round(lot.cropConfidence * 100)}%` : ""}`} />
          <Stat label="A retirar" value={`${fmt(lot.tonnes)} t`} hint={`${fmt(lot.yieldTHa, 1)} t/ha`} />
          <Stat label="Cosecha lista" value={lot.harvestReady ? shortDay(lot.harvestReady) : "Sin dato"} hint={lot.harvestReady ? "aviso productor" : "falta confirmar"} />
        </div>

        {/* acceso */}
        <section aria-labelledby="lot-sheet-access" className="flex flex-col gap-2">
          <h3 id="lot-sheet-access" className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-on-dark/80">
            <Route size={14} className="text-grass-500" aria-hidden />Cómo llega el camión
          </h3>
          {!data && <p className="rounded-card bg-white/6 px-3.5 py-3 text-[13px] text-on-dark/68">Cargando camino…</p>}
          {data && legs.length === 0 && <p className="rounded-card bg-white/6 px-3.5 py-3 text-[13px] text-on-dark/68">El lote sale directo al asfalto.</p>}
          {legs.map((l) => (
            <div key={l.id} className="flex items-center gap-3 rounded-card bg-white/6 px-3.5 py-2.5">
              <span className="min-w-0 flex-1 truncate text-[14px]">{l.name} · {l.surface}</span>
              <span className="font-mono text-[12px] text-on-dark/68">{fmt(l.km, 1)} km</span>
              {l.cutFrom
                ? <StatusPill status="cortado" label={`Corta ${low(l.cutFrom)}${l.reopens ? ` → ${low(l.reopens)}` : ""}`} />
                : l.status === "riesgo" ? <StatusPill status="riesgo" /> : <StatusPill status="ok" />}
            </div>
          ))}
        </section>

        {/* 12 días */}
        {strip.length > 0 && (
          <div className="flex gap-1 overflow-x-auto pb-1" aria-label="Estado del acceso, próximos 12 días">
            {strip.map((d, i) => {
              const f = data?.forecast.find((x) => x.date === d);
              return <DayCell key={d} date={d} rainMm={f ? (scenario === "nino" ? f.rainNinoMm : f.rainMm) : 0} status={accessStatus(lot.id, i)} selected={i === day} onSelect={() => setDay(i)} />;
            })}
          </div>
        )}

        {/* recorrido del camión ese día, con esas condiciones (POV 3D sobre Google 3D Tiles) */}
        <section aria-label={`Recorrido del camión el ${dates[day] ? low(dates[day]) : ""}`} className="overflow-hidden rounded-card border border-white/14">
          <div className="h-[300px]">
            {big
              ? <div className="grid h-full place-items-center text-[13px] text-on-dark/60">Recorrido abierto en grande</div>
              : <Sim3D token={client.token} lot={lot.id} day={day} compact onExpand={() => setBigLot(lot.id)} />}
          </div>
        </section>

        {/* acciones */}
        <footer className="flex flex-wrap items-center gap-2 pt-1">
          <a href={wa} target="_blank" rel="noreferrer" className="glass-clear inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-bold hover:bg-white/10">
            <Link2 size={17} aria-hidden />Enviar link al productor
          </a>
          <Link href={`/3d?token=${client.token}&lot=${lot.id}`} className="glass-clear inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-bold hover:bg-white/10">
            <Box size={17} aria-hidden />Ver en 3D
          </Link>
          <Link href="/app/agenda" onClick={() => setSelectedLot(null)}
            className="ml-auto inline-flex h-11 items-center gap-2 rounded-full bg-grass-500 px-5 text-[14px] font-bold text-ink-900 hover:brightness-110">
            <CalendarPlus size={17} aria-hidden />Programar retiro{next ? ` · ${low(next.date)}` : ""}
          </Link>
        </footer>
      </div>

      {/* recorrido 3D en grande: mismo lote y día, con la tira de días para cambiar de condición */}
      {big && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/80 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setBigLot(null)}>
          <div role="dialog" aria-modal="true" aria-label={`Recorrido del camión a ${client.farm} · ${lot.name}`}
            className="glass-dark flex h-[min(900px,94vh)] w-[min(1480px,96vw)] flex-col overflow-hidden rounded-sheet">
            <div className="relative min-h-0 flex-1">
              <Sim3D token={client.token} lot={lot.id} day={day} compact onClose={() => setBigLot(null)} />
            </div>
            <div className="flex items-center gap-4 border-t border-white/10 px-5 py-3">
              <div className="min-w-0 shrink-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-grass-500">Recorrido del camión</p>
                <p className="truncate text-[15px] font-bold">{client.farm} · {lot.name}</p>
              </div>
              <div className="flex flex-1 gap-1 overflow-x-auto" aria-label="Elegí el día">
                {dates.map((d, i) => {
                  const f = data?.forecast.find((x) => x.date === d);
                  return <DayCell key={d} date={d} rainMm={f ? (scenario === "nino" ? f.rainNinoMm : f.rainMm) : 0} status={accessStatus(lot.id, i)} selected={i === day} onSelect={() => setDay(i)} />;
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-card border border-white/12 bg-white/5 px-3.5 py-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-on-dark/68">{label}</p>
      <p className="mt-1 text-[20px] font-bold leading-tight tracking-title">{value}</p>
      <p className="mt-0.5 truncate text-[12px] text-on-dark/68">{hint}</p>
    </div>
  );
}

const TILE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";
const W = 132, H = 96;

/** Miniatura satelital del lote: tiles Esri + polígono, sin instanciar otro mapa. */
function LotThumb({ ring }: { ring: LngLat[] }) {
  const view = useMemo(() => {
    if (ring.length < 3) return null;
    const px = (z: number) => ring.map(([lng, lat]) => {
      const s = 256 * 2 ** z, r = (lat * Math.PI) / 180;
      return [((lng + 180) / 360) * s, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * s];
    });
    let z = 17, pts = px(z);
    const span = (p: number[][]) => [Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]))];
    while (z > 10 && (span(pts)[0] > W * 0.7 || span(pts)[1] > H * 0.7)) pts = px(--z);
    const cx = (Math.max(...pts.map((p) => p[0])) + Math.min(...pts.map((p) => p[0]))) / 2;
    const cy = (Math.max(...pts.map((p) => p[1])) + Math.min(...pts.map((p) => p[1]))) / 2;
    const x0 = cx - W / 2, y0 = cy - H / 2;
    const tiles: { x: number; y: number; left: number; top: number }[] = [];
    for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + W) / 256); tx++)
      for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + H) / 256); ty++)
        tiles.push({ x: tx, y: ty, left: tx * 256 - x0, top: ty * 256 - y0 });
    return { z, tiles, poly: pts.map((p) => `${(p[0] - x0).toFixed(1)},${(p[1] - y0).toFixed(1)}`).join(" ") };
  }, [ring]);

  return (
    <div className="relative shrink-0 overflow-hidden rounded-card border border-white/16 bg-ink-900" style={{ width: W, height: H }} aria-hidden>
      {view?.tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`${t.x}-${t.y}`} src={`${TILE}/${view.z}/${t.y}/${t.x}`} alt="" width={256} height={256} className="absolute max-w-none" style={{ left: t.left, top: t.top }} />
      ))}
      {view && (
        <svg className="absolute inset-0" width={W} height={H}>
          <polygon points={view.poly} fill="rgba(60,203,78,.28)" stroke="#d9f99d" strokeWidth={2} strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}
