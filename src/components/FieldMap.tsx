"use client";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Ring } from "@/lib/types";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

/** Mapa satelital donde el productor marca su lote haciendo click en los vértices. */
export default function FieldMap({ ring, onRing }: { ring: Ring; onRing: (r: Ring) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [drawing, setDrawing] = useState(false);
  const draft = useRef<Ring>([]);

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: {
        version: 8,
        sources: { sat: { type: "raster", tiles: [ESRI], tileSize: 256, attribution: "Esri World Imagery" } },
        layers: [{ id: "sat", type: "raster", source: "sat" }],
      },
      center: [-60.912, -33.068],
      zoom: 13.5,
    });
    m.on("load", () => {
      m.addSource("field", { type: "geojson", data: fc([]) });
      m.addLayer({ id: "field-fill", type: "fill", source: "field", paint: { "fill-color": "#a3e635", "fill-opacity": 0.25 } });
      m.addLayer({ id: "field-line", type: "line", source: "field", paint: { "line-color": "#d9f99d", "line-width": 2.5 } });
      (m.getSource("field") as maplibregl.GeoJSONSource).setData(fc(ring));
    });
    map.current = m;
    return () => m.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const src = map.current?.getSource("field") as maplibregl.GeoJSONSource | undefined;
    src?.setData(fc(ring));
  }, [ring]);

  useEffect(() => {
    const m = map.current;
    if (!m || !drawing) return;
    m.getCanvas().style.cursor = "crosshair";
    m.doubleClickZoom.disable();
    const click = (e: maplibregl.MapMouseEvent) => {
      draft.current = [...draft.current, [e.lngLat.lng, e.lngLat.lat]];
      (m.getSource("field") as maplibregl.GeoJSONSource).setData(fc(draft.current));
    };
    const dbl = () => finish();
    m.on("click", click);
    m.on("dblclick", dbl);
    return () => {
      m.off("click", click);
      m.off("dblclick", dbl);
      m.getCanvas().style.cursor = "";
      m.doubleClickZoom.enable();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing]);

  function finish() {
    setDrawing(false);
    if (draft.current.length >= 3) onRing(draft.current);
    draft.current = [];
  }

  return (
    <div className="relative h-full w-full">
      <div ref={el} className="h-full w-full" />
      <div className="absolute left-3 top-3 flex gap-2">
        {!drawing ? (
          <button className="btn" onClick={() => { draft.current = []; setDrawing(true); }}>✏️ Dibujar mi lote</button>
        ) : (
          <button className="btn btn-primary" onClick={finish}>✓ Cerrar lote ({draft.current.length} vértices)</button>
        )}
      </div>
      {drawing && <p className="absolute bottom-3 left-3 rounded bg-black/70 px-3 py-1 text-xs">Click en cada esquina del lote · doble click para cerrar</p>}
    </div>
  );
}

function fc(ring: Ring): import("geojson").FeatureCollection {
  if (ring.length < 2) return { type: "FeatureCollection", features: [] };
  const closed = [...ring, ring[0]];
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [closed] } }],
  };
}
