"use client";
import { useEffect, useRef } from "react";
import type { ImpactDay, Ring } from "@/lib/types";

/**
 * Vista 3D tipo Google Earth del lote + timelapse.
 * - Con NEXT_PUBLIC_CESIUM_ION_TOKEN: Google Photorealistic 3D Tiles vía Cesium ion (asset 2275207).
 * - Sin token: globo Cesium con imagen satelital Esri (funciona sin ninguna key).
 * El día actual del timelapse llega por `day`; color del cultivo, agua y lluvia se interpolan.
 */
type Props = { ring: Ring; impact: ImpactDay[]; day: number; rain: number[]; cropColor: string };

const RAIN_SHADER = `
uniform sampler2D colorTexture;
uniform float intensity;
uniform float time;
in vec2 v_textureCoordinates;
float hash(float x){ return fract(sin(x*133.3)*13.13); }
void main(void){
  vec4 scene = texture(colorTexture, v_textureCoordinates);
  if (intensity <= 0.001) { out_FragColor = scene; return; }
  vec2 res = czm_viewport.zw;
  vec2 uv = (gl_FragCoord.xy*2.0 - res.xy) / min(res.x, res.y);
  float a = -0.35; float si = sin(a), co = cos(a);
  uv *= mat2(co, -si, si, co);
  uv *= length(uv + vec2(0.0, 4.9)) * 0.3 + 1.0;
  float v = 1.0 - sin(hash(floor(uv.x * 100.0)) * 2.0);
  float b = clamp(abs(sin(20.0 * time * v + uv.y * (5.0 / (2.0 + v)))) - 0.95, 0.0, 1.0) * 20.0;
  vec3 drop = vec3(0.65, 0.72, 0.8) * v * b;
  vec3 storm = mix(scene.rgb, scene.rgb * vec3(0.55, 0.6, 0.68), intensity * 0.8);
  out_FragColor = vec4(storm + drop * 0.5 * intensity, 1.0);
}`;

export default function Globe3D({ ring, impact, day, rain, cropColor }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const state = useRef({ day, impact, rain, cropColor });
  useEffect(() => {
    state.current = { day, impact, rain, cropColor };
  }, [day, impact, rain, cropColor]);

  useEffect(() => {
    if (!el.current || ring.length < 3) return;
    let destroyed = false;
    let viewer: import("cesium").Viewer | undefined;

    (async () => {
      (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = "/cesium";
      const C = await import("cesium");
      if (destroyed || !el.current) return;
      const token = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN;
      if (token) C.Ion.defaultAccessToken = token;

      viewer = new C.Viewer(el.current, {
        baseLayer: token
          ? undefined
          : new C.ImageryLayer(
              new C.UrlTemplateImageryProvider({
                url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                maximumLevel: 19,
                credit: "Esri World Imagery",
              }),
            ),
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false,
      });
      const scene = viewer.scene;
      if (scene.skyAtmosphere) scene.skyAtmosphere.show = true;
      scene.fog.enabled = true;

      let classification = C.ClassificationType.TERRAIN;
      if (token) {
        try {
          const tiles = await C.createGooglePhotorealistic3DTileset();
          scene.primitives.add(tiles);
          scene.globe.show = false;
          classification = C.ClassificationType.CESIUM_3D_TILE;
        } catch (e) {
          console.warn("Google 3D tiles no disponibles, uso globo", e);
        }
      }

      const positions = C.Cartesian3.fromDegreesArray(ring.flat());
      const healthy = () => C.Color.fromCssColorString(state.current.cropColor);
      const dead = C.Color.fromCssColorString("#6b4f2a");
      const cur = () => state.current.impact[Math.min(state.current.day, state.current.impact.length - 1)];

      // Cultivo: color de sano → marrón según salud del día
      viewer.entities.add({
        polygon: {
          hierarchy: new C.PolygonHierarchy(positions),
          classificationType: classification,
          material: new C.ColorMaterialProperty(
            new C.CallbackProperty(() => {
              const d = cur();
              const h = d ? d.health : 1;
              return C.Color.lerp(dead, healthy(), h, new C.Color()).withAlpha(0.55);
            }, false),
          ),
        },
      });
      // Agua: azul con opacidad según lámina de agua
      viewer.entities.add({
        polygon: {
          hierarchy: new C.PolygonHierarchy(positions),
          classificationType: classification,
          material: new C.ColorMaterialProperty(
            new C.CallbackProperty(() => {
              const w = cur()?.waterCm ?? 0;
              return C.Color.fromCssColorString("#2f6fb3").withAlpha(Math.min(0.75, w / 12));
            }, false),
          ),
        },
      });
      // Borde del lote
      viewer.entities.add({
        polyline: {
          positions: [...positions, positions[0]],
          width: 3,
          clampToGround: true,
          classificationType: classification,
          material: C.Color.fromCssColorString("#d9f99d"),
        },
      });

      // Lluvia: post-proceso full screen
      const t0 = performance.now();
      scene.postProcessStages.add(
        new C.PostProcessStage({
          fragmentShader: RAIN_SHADER,
          uniforms: {
            time: () => (performance.now() - t0) / 1000,
            intensity: () => Math.min(1, (state.current.rain[state.current.day] ?? 0) / 40),
          },
        }),
      );

      // Cámara oblicua sobre el lote
      const sphere = C.BoundingSphere.fromPoints(positions);
      viewer.camera.flyToBoundingSphere(sphere, {
        offset: new C.HeadingPitchRange(C.Math.toRadians(20), C.Math.toRadians(-32), sphere.radius * 4.2),
        duration: 2.5,
      });
      // Rotación lenta para el efecto "wow"
      viewer.clock.onTick.addEventListener(() => {
        if (!viewer || viewer.camera.positionCartographic.height > 20000) return;
        viewer.camera.rotate(sphere.center, 0.0004);
      });
    })();

    return () => {
      destroyed = true;
      viewer?.destroy();
    };
  }, [ring]);

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/cesium/Widgets/widgets.css" />
      <div ref={el} className="h-full w-full" />
    </>
  );
}
