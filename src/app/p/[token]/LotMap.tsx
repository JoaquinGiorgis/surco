"use client";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Ring } from "@/lib/types";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

type Padding = { top: number; bottom: number; left: number; right: number };

const polyFC = (ring: Ring): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: ring.length >= 3 ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } }] : [],
});
const draftFC = (pts: Ring): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: [
    ...(pts.length >= 2 ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: pts } }] : []),
    ...pts.map((p) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: p } })),
  ],
});

/**
 * Foto satelital a pantalla completa con el lote. Un solo mapa para los 3 pasos:
 * en invitación/confirmación es fondo quieto; en "lote" se puede mover y, en modo edición,
 * cada toque agrega un vértice (`draft`).
 */
export default function LotMap({
  ring,
  draft,
  interactive,
  editing,
  padding,
  onTap,
}: {
  ring: Ring;
  draft: Ring;
  interactive: boolean;
  editing: boolean;
  padding: Padding;
  onTap: (p: [number, number]) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const tapRef = useRef(onTap);
  const editingRef = useRef(editing);
  useEffect(() => {
    tapRef.current = onTap;
    editingRef.current = editing;
  });

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: {
        version: 8,
        sources: { sat: { type: "raster", tiles: [ESRI], tileSize: 256, maxzoom: 18, attribution: "Esri World Imagery" } },
        layers: [{ id: "sat", type: "raster", source: "sat" }],
      },
      center: ring[0] ?? [-60.912, -33.068],
      zoom: 14,
      attributionControl: { compact: true },
      interactive: true,
      fadeDuration: 0,
    });
    m.on("load", () => {
      m.addSource("lot", { type: "geojson", data: polyFC(ring) });
      m.addSource("draft", { type: "geojson", data: draftFC([]) });
      m.addLayer({ id: "lot-fill", type: "fill", source: "lot", paint: { "fill-color": "#3ccb4e", "fill-opacity": 0.22 } });
      m.addLayer({ id: "lot-line", type: "line", source: "lot", paint: { "line-color": "#3ccb4e", "line-width": 3 } });
      m.addLayer({ id: "draft-line", type: "line", source: "draft", filter: ["==", "$type", "LineString"], paint: { "line-color": "#f4f7f2", "line-width": 2.5, "line-dasharray": [2, 1.5] } });
      m.addLayer({
        id: "draft-pts",
        type: "circle",
        source: "draft",
        filter: ["==", "$type", "Point"],
        paint: { "circle-radius": 7, "circle-color": "#3ccb4e", "circle-stroke-color": "#0a0d0a", "circle-stroke-width": 2.5 },
      });
      setReady(true);
    });
    m.on("click", (e) => {
      if (editingRef.current) tapRef.current([e.lngLat.lng, e.lngLat.lat]);
    });
    map.current = m;
    // el contenedor puede cambiar de tamaño después del primer layout (celular, rotación): el canvas lo sigue
    const ro = new ResizeObserver(() => m.resize());
    if (el.current) ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Geometría y encuadre
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    // editando, el lote anterior queda tenue como referencia
    (m.getSource("lot") as maplibregl.GeoJSONSource | undefined)?.setData(polyFC(ring));
    m.setPaintProperty("lot-fill", "fill-opacity", editing ? 0.06 : 0.22);
    m.setPaintProperty("lot-line", "line-opacity", editing ? 0.4 : 1);
    (m.getSource("draft") as maplibregl.GeoJSONSource | undefined)?.setData(draftFC(editing ? draft : []));
  }, [ready, ring, draft, editing]);

  const padKey = `${padding.top}-${padding.bottom}-${padding.left}-${padding.right}`;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || ring.length < 3 || editing) return;
    const b = ring.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(ring[0], ring[0]));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    m.fitBounds(b, { padding, maxZoom: 16.5, duration: reduce ? 0 : 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ring, padKey, editing]);

  // Mover el mapa sólo en el paso "lote"
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const handlers = [m.dragPan, m.scrollZoom, m.touchZoomRotate, m.doubleClickZoom, m.keyboard, m.boxZoom];
    for (const h of handlers) {
      if (interactive) h.enable();
      else h.disable();
    }
    if (editing) m.doubleClickZoom.disable();
    m.getCanvas().style.cursor = editing ? "crosshair" : "";
  }, [interactive, editing]);

  // .maplibregl-map pone position:relative (CSS sin capa, le gana a Tailwind): el absoluto va en un wrapper
  return (
    <div className="absolute inset-0" aria-label="Mapa satelital de tu lote" role="region">
      <div ref={el} className="h-full w-full" />
    </div>
  );
}
