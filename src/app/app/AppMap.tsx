"use client";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Reports } from "./Reports";
import { RoadCallout } from "./RoadCallout";
import { useSurco } from "./SurcoProvider";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const STATUS_COLOR = ["match", ["get", "s"], "ok", "#3CCB4E", "riesgo", "#E89B00", "cortado", "#E0433F", "anegado", "#4F8FC0", "#3CCB4E"];

/**
 * Mapa satelital de fondo de toda la app. Caminos OSM coloreados por estado del día elegido,
 * lotes de los clientes con su prioridad, y lugares (base, acopios, puertos).
 * Escucha `focus` del contexto para volar a un lote.
 */
export default function AppMap() {
  const { roads, day, fleet, pickups, selectedLot, setSelectedLot, accessCutDay } = useSurco();
  // en /app/rutas el mapa de rutas tapa a este: los reportes (y el botón) los maneja ese mapa
  const onRoutes = usePathname().startsWith("/app/rutas");
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapObj, setMapObj] = useState<maplibregl.Map | null>(null);
  const [picked, setPicked] = useState<{ id: number; lngLat: [number, number] } | null>(null);
  const pickedRoad = picked ? roads.find((r) => r.properties.id === picked.id) : undefined;
  const accessOf = picked ? fleet?.clients.find((c) => c.lots.some((l) => l.accessRoadIds.includes(picked.id)))?.farm ?? null : null;

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: { version: 8, sources: { sat: { type: "raster", tiles: [ESRI], tileSize: 256, attribution: "Esri World Imagery · OpenStreetMap" } }, layers: [{ id: "sat", type: "raster", source: "sat", paint: { "raster-brightness-max": 0.78, "raster-saturation": -0.15 } }] },
      center: [-61.05, -33.08],
      zoom: 10.6,
      attributionControl: { compact: true },
    });
    m.on("load", () => {
      m.addSource("roads", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "roads-glow", type: "line", source: "roads", filter: ["!=", ["get", "surface"], "asfalto"], paint: { "line-color": STATUS_COLOR as never, "line-width": 9, "line-opacity": 0.28, "line-blur": 4 } });
      m.addLayer({ id: "roads-asfalto", type: "line", source: "roads", filter: ["==", ["get", "surface"], "asfalto"], paint: { "line-color": "#ffffff", "line-width": 1.6, "line-opacity": 0.55, "line-dasharray": [3, 2] } });
      m.addLayer({ id: "roads", type: "line", source: "roads", filter: ["!=", ["get", "surface"], "asfalto"], paint: { "line-color": STATUS_COLOR as never, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.4, 13, 4], "line-opacity": 0.95 } });
      m.addSource("lots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "lots-fill", type: "fill", source: "lots", paint: { "fill-color": ["case", ["boolean", ["get", "sel"], false], "#3CCB4E", "#D9B44A"], "fill-opacity": 0.28 } });
      m.addLayer({ id: "lots-line", type: "line", source: "lots", paint: { "line-color": ["case", ["boolean", ["get", "sel"], false], "#C8F7C5", "#F4E3A8"], "line-width": 2 } });
      m.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "pins", type: "circle", source: "pins", paint: { "circle-radius": 13, "circle-color": ["match", ["get", "kind"], "riesgo", "#E89B00", "cortado", "#E0433F", "#3CCB4E"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 } });
      m.addLayer({ id: "pins-n", type: "symbol", source: "pins", layout: { "text-field": ["get", "n"], "text-size": 12, "text-font": ["Open Sans Bold"], "text-allow-overlap": true }, paint: { "text-color": "#0A0D0A" } });
      m.addSource("places", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "places", type: "circle", source: "places", paint: { "circle-radius": ["match", ["get", "kind"], "base", 7, "puerto", 6, 4], "circle-color": ["match", ["get", "kind"], "base", "#3CCB4E", "puerto", "#6FB7FF", "acopio", "#D9B44A", "#ffffff"], "circle-stroke-color": "#0A0D0A", "circle-stroke-width": 1.5 } });
      // capa invisible y ancha para tocar caminos de tierra fácil → callout (rescatado del PR #27 de Valentino)
      m.addLayer({ id: "roads-hit", type: "line", source: "roads", filter: ["!=", ["get", "surface"], "asfalto"], paint: { "line-width": 14, "line-opacity": 0 } }, "lots-fill");
      m.on("click", "roads-hit", (e) => { if (m.getCanvas().dataset.picking || (m.getLayer("reports") && m.queryRenderedFeatures(e.point, { layers: ["reports"] }).length)) return; const id = Number(e.features?.[0]?.properties?.id); if (id) setPicked({ id, lngLat: [e.lngLat.lng, e.lngLat.lat] }); });
      m.on("mouseenter", "roads-hit", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "roads-hit", () => (m.getCanvas().style.cursor = ""));
      m.on("click", "lots-fill", (e) => { const id = e.features?.[0]?.properties?.id; if (id) setSelectedLot(String(id)); });
      m.on("click", "pins", (e) => { const id = e.features?.[0]?.properties?.id; if (id) setSelectedLot(String(id)); });
      for (const l of ["lots-fill", "pins"]) { m.on("mouseenter", l, () => (m.getCanvas().style.cursor = "pointer")); m.on("mouseleave", l, () => (m.getCanvas().style.cursor = "")); }
      setMapReady(true);
      setMapObj(m);
    });
    map.current = m;
    return () => { setMapReady(false); m.remove(); };
  }, [setSelectedLot]);

  // caminos: aplanamos el estado del día elegido a una propiedad simple `s`
  useEffect(() => {
    const m = map.current;
    if (!mapReady) return;
    {
      const src = m?.getSource("roads") as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features: roads.map((r) => ({ type: "Feature", geometry: r.geometry, properties: { id: r.properties.id, surface: r.properties.surface, s: r.properties.days[day]?.status ?? "ok" } })) });
    }
  }, [roads, day, mapReady]);

  // lotes, pines por prioridad y lugares
  useEffect(() => {
    const m = map.current;
    if (!fleet || !mapReady) return;
    const prio = new Map<string, number>();
    pickups.filter((p) => p.status === "programado").forEach((p) => { if (!prio.has(p.lotId)) prio.set(p.lotId, prio.size + 1); });
    const lots = fleet.clients.flatMap((c) => c.lots.map((l) => ({ ...l, farm: c.farm })));
    {
      (m?.getSource("lots") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: lots.map((l) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [[...l.ring, l.ring[0]]] }, properties: { id: l.id, sel: l.id === selectedLot } })) });
      (m?.getSource("pins") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: lots.map((l) => {
        const cx = l.ring.reduce((a, p) => a + p[0], 0) / l.ring.length, cy = l.ring.reduce((a, p) => a + p[1], 0) / l.ring.length;
        const cut = accessCutDay(l.id);
        return { type: "Feature", geometry: { type: "Point", coordinates: [cx, cy] }, properties: { id: l.id, n: String(prio.get(l.id) ?? "·"), kind: cut < 0 ? "ok" : cut <= 6 ? "cortado" : "riesgo" } };
      }) });
      (m?.getSource("places") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: fleet.places.filter((p) => p.kind !== "pueblo").map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p.lngLat }, properties: { kind: p.kind, name: p.name } })) });
    }
  }, [fleet, pickups, selectedLot, accessCutDay, mapReady]);

  // volar al lote elegido
  useEffect(() => {
    const lot = fleet?.clients.flatMap((c) => c.lots).find((l) => l.id === selectedLot);
    if (!lot || !map.current) return;
    const xs = lot.ring.map((p) => p[0]), ys = lot.ring.map((p) => p[1]);
    map.current.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 160, bottom: 220, left: 320, right: 460 }, maxZoom: 13.5, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1200 });
  }, [selectedLot, fleet]);

  return (
    <>
      {/* MapLibre le pone `.maplibregl-map { position: relative }` al contenedor: el absoluto va en un wrapper */}
      <div className="absolute inset-0"><div ref={el} className="h-full w-full" /></div>
      {mapObj && !onRoutes && <Reports map={mapObj} />}
      {picked && pickedRoad && mapObj && (
        <RoadCallout map={mapObj} road={pickedRoad} lngLat={picked.lngLat} day={day} accessOf={accessOf} onClose={() => setPicked(null)} />
      )}
    </>
  );
}
