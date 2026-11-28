"use client";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { useShell } from "./ShellContext";

maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
// zona de los clientes de Transportes Pampa (Casilda · Bigand · Arequito)
const BOUNDS: maplibregl.LngLatBoundsLike = [
  [-61.32, -33.24],
  [-60.92, -32.9],
];

/**
 * Mapa satelital full-bleed detrás del HUD. Vive en el layout, así no se recrea al cambiar de pantalla.
 * Las pantallas agregan sus capas con `useShell().map`.
 */
export function MapBackground({ showAttribution = true }: { showAttribution?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const { setMap } = useShell();

  useEffect(() => {
    if (!el.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // dejar libre el área que tapan el sidebar y el panel (en mobile sólo el top bar y la hoja de abajo)
    const w = window.innerWidth;
    const padding = w >= 1280 ? { top: 80, bottom: 40, left: 280, right: 420 } : w >= 1024 ? { top: 80, bottom: 260, left: 280, right: 40 } : { top: 120, bottom: 320, left: 20, right: 20 };
    const m = new maplibregl.Map({
      container: el.current,
      style: {
        version: 8,
        sources: { sat: { type: "raster", tiles: [ESRI], tileSize: 256, maxzoom: 18, attribution: "Esri World Imagery" } },
        layers: [{ id: "sat", type: "raster", source: "sat", paint: { "raster-saturation": -0.15, "raster-brightness-max": 0.9 } }],
      },
      bounds: BOUNDS,
      fitBoundsOptions: { padding },
      attributionControl: false,
      fadeDuration: reduce ? 0 : 300,
    });
    // atribución arriba a la izquierda, debajo del top bar (abajo la tapan el sidebar, la tira y el panel)
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "top-left");
    m.on("load", () => setMap(m));
    return () => {
      setMap(null);
      m.remove();
    };
  }, [setMap]);

  return (
    <>
      {/* MapLibre le pone position:relative al contenedor: el absolute va en un wrapper */}
      <div className={`absolute inset-0 ${showAttribution ? "" : "[&_.maplibregl-ctrl-top-left]:hidden!"} [&_.maplibregl-ctrl-top-left]:left-4! [&_.maplibregl-ctrl-top-left]:top-[120px]! sm:[&_.maplibregl-ctrl-top-left]:top-[72px]! lg:[&_.maplibregl-ctrl-top-left]:left-[272px]!`}>
        <div ref={el} className="h-full w-full" aria-label="Mapa satelital de la zona" role="region" />
      </div>
      {/* sombreado para que se lea el HUD (Figma: vidrio sobre satélite) */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(10,13,10,.72)_0,rgba(10,13,10,.25)_320px,rgba(10,13,10,0)_45%,rgba(10,13,10,.25)_calc(100%-420px),rgba(10,13,10,.72)_100%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-ink-900/60 to-transparent" aria-hidden />
    </>
  );
}
