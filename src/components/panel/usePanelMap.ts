"use client";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { Scenario } from "@/lib/logistics";
import { STATUS_HEX, toMapData, type LotRow, type RoadsFC } from "./roads";

// cache por escenario: volver al Panel no vuelve a bajar los ~1 MB de caminos
const cache = new Map<Scenario, Promise<RoadsFC>>();
function loadRoads(scenario: Scenario) {
  if (!cache.has(scenario)) {
    const p = fetch(`/api/roads?scenario=${scenario}`).then((r) => {
      if (!r.ok) throw new Error(`/api/roads ${r.status}`);
      return r.json() as Promise<RoadsFC>;
    });
    p.catch(() => cache.delete(scenario));
    cache.set(scenario, p);
  }
  return cache.get(scenario)!;
}

export function useRoads(scenario: Scenario) {
  const [state, setState] = useState<{ scenario: Scenario; roads: RoadsFC | null; error: boolean }>({ scenario, roads: null, error: false });
  useEffect(() => {
    let live = true;
    loadRoads(scenario)
      .then((roads) => live && setState({ scenario, roads, error: false }))
      .catch(() => live && setState({ scenario, roads: null, error: true }));
    return () => {
      live = false;
    };
  }, [scenario]);
  // mientras carga el otro escenario no mostramos datos viejos
  return state.scenario === scenario ? state : { scenario, roads: null, error: false };
}

const SRC = "panel-roads";
const LOTS = "panel-lots";
const LAYERS = ["panel-lots-fill", "panel-lots-line", "panel-asfalto", "panel-roads-glow", "panel-roads", "panel-roads-hit"];

const colorExpr = (key: string): maplibregl.ExpressionSpecification => [
  "match",
  ["get", key],
  "riesgo", STATUS_HEX.riesgo,
  "cortado", STATUS_HEX.cortado,
  "anegado", STATUS_HEX.anegado,
  STATUS_HEX.ok,
];

/**
 * Capas del Panel sobre el mapa del shell: lotes, caminos coloreados por el día elegido (con glow) y pins por prioridad.
 * Se limpian al salir de la pantalla.
 */
export function usePanelMap({
  map,
  roads,
  dayIdx,
  rows,
  priority,
  onRoad,
  onLot,
}: {
  map: maplibregl.Map | null;
  roads: RoadsFC | null;
  dayIdx: number | null; // null = peor de los 16 días
  rows: LotRow[];
  priority: LotRow[];
  onRoad: (id: number, lngLat: [number, number]) => void;
  onLot: (lotId: string) => void;
}) {
  const handlers = useRef({ onRoad, onLot });
  useEffect(() => {
    handlers.current = { onRoad, onLot };
  });
  const fitted = useRef(false);

  // fuentes y capas
  useEffect(() => {
    if (!map || !roads) return;
    map.addSource(SRC, { type: "geojson", data: toMapData(roads) });
    map.addSource(LOTS, {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: rows.map((r) => ({ type: "Feature", properties: { id: r.lot.id }, geometry: { type: "Polygon", coordinates: [[...r.lot.ring, r.lot.ring[0]]] } })),
      },
    });
    const dirt: maplibregl.FilterSpecification = ["!=", ["get", "surface"], "asfalto"];
    map.addLayer({ id: "panel-lots-fill", type: "fill", source: LOTS, paint: { "fill-color": "#3CCB4E", "fill-opacity": 0.14 } });
    map.addLayer({ id: "panel-lots-line", type: "line", source: LOTS, paint: { "line-color": "#3CCB4E", "line-width": 1.5, "line-opacity": 0.8 } });
    map.addLayer({ id: "panel-asfalto", type: "line", source: SRC, filter: ["==", ["get", "surface"], "asfalto"], paint: { "line-color": "#F4F7F2", "line-width": 1.6, "line-opacity": 0.55, "line-dasharray": [3, 2] } });
    map.addLayer({ id: "panel-roads-glow", type: "line", source: SRC, filter: dirt, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-width": 7, "line-blur": 5, "line-opacity": 0.55 } });
    map.addLayer({ id: "panel-roads", type: "line", source: SRC, filter: dirt, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-width": 2.2 } });
    map.addLayer({ id: "panel-roads-hit", type: "line", source: SRC, filter: dirt, paint: { "line-width": 14, "line-opacity": 0 } });

    const click = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (f) handlers.current.onRoad(Number(f.id ?? f.properties?.id), [e.lngLat.lng, e.lngLat.lat]);
    };
    const enter = () => (map.getCanvas().style.cursor = "pointer");
    const leave = () => (map.getCanvas().style.cursor = "");
    map.on("click", "panel-roads-hit", click);
    map.on("mouseenter", "panel-roads-hit", enter);
    map.on("mouseleave", "panel-roads-hit", leave);

    if (!fitted.current && rows.length) {
      fitted.current = true;
      const b = new maplibregl.LngLatBounds();
      rows.forEach((r) => r.lot.ring.forEach((p) => b.extend(p)));
      const w = window.innerWidth;
      const padding = w >= 1280 ? { top: 110, bottom: 210, left: 320, right: 440 } : w >= 1024 ? { top: 110, bottom: 340, left: 300, right: 60 } : { top: 130, bottom: 380, left: 30, right: 30 };
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.fitBounds(b, { padding, maxZoom: 12.5, duration: reduce ? 0 : 900 });
    }

    return () => {
      map.off("click", "panel-roads-hit", click);
      map.off("mouseenter", "panel-roads-hit", enter);
      map.off("mouseleave", "panel-roads-hit", leave);
      LAYERS.forEach((l) => map.getLayer(l) && map.removeLayer(l));
      [SRC, LOTS].forEach((s) => map.getSource(s) && map.removeSource(s));
      map.getCanvas().style.cursor = "";
    };
  }, [map, roads, rows]);

  // color por día
  useEffect(() => {
    if (!map || !roads || !map.getLayer("panel-roads")) return;
    const key = dayIdx === null ? "sw" : `s${dayIdx}`;
    map.setPaintProperty("panel-roads", "line-color", colorExpr(key));
    map.setPaintProperty("panel-roads-glow", "line-color", colorExpr(key));
  }, [map, roads, rows, dayIdx]);

  // pins numerados por prioridad (botones: se pueden enfocar con teclado)
  useEffect(() => {
    if (!map) return;
    const markers = priority.map((r, i) => {
      // MapLibre ubica el marker con `transform` sobre este elemento: el efecto hover (scale) va en un hijo,
      // si no la propiedad `scale` multiplica también la traslación y el pin salta lejos del mouse.
      const el = document.createElement("button");
      el.type = "button";
      el.className = "group rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark";
      const dot = document.createElement("span");
      dot.className =
        "grid h-8 w-8 place-items-center rounded-full bg-grass-500 font-mono text-[14px] font-bold text-ink-900 ring-4 ring-ink-900/45 shadow-[0_0_16px_rgba(60,203,78,.55)] transition-transform group-hover:scale-110 motion-reduce:transition-none";
      dot.textContent = String(i + 1);
      el.appendChild(dot);
      el.setAttribute("aria-label", `Prioridad ${i + 1}: ${r.client.farm}, ${r.lot.name}`);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.current.onLot(r.lot.id);
      });
      return new maplibregl.Marker({ element: el }).setLngLat(r.centroid).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, priority]);
}
