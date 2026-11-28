"use client";
import { area as turfArea, polygon as turfPolygon } from "@turf/turf";
import { Check, Crosshair, Link2, Pencil, RotateCcw, Sparkles, X } from "lucide-react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

type Pt = [number, number];
type Crop = "trigo" | "soja" | "maiz" | "girasol";
type Mode = "dibujo" | "productor";

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const YIELD: Record<Crop, number> = { trigo: 6, soja: 3.5, maiz: 9.5, girasol: 2.2 };
const CROP: Record<Crop, string> = { trigo: "Trigo", soja: "Soja", maiz: "Maíz", girasol: "Girasol" };
const fmt = (n: number, d = 0) => n.toLocaleString("es-AR", { maximumFractionDigits: d });

const geo = (ring: Pt[], closed: boolean): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: [
    ...(ring.length >= 3 ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[...ring, ring[0]]] } }] : []),
    ...(ring.length >= 2 && !closed ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: ring } }] : []),
    ...ring.map((p) => ({ type: "Feature" as const, properties: { v: 1 }, geometry: { type: "Point" as const, coordinates: p } })),
  ],
});

/** Lote provisorio (~1 km²) alrededor del centro del mapa, hasta que el productor marque el suyo. */
const provisional = ([lng, lat]: Pt): Pt[] => {
  const dLat = 0.0045, dLng = 0.0045 / Math.cos((lat * Math.PI) / 180);
  return [[lng - dLng, lat + dLat], [lng + dLng, lat + dLat], [lng + dLng, lat - dLat], [lng - dLng, lat - dLat]];
};

/** Figma "Nuevo cliente" (13:667): dibujar el lote sobre satélite y cargar el cliente. */
export default function NewClientModal({ onClose }: { onClose: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("dibujo");
  const [ring, setRing] = useState<Pt[]>([]);
  const [closed, setClosed] = useState(false);
  const [center, setCenter] = useState<Pt>([-61.1, -33.05]);

  const [farm, setFarm] = useState("");
  const [producer, setProducer] = useState("");
  const [phone, setPhone] = useState("");
  const [manualCrop, setManualCrop] = useState<Crop | null>(null);
  const [autoCrop, setAuto] = useState<{ key: string; crop: Crop | null; confidence: number; source: "satellite" | "inta" } | null>(null);
  const [tonnesEdit, setTonnesEdit] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lotRing = useMemo(() => (mode === "dibujo" ? (closed ? ring : []) : provisional(center)), [mode, closed, ring, center]);
  const hectares = useMemo(() => (lotRing.length >= 3 ? turfArea(turfPolygon([[...lotRing, lotRing[0]]])) / 10000 : 0), [lotRing]);
  const liveHa = useMemo(() => (ring.length >= 3 ? turfArea(turfPolygon([[...ring, ring[0]]])) / 10000 : 0), [ring]);
  // cultivo: el detectado para el lote actual, salvo que lo elijan a mano
  const ringKey = closed ? JSON.stringify(ring) : "";
  const detected = autoCrop && autoCrop.key === ringKey && autoCrop.crop ? autoCrop : null;
  const crop: Crop = manualCrop ?? detected?.crop ?? "soja";
  const cropInfo = manualCrop == null && detected ? { confidence: detected.confidence, source: detected.source } : null;
  const detecting = !!ringKey && manualCrop == null && autoCrop?.key !== ringKey;
  const autoTonnes = Math.round(hectares * YIELD[crop]);
  const tonnes = tonnesEdit != null && tonnesEdit !== "" ? Number(tonnesEdit) : autoTonnes;

  // mapa satelital
  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: { version: 8, sources: { sat: { type: "raster", tiles: [ESRI], tileSize: 256, attribution: "Esri World Imagery" } }, layers: [{ id: "sat", type: "raster", source: "sat" }] },
      center: [-61.1, -33.05], zoom: 12, doubleClickZoom: false, attributionControl: { compact: true },
    });
    m.on("load", () => {
      m.addSource("draw", { type: "geojson", data: geo([], false) });
      m.addLayer({ id: "draw-fill", type: "fill", source: "draw", filter: ["==", "$type", "Polygon"], paint: { "fill-color": "#3ccb4e", "fill-opacity": 0.3 } });
      m.addLayer({ id: "draw-line", type: "line", source: "draw", filter: ["!=", "$type", "Point"], paint: { "line-color": "#d9f99d", "line-width": 2.5 } });
      m.addLayer({ id: "draw-pts", type: "circle", source: "draw", filter: ["==", "$type", "Point"], paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": "#3ccb4e", "circle-stroke-width": 2.5 } });
      setReady(true);
    });
    m.on("moveend", () => { const c = m.getCenter(); setCenter([c.lng, c.lat]); });
    map.current = m;
    return () => m.remove();
  }, []);

  // dibujo de vértices
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || mode !== "dibujo" || closed) return;
    m.getCanvas().style.cursor = "crosshair";
    const near = (a: Pt, b: maplibregl.MapMouseEvent, px: number) => { const p = m.project(a); return Math.hypot(p.x - b.point.x, p.y - b.point.y) < px; };
    const click = (e: maplibregl.MapMouseEvent) => {
      setRing((r) => {
        if (r.length >= 3 && near(r[0], e, 12)) { setClosed(true); return r; } // click en el primer vértice cierra
        if (r.length && near(r[r.length - 1], e, 6)) return r; // segundo click del doble click
        return [...r, [e.lngLat.lng, e.lngLat.lat]];
      });
    };
    const dbl = () => setRing((r) => { if (r.length >= 3) setClosed(true); return r; });
    m.on("click", click);
    m.on("dblclick", dbl);
    return () => { m.off("click", click); m.off("dblclick", dbl); m.getCanvas().style.cursor = ""; };
  }, [ready, mode, closed]);

  useEffect(() => {
    const src = map.current?.getSource("draw") as maplibregl.GeoJSONSource | undefined;
    src?.setData(mode === "dibujo" ? geo(ring, closed) : geo(provisional(center), true));
  }, [ring, closed, mode, center, ready]);

  // cultivo automático al cerrar el lote
  useEffect(() => {
    if (!ringKey) return;
    let alive = true;
    fetch("/api/crop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ring: JSON.parse(ringKey) }) })
      .then((r) => r.json())
      .then((d: { crop?: string; confidence?: number; source?: string }) => {
        if (!alive) return;
        const c = d.crop && d.crop in YIELD ? (d.crop as Crop) : null;
        setAuto({ key: ringKey, crop: c, confidence: d.confidence ?? 0, source: d.source === "inta" ? "inta" : "satellite" });
      })
      .catch(() => alive && setAuto({ key: ringKey, crop: null, confidence: 0, source: "satellite" }));
    return () => { alive = false; };
  }, [ringKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const reset = () => { setRing([]); setClosed(false); setManualCrop(null); };
  const canSave = farm.trim().length >= 2 && producer.trim().length >= 2 && lotRing.length >= 3 && tonnes > 0 && !saving;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const r = await fetch("/api/clients", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          farm: farm.trim(), producer: producer.trim(), phone: phone.trim() || null, crop,
          cropSource: cropInfo?.source ?? "manual", cropConfidence: cropInfo?.confidence ?? null,
          yieldTHa: YIELD[crop], tonnes, ring: lotRing,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "No se pudo guardar");
      if (mode === "productor") {
        const link = `${location.origin}/p/${d.client.token}`;
        const text = `Hola ${producer.trim()}, Transportes Pampa organiza los retiros de la semana. Marcá tu lote y confirmá cuándo está lista la cosecha: ${link}`;
        const digits = phone.replace(/\D/g, "");
        window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      }
      location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
      setSaving(false);
    }
  }

  const field = "h-11 w-full rounded-chip border border-white/14 bg-white/6 px-3.5 text-[14px] text-on-dark outline-none placeholder:text-on-dark/68 focus:border-grass-500/70";
  const lbl = "mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark/80";
  const auto = <span className="inline-flex items-center gap-1 rounded-full bg-grass-500/16 px-2 py-0.5 font-mono text-[10px] normal-case tracking-normal text-grass-500"><Sparkles size={10} aria-hidden />auto</span>;

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink-900/55 p-4 backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="new-client-title"
        className="glass-dark grid h-[min(680px,100%)] w-full max-w-[1040px] grid-cols-1 overflow-hidden rounded-sheet bg-ink-900/70 md:grid-cols-[1fr_400px]">
        {/* mapa */}
        <div className="relative min-h-[280px]">
          <div className="absolute inset-0">
            <div ref={el} className="h-full w-full" />
          </div>
          <div className="glass-clear absolute left-4 top-4 flex items-center gap-2 rounded-full px-3.5 py-2 text-[12px] font-bold">
            {mode === "dibujo"
              ? <><Pencil size={13} className="text-grass-500" aria-hidden />{closed ? "Lote cerrado" : "Click en cada esquina · doble click para cerrar"}</>
              : <><Crosshair size={13} className="text-grass-500" aria-hidden />Mové el mapa hasta el campo</>}
          </div>
          {mode === "dibujo" && (
            <div className="absolute bottom-4 left-4 flex gap-2">
              <span className="glass-clear rounded-full px-3 py-1.5 font-mono text-[12px]">
                <span className="text-grass-500">{fmt(liveHa)} ha</span> · {ring.length} vértices
              </span>
              {!closed && ring.length >= 3 && (
                <button type="button" onClick={() => setClosed(true)} className="inline-flex items-center gap-1.5 rounded-full bg-grass-500 px-3 py-1.5 text-[12px] font-bold text-ink-900">
                  <Check size={13} aria-hidden />Cerrar lote
                </button>
              )}
              {ring.length > 0 && (
                <button type="button" onClick={reset} className="glass-clear inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold">
                  <RotateCcw size={13} aria-hidden />Borrar
                </button>
              )}
            </div>
          )}
        </div>

        {/* formulario */}
        <form className="flex flex-col gap-3.5 overflow-y-auto border-l border-white/10 bg-ink-900/60 px-6 pb-6 pt-6" onSubmit={(e) => { e.preventDefault(); if (canSave) save(); }}>
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Nuevo cliente</p>
              <h2 id="new-client-title" className="mt-1 text-[22px] font-bold leading-tight tracking-display">Sumá un lote para retirar</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/18">
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>

          <div className="flex gap-1 self-start rounded-full bg-white/6 p-1" role="tablist">
            {([["dibujo", "Lo dibujo yo", Pencil], ["productor", "Que lo marque el productor", Link2]] as const).map(([m, l, Icon]) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold transition ${mode === m ? "bg-grass-500 text-ink-900" : "text-on-dark/80 hover:text-on-dark"}`}>
                <Icon size={13} aria-hidden />{l}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="nc-farm" className={lbl}>Cliente</label>
            <input id="nc-farm" className={field} value={farm} onChange={(e) => setFarm(e.target.value)} placeholder="Est. La Esperanza" required />
          </div>
          <div>
            <label htmlFor="nc-producer" className={lbl}>Productor</label>
            <input id="nc-producer" className={field} value={producer} onChange={(e) => setProducer(e.target.value)} placeholder="Familia Ruiz" required />
          </div>

          <div>
            <label htmlFor="nc-crop" className={lbl}>Cultivo {cropInfo ? "detectado" : ""} {cropInfo && auto}</label>
            <select id="nc-crop" className={field} value={crop} onChange={(e) => setManualCrop(e.target.value as Crop)}>
              {(Object.keys(CROP) as Crop[]).map((c) => (
                <option key={c} value={c} className="bg-ink-900">{CROP[c]}{cropInfo && c === crop ? ` · ${Math.round(cropInfo.confidence * 100)}% de confianza` : ""}</option>
              ))}
            </select>
            <p className="mt-1.5 text-[12px] text-on-dark/68">
              {detecting ? "Mirando el lote por satélite…" : cropInfo ? (cropInfo.source === "inta" ? "Mapa INTA" : "Satélite (Sentinel-2)") : mode === "dibujo" && !closed ? "Cerrá el lote y lo detectamos solo." : "Elegido a mano."}
            </p>
          </div>

          <div>
            <label htmlFor="nc-tonnes" className={lbl}>Toneladas estimadas {tonnesEdit == null && hectares > 0 && auto}</label>
            <input id="nc-tonnes" className={field} inputMode="numeric" value={tonnesEdit ?? (autoTonnes ? String(autoTonnes) : "")}
              onChange={(e) => setTonnesEdit(e.target.value.replace(/[^\d]/g, ""))} placeholder="Dibujá el lote" />
            <p className="mt-1.5 text-[12px] text-on-dark/68">
              {hectares > 0 ? `${fmt(hectares)} ha × ${fmt(YIELD[crop], 1)} t/ha${mode === "productor" ? " · provisorio hasta que lo marque" : ""}` : "Superficie × rinde del cultivo"}
            </p>
          </div>

          <div>
            <label htmlFor="nc-phone" className={lbl}>WhatsApp del productor</label>
            <input id="nc-phone" className={field} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+54 9 341 555 0142" />
            <p className="mt-1.5 text-[12px] text-on-dark/68">{mode === "productor" ? "Al guardar te abrimos WhatsApp con el link para que marque el lote." : "Le avisamos día y hora del retiro."}</p>
          </div>

          {error && <p role="alert" className="rounded-chip border border-cut/50 bg-cut/14 px-3 py-2 text-[13px]">{error}</p>}

          <div className="flex-1" />
          <button type="submit" disabled={!canSave}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-grass-500 text-[15px] font-bold text-ink-900 transition hover:brightness-110 disabled:opacity-45">
            <Check size={18} aria-hidden />{saving ? "Guardando…" : mode === "productor" ? "Guardar y mandar link" : "Guardar y calcular riesgo"}
          </button>
        </form>
      </div>
    </div>
  );
}
