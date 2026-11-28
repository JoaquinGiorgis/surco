"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MlMap, Marker } from "maplibre-gl";
import { ChevronLeft, ChevronRight, Clock, Megaphone, Route as RouteIcon, Send, TriangleAlert } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { StatusPill, shortDay } from "@/components/ui";
import type { LngLat, Pickup } from "@/lib/logistics";
import { Reports } from "../Reports";
import Route3DModal from "../Route3DModal";
import { type RoadFeature, useSurco } from "../SurcoProvider";

const Sim3D = dynamic(() => import("@/components/Sim3D"), { ssr: false });

const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};

/** Figma "03 · Ruta del día": la ruta sugerida (sin tramos cortados) vs la más corta, para un camión y un día. */

type Line = { type: "LineString"; coordinates: LngLat[] };
type RouteReport = { id: number; status: "pasable" | "complicado" | "intransitable"; title: string; author: string; createdAt: string; confirms: number };
type RouteOpt = { id: string; reports: RouteReport[]; viaAccess: boolean; geometry: Line; km: number; durationMin: number; dirtKm: number; cutKm: number; riskKm: number; firstCutDate: string | null };
type RouteRes = {
  date: string;
  fallback: boolean;
  lot: { id: string; name: string; farm: string; lngLat: LngLat } | null;
  junction: LngLat | null;
  access: { geometry: { type: "MultiLineString"; coordinates: LngLat[][] }; km: number; dirtKm: number; cutKm: number; riskKm: number; durationMin: number; reports: RouteReport[] } | null;
  base: { name: string; lngLat: LngLat; geometry: Line; km: number; durationMin: number } | null;
  destination: { id: string | null; name: string; lngLat: LngLat };
  recommended: RouteOpt;
  shortest: RouteOpt;
  alternatives: RouteOpt[];
};

const LOAD_MIN = 80; // ~1 h 20 de carga
const toMin = (hhmm: string) => (hhmm.includes(":") ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : 6 * 60);
const hhmm = (m: number) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`;
const dur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);
const km = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });
const truckNo = (id: string) => id.replace(/\D/g, "").padStart(2, "0");
const latlng = (p: LngLat) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`;

export default function RutaDelDia() {
  const { fleet, pickups, day, setDay, dates, scenario, roads, accessStatus } = useSurco();
  const [truckId, setTruckId] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [pickedRoute, setPickedRoute] = useState<string | null>(null);
  const [show3d, setShow3d] = useState(false);
  // Un solo visor 3D: vive en la vista previa del panel y se mueve al modal grande sin recargar.
  const [host] = useState(() => (typeof document === "undefined" ? null : Object.assign(document.createElement("div"), { style: "position:relative;width:100%;height:100%" })));
  const smallSlot = useRef<HTMLDivElement>(null);
  const bigSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = show3d ? bigSlot.current : smallSlot.current;
    if (host && target && host.parentElement !== target) target.appendChild(host);
  });
  const [res, setRes] = useState<{ key: string; data: RouteRes | null; error: string | null } | null>(null);

  // si el día elegido no tiene retiros, saltamos al primer día que tenga
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !dates.length || !pickups.length) return;
    jumped.current = true;
    if (pickups.some((p) => p.date === dates[day] && p.truckIds.length)) return;
    const i = dates.findIndex((d, i) => i >= day && pickups.some((p) => p.date === d && p.truckIds.length));
    if (i >= 0) setDay(i);
  }, [dates, pickups, day, setDay]);

  const date = dates[day] ?? "";
  const allDayPickups = useMemo(() => pickups.filter((p) => p.date === date && p.truckIds.length), [pickups, date]);
  // cliente elegido (por defecto, el primero con retiro ese día)
  const activeClient = clientId ?? allDayPickups[0]?.clientId ?? fleet?.clients[0]?.id ?? null;
  const client = fleet?.clients.find((c) => c.id === activeClient);
  const dayPickups = useMemo(() => allDayPickups.filter((p) => p.clientId === activeClient), [allDayPickups, activeClient]);
  const trucks = useMemo(() => {
    const ids = [...new Set(dayPickups.flatMap((p) => p.truckIds))].sort();
    return ids.map((id) => fleet?.trucks.find((t) => t.id === id) ?? { id, plate: "", driver: "", capacityT: 30 });
  }, [dayPickups, fleet]);
  const activeTruck = truckId && trucks.some((t) => t.id === truckId) ? truckId : trucks[0]?.id ?? null;
  const pickup: Pickup | undefined = dayPickups.find((p) => activeTruck && p.truckIds.includes(activeTruck));
  const truck = trucks.find((t) => t.id === activeTruck);
  // sin retiro ese día para el cliente: igual mostramos la ruta de referencia a su primer lote
  const lotId = pickup?.lotId ?? client?.lots[0]?.id ?? null;
  const lot = useMemo(() => fleet?.clients.flatMap((c) => c.lots.map((l) => ({ ...l, farm: c.farm }))).find((l) => l.id === lotId), [fleet, lotId]);

  const key = lotId && date ? `lot=${lotId}${pickup ? `&dest=${pickup.destinationId}` : ""}&date=${date}&scenario=${scenario}` : "";
  useEffect(() => {
    if (!key) return;
    const ac = new AbortController();
    fetch(`/api/route?${key}`, { signal: ac.signal })
      .then(async (r) => {
        const j = await r.json();
        setRes(r.ok ? { key, data: j as RouteRes, error: null } : { key, data: null, error: j.error ?? "No pudimos calcular la ruta" });
      })
      .catch((e) => { if (!ac.signal.aborted) setRes({ key, data: null, error: String(e) }); });
    return () => ac.abort();
  }, [key]);
  const route = res?.key === key ? res.data : null;
  const loadingRoute = !!key && res?.key !== key;
  const error = res?.key === key ? res.error : null;

  const sugg = route?.recommended;
  // segunda tarjeta: la más corta si no es la sugerida, si no la otra alternativa
  const other = route ? (route.shortest.id !== route.recommended.id ? route.shortest : route.alternatives.find((a) => a.id !== route.recommended.id) ?? null) : null;
  const otherIsShortest = !!route && !!other && other.id === route.shortest.id;
  // ruta elegida (tocando la tarjeta): se resalta en el mapa y es la que se manda al chofer
  const rec = pickedRoute && other && pickedRoute === other.id ? other : sugg;
  const pickedAlt = !!rec && !!sugg && rec.id !== sugg.id;

  // horario: salimos de la base para llegar al lote cuando abre la ventana
  const times = useMemo(() => {
    if (!route || !rec || !pickup) return null;
    const start = toMin(pickup.from);
    const toLot = (route.base?.durationMin ?? 0) + (route.access?.durationMin ?? 0);
    const leave = Math.floor((start - toLot - 10) / 5) * 5;
    const loaded = start + LOAD_MIN;
    const junction = loaded + (route.access?.durationMin ?? 0);
    const arrive = loaded + rec.durationMin;
    return { leave, start, loaded, junction, arrive };
  }, [route, rec, pickup]);

  // avisos de la ruta elegida: reportes de la comunidad (por semáforo) y el pronóstico, de más grave a menos
  const warnings = useMemo(() => {
    if (!rec) return [];
    const out: { tone: "cut" | "warn" | "ok"; text: string }[] = [];
    const clean = route?.alternatives.find((a) => a.id !== rec.id && !a.reports.some((r) => r.status === "intransitable"));
    for (const r of rec.reports) {
      const who = `${r.author}, ${ago(r.createdAt)}${r.confirms ? ` · ${r.confirms} lo confirman` : ""}`;
      if (r.status === "intransitable")
        out.push({ tone: "cut", text: `Reportado intransitable: "${r.title}" (${who}). ${clean ? "Tomá la otra ruta." : "No mandes el camión: mové el retiro hasta que lo marquen resuelto."}` });
      else if (r.status === "complicado")
        out.push({ tone: "warn", text: `Reportado complicado: "${r.title}" (${who}). Andá despacio y avisá al chofer; cargado puede quedarse.` });
      else out.push({ tone: "ok", text: `Reportado pasable: "${r.title}" (${who}).` });
    }
    if (rec.cutKm > 0) out.push({ tone: "cut", text: `Hay ${km(rec.cutKm)} km cortados en el camino este día. Con lluvia no entra: mové el retiro a un día anterior.` });
    else if (rec.riskKm > 0) out.push({ tone: "warn", text: `${km(rec.riskKm)} km de tierra en riesgo: salí temprano y cargá primero, si llueve a la tarde se puede cortar.` });
    else if (rec.firstCutDate) {
      const d = Math.round((new Date(rec.firstCutDate).getTime() - new Date(date).getTime()) / 864e5);
      if (d <= 2) out.push({ tone: "warn", text: `El acceso de tierra se corta el ${shortDay(rec.firstCutDate).toLowerCase()}. Es la última ventana: que no se demore la carga.` });
    }
    const rank = { cut: 0, warn: 1, ok: 2 };
    return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
  }, [rec, date, route]);

  const waText = useMemo(() => {
    if (!route || !rec || !pickup || !times) return "";
    const pts = [route.lot?.lngLat, route.junction, route.destination.lngLat].filter(Boolean) as LngLat[];
    const gmaps = `https://www.google.com/maps/dir/?api=1&origin=${latlng(pts[0])}&destination=${latlng(pts[pts.length - 1])}${pts.length > 2 ? `&waypoints=${latlng(pts[1])}` : ""}&travelmode=driving`;
    return [
      `Ruta ${shortDay(pickup.date)} · Camión ${truckNo(activeTruck ?? "")}${truck?.plate ? ` (${truck.plate})` : ""}`,
      `Salida de base: ${hhmm(times.leave)}`,
      `Carga en ${lot?.farm ?? ""} ${lot?.name ?? ""} a las ${hhmm(times.start)} (${pickup.tonnes} t)`,
      route.access ? `Salí por ${km(route.access.km)} km de tierra hasta el asfalto (${hhmm(times.junction)})` : "",
      `Descarga en ${route.destination.name}, llegada ~${hhmm(times.arrive)}`,
      `${km(rec.km)} km · ${dur(rec.durationMin)} · ${km(rec.dirtKm)} km de tierra${rec.cutKm > 0 ? ` · ${km(rec.cutKm)} km CORTADOS` : " · sin tramos cortados"}`,
      ...warnings.filter((w) => w.tone !== "ok").map((w) => `Ojo: ${w.text}`),
      `Mapa: ${gmaps}`,
    ].filter(Boolean).join("\n");
  }, [route, rec, pickup, times, truck, activeTruck, lot, warnings]);

  return (
    <>
      <RouteMap roads={roads} day={day} route={route} selectedId={rec?.id ?? null} />
      {show3d && client && lot && (
        <Route3DModal slotRef={bigSlot} title={`${lot.farm} · ${lot.name}`} day={day} dates={dates}
          statusOf={(i) => accessStatus(lot.id, i)} onDay={setDay} onClose={() => setShow3d(false)} />
      )}
      {host && client && lot && createPortal(
        <Sim3D token={client.token} lot={lot.id} day={day} compact
          onExpand={show3d ? undefined : () => setShow3d(true)} onClose={show3d ? () => setShow3d(false) : undefined} />,
        host,
      )}

      <section className="glass-dark pointer-events-auto absolute bottom-4 right-4 top-4 flex w-[420px] flex-col gap-3.5 overflow-y-auto rounded-panel px-5 pb-4 pt-5" aria-label="Ruta del día">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Ruta · {date ? shortDay(date) : "…"}</p>
          <div className="glass-clear ml-auto flex items-center rounded-full p-0.5" role="group" aria-label="Elegir día">
            <button type="button" aria-label="Día anterior" disabled={day <= 0} onClick={() => setDay(day - 1)} className="rounded-full p-1 text-on-dark/80 hover:text-on-dark disabled:opacity-35"><ChevronLeft size={15} /></button>
            <span className="min-w-[52px] text-center font-mono text-[12px] font-bold">{date ? shortDay(date) : "—"}</span>
            <button type="button" aria-label="Día siguiente" disabled={day >= dates.length - 1} onClick={() => setDay(day + 1)} className="rounded-full p-1 text-on-dark/80 hover:text-on-dark disabled:opacity-35"><ChevronRight size={15} /></button>
          </div>
        </div>

        {fleet && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark/68">Cliente</span>
            <select value={activeClient ?? ""} onChange={(e) => { setClientId(e.target.value); setTruckId(null); setPickedRoute(null); }}
              className="h-10 rounded-card border border-white/16 bg-ink-900/70 px-3 text-[14px] font-bold text-on-dark focus-visible:outline-2 focus-visible:outline-grass-500">
              {fleet.clients.map((c) => {
                const has = allDayPickups.some((p) => p.clientId === c.id);
                return <option key={c.id} value={c.id}>{c.farm} · {c.producer}{has ? " · retiro hoy" : ""}</option>;
              })}
            </select>
          </label>
        )}

        <h2 className="text-[24px] font-bold leading-[1.1] tracking-display">
          {pickup ? <>Camión {truckNo(activeTruck ?? "")} → {lot?.farm ?? pickup.lotId} → {pickup.destinationName}</>
            : lot ? <>Base → {lot.farm} · {lot.name}</> : dates.length ? "Sin lotes" : "Cargando…"}
        </h2>

        {trucks.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Camión">
            {trucks.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={t.id === activeTruck} onClick={() => setTruckId(t.id)} title={`${t.plate} · ${t.driver}`}
                className={`rounded-full border px-3 py-1 font-mono text-[12px] font-bold transition ${t.id === activeTruck ? "border-grass-500 bg-grass-500 text-ink-900" : "border-white/20 bg-white/4 text-on-dark/80 hover:bg-white/10"}`}>
                {truckNo(t.id)}
              </button>
            ))}
          </div>
        )}
        {truck?.driver && <p className="-mt-1.5 text-[13px] text-on-dark/68">{truck.driver} · {truck.plate}{pickup ? ` · ${pickup.tonnes} t en ${pickup.truckIds.length} camiones` : ""}</p>}

        {!pickup && lot && dates.length > 0 && <p className="text-[14px] text-on-dark/68">No hay retiro programado para este cliente el {date ? shortDay(date).toLowerCase() : ""}: te mostramos la ruta de referencia al lote.</p>}
        {loadingRoute && <p className="text-[14px] text-on-dark/68">Calculando ruta…</p>}
        {error && <p className="rounded-card border border-cut/50 bg-cut/10 px-3 py-2 text-[13px]">{error}</p>}

        {route && rec && (
          <>
            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Elegí la ruta">
              {sugg && <RouteCard title="Sugerida" opt={sugg} selected={rec.id === sugg.id} onSelect={() => setPickedRoute(null)} />}
              {other ? <RouteCard title={otherIsShortest ? "Más corta" : "Alternativa"} opt={other} alt selected={rec.id === other.id} onSelect={() => setPickedRoute(other.id)} /> : (
                <div className="rounded-card border border-white/12 bg-ink-900/45 px-3.5 py-3 text-[13px] text-on-dark/68">La sugerida ya es la más corta.</div>
              )}
            </div>
            {pickedAlt && <p className="-mt-1 text-[12px] text-warn">Ruta alternativa marcada en naranja en el mapa. {rec.cutKm > 0 ? "Ojo: pasa por tramos cortados ese día." : ""}</p>}
            {route.fallback && <p className="text-[12px] text-on-dark/68">El ruteador público no respondió: distancia estimada en línea recta.</p>}

            {times && (
              <ol className="relative flex flex-col gap-3 pl-6" aria-label="Paradas">
                <span className="absolute bottom-3 left-[7px] top-3 w-0.5 rounded bg-white/14" aria-hidden />
                <Stop color="bg-white" time={hhmm(times.leave)} title="Salida de la base" detail={route.base ? `${route.base.name.replace(/^Base /, "")} · ${km(route.base.km)} km` : "Base"} />
                <Stop color="bg-grass-500" time={hhmm(times.start)} title={`Carga en ${lot?.name ?? "el lote"}`} detail={`${lot?.farm ?? ""} · ~1 h 20 de carga · ${pickup?.tonnes ?? 0} t ${lot?.crop ?? ""}`} />
                {route.access && route.junction && (
                  <Stop color="bg-warn" time={hhmm(times.junction)} title="Empalme con el asfalto"
                    detail={`${km(route.access.km)} km de tierra${route.access.cutKm > 0 ? ` · ${km(route.access.cutKm)} km cortados` : route.access.riskKm > 0 ? ` · ${km(route.access.riskKm)} km en riesgo` : " · transitable"}`} />
                )}
                <Stop color="bg-water" time={hhmm(times.arrive)} title={`Descarga en ${route.destination.name}`} detail={`Turno STOP ${hhmm(Math.floor(times.arrive / 60) * 60)}–${hhmm(Math.floor(times.arrive / 60) * 60 + 120)}`} />
              </ol>
            )}

            {warnings.map((w) => (
              <div key={w.text} role="note"
                className={`flex gap-2.5 rounded-card border px-3.5 py-3 text-[13px] leading-snug ${w.tone === "cut" ? "border-cut/55 bg-cut/12" : w.tone === "warn" ? "border-warn/55 bg-warn/12" : "border-grass-500/45 bg-grass-500/10"}`}>
                {w.tone === "ok" ? <Megaphone size={16} className="mt-0.5 shrink-0 text-grass-500" aria-hidden />
                  : <TriangleAlert size={16} className={`mt-0.5 shrink-0 ${w.tone === "cut" ? "text-cut" : "text-warn"}`} aria-hidden />}
                <p>{w.text}</p>
              </div>
            ))}

            <div className="mt-auto flex flex-col gap-2 pt-1">
              {client && lot && (
                <section aria-label="Recorrido del camión en 3D" className="overflow-hidden rounded-card border border-white/14">
                  <div ref={smallSlot} className="relative h-[220px]">
                    {show3d && <div className="absolute inset-0 grid place-items-center text-[13px] text-on-dark/60">Recorrido abierto en grande</div>}
                  </div>
                </section>
              )}
              {pickup && <a href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noreferrer"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-grass-500 px-5 text-[15px] font-bold tracking-title text-ink-900 hover:brightness-110">
                <Send size={17} aria-hidden />Mandar ruta al chofer
              </a>}
            </div>
          </>
        )}
      </section>

      {/* referencias: apiladas arriba del sidebar (que está anclado abajo a la izquierda) */}
      <div className="glass-clear pointer-events-auto absolute bottom-[384px] left-4 flex w-[232px] flex-col gap-1.5 rounded-card px-3.5 py-2.5 text-[12px]" aria-label="Referencias">
        <span className="flex items-center gap-2"><i className="h-1 w-6 rounded bg-grass-500 shadow-[0_0_8px_#3ccb4e]" />Sugerida (elegida)</span>
        <span className="flex items-center gap-2"><i className="h-1 w-6 rounded bg-warn shadow-[0_0_8px_#e89b00]" />Alternativa (elegida)</span>
        <span className="flex items-center gap-2"><i className="h-0 w-6 border-t-2 border-dashed border-white/70" />La otra opción</span>
        <span className="flex items-center gap-2"><i className="h-0 w-6 border-t-2 border-dotted border-white/80" />Desde la base</span>
      </div>
    </>
  );
}

function RouteCard({ title, opt, alt = false, selected, onSelect }: { title: string; opt: RouteOpt; alt?: boolean; selected: boolean; onSelect: () => void }) {
  const accent = selected;
  const pill = opt.reports.some((r) => r.status === "intransitable") ? { status: "cortado" as const, label: "Reportada intransitable" }
    : opt.cutKm > 0 ? { status: "cortado" as const, label: "Cortada hoy" }
    : opt.reports.some((r) => r.status === "complicado") ? { status: "riesgo" as const, label: "Reportada complicada" }
    : opt.firstCutDate ? { status: "riesgo" as const, label: `Corta ${shortDay(opt.firstCutDate).toLowerCase()}` }
    : { status: "ok" as const, label: "Sin corte" };
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      className={`flex flex-col gap-2 rounded-card border px-3.5 py-3 text-left transition hover:bg-white/6 focus-visible:outline-2 focus-visible:outline-grass-500 ${accent ? (alt ? "border-warn/80 bg-warn/12" : "border-grass-500/70 bg-grass-500/10") : "border-white/12 bg-ink-900/45"}`}>
      <p className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] ${accent ? (alt ? "text-warn" : "text-grass-500") : "text-on-dark/80"}`}><RouteIcon size={13} aria-hidden />{title}{selected ? " · elegida" : ""}</p>
      <p className="font-mono text-[26px] font-bold leading-none tracking-[-0.02em]">{km(opt.km)}<span className="ml-1 text-[13px] text-on-dark/68">km</span></p>
      <p className="text-[13px] text-on-dark/68">{km(opt.dirtKm)} km de tierra</p>
      <p className="flex items-center gap-1 text-[13px] text-on-dark/80"><Clock size={13} aria-hidden />{dur(opt.durationMin)}</p>
      <StatusPill status={pill.status} label={pill.label} className="self-start" />
    </button>
  );
}

function Stop({ color, time, title, detail }: { color: string; time: string; title: string; detail: string }) {
  return (
    <li className="relative">
      <span className={`absolute -left-6 top-1 h-4 w-4 rounded-full border-2 border-ink-900 ${color}`} aria-hidden />
      <p className="flex items-baseline gap-2 text-[14px] font-bold"><span className="font-mono text-[13px] text-on-dark/80">{time}</span>{title}</p>
      <p className="text-[13px] text-on-dark/68">{detail}</p>
    </li>
  );
}

/* ───────── mapa propio (tapa al mapa compartido mientras estás en /app/rutas) ───────── */

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const STATUS_COLOR = ["match", ["get", "s"], "ok", "#3CCB4E", "riesgo", "#E89B00", "cortado", "#E0433F", "anegado", "#4F8FC0", "#3CCB4E"];
const EMPTY = { type: "FeatureCollection" as const, features: [] };

function RouteMap({ roads, day, route, selectedId }: { roads: RoadFeature[]; day: number; route: RouteRes | null; selectedId: string | null }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const [ready, setReady] = useState(false);
  const [mapObj, setMapObj] = useState<MlMap | null>(null);

  useEffect(() => {
    let m: MlMap | null = null;
    let dead = false;
    import("maplibre-gl").then((ml) => {
      if (dead || !el.current) return;
      lib.current = ml;
      ml.setWorkerUrl("/maplibre-gl-worker.mjs");
      m = new ml.Map({
        container: el.current,
        style: { version: 8, sources: { sat: { type: "raster", tiles: [ESRI], tileSize: 256, attribution: "Esri World Imagery · OpenStreetMap · OSRM" } }, layers: [{ id: "sat", type: "raster", source: "sat", paint: { "raster-brightness-max": 0.7, "raster-saturation": -0.2 } }] },
        center: [-61.0, -33.0],
        zoom: 9.6,
        attributionControl: { compact: true },
      });
      m.on("load", () => {
        const mm = m!;
        mm.addSource("roads", { type: "geojson", data: EMPTY });
        mm.addLayer({ id: "roads-asfalto", type: "line", source: "roads", filter: ["==", ["get", "surface"], "asfalto"], paint: { "line-color": "#ffffff", "line-width": 1.4, "line-opacity": 0.45, "line-dasharray": [3, 2] } });
        mm.addLayer({ id: "roads", type: "line", source: "roads", filter: ["!=", ["get", "surface"], "asfalto"], paint: { "line-color": STATUS_COLOR as never, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.2, 13, 3.5], "line-opacity": 0.8 } });
        mm.addSource("base-leg", { type: "geojson", data: EMPTY });
        mm.addLayer({ id: "base-leg", type: "line", source: "base-leg", layout: { "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": 2, "line-opacity": 0.75, "line-dasharray": [0.5, 2] } });
        mm.addSource("other", { type: "geojson", data: EMPTY });
        mm.addLayer({ id: "other", type: "line", source: "other", paint: { "line-color": "#ffffff", "line-width": 3, "line-opacity": 0.75, "line-dasharray": [2, 1.5] } });
        mm.addSource("rec", { type: "geojson", data: EMPTY });
        mm.addLayer({ id: "rec-glow", type: "line", source: "rec", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#3CCB4E", "line-width": 14, "line-opacity": 0.35, "line-blur": 6 } });
        mm.addLayer({ id: "rec", type: "line", source: "rec", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#7CF08A", "line-width": 4 } });
        setReady(true);
        setMapObj(mm);
      });
      map.current = m;
    });
    return () => { dead = true; setReady(false); setMapObj(null); markers.current.forEach((k) => k.remove()); m?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("roads") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: roads.map((r) => ({ type: "Feature", geometry: r.geometry, properties: { surface: r.properties.surface, s: r.properties.days[day]?.status ?? "ok" } })),
    });
  }, [roads, day, ready]);

  useEffect(() => {
    const m = map.current, ml = lib.current;
    if (!ready || !m || !ml) return;
    markers.current.forEach((k) => k.remove());
    markers.current = [];
    const src = (id: string) => m.getSource(id) as GeoJSONSource | undefined;
    if (!route) {
      for (const id of ["rec", "other", "base-leg"]) src(id)?.setData(EMPTY);
      return;
    }
    const sugg = route.recommended;
    const alt = route.shortest.id !== sugg.id ? route.shortest : route.alternatives.find((a) => a.id !== sugg.id);
    const pickedAlt = !!alt && selectedId === alt.id;
    const rec = pickedAlt ? alt! : sugg;
    const other = pickedAlt ? sugg : alt;
    // la elegida va resaltada: verde si es la sugerida, naranja si es la alternativa
    m.setPaintProperty("rec-glow", "line-color", pickedAlt ? "#E89B00" : "#3CCB4E");
    m.setPaintProperty("rec", "line-color", pickedAlt ? "#FFC266" : "#7CF08A");
    const accessLines = route.access?.geometry.coordinates ?? [];
    src("rec")?.setData({ type: "FeatureCollection", features: [rec.geometry.coordinates, ...accessLines].map((c) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c } })) });
    src("other")?.setData(other ? { type: "Feature", properties: {}, geometry: other.geometry } : EMPTY);
    src("base-leg")?.setData(route.base ? { type: "Feature", properties: {}, geometry: route.base.geometry } : EMPTY);

    const pin = (lngLat: LngLat | null | undefined, label: string, dot: string) => {
      if (!lngLat) return;
      const d = document.createElement("div");
      d.className = "flex items-center gap-1.5 rounded-full border border-white/25 bg-ink-900/80 py-1 pl-1.5 pr-2.5 text-[12px] font-bold text-on-dark shadow-lg backdrop-blur";
      const i = document.createElement("span");
      i.className = `h-3 w-3 rounded-full border-2 border-white ${dot}`;
      d.append(i, document.createTextNode(label));
      markers.current.push(new ml.Marker({ element: d, anchor: "left", offset: [-8, 0] }).setLngLat(lngLat).addTo(m));
    };
    pin(route.base?.lngLat, "Base", "bg-white");
    pin(route.lot?.lngLat, route.lot ? `${route.lot.farm} · ${route.lot.name}` : "Lote", "bg-grass-500");
    pin(route.junction, "Asfalto", "bg-warn");
    pin(route.destination.lngLat, route.destination.name, "bg-water");

    const all: LngLat[] = [...rec.geometry.coordinates, ...accessLines.flat(), ...(other?.geometry.coordinates ?? []), ...(route.base?.geometry.coordinates ?? [])];
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], {
      padding: { top: 60, bottom: 60, left: 300, right: 480 }, maxZoom: 13,
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1000,
    });
  }, [route, ready, selectedId]);

  return (
    <>
      <div className="pointer-events-auto absolute inset-0 z-0"><div ref={el} className="h-full w-full" /></div>
      {/* reportes de la comunidad sobre este mapa: pines, tramo pintado, ficha con votos y botón para reportar */}
      {mapObj && <Reports map={mapObj} />}
    </>
  );
}
