"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RoadStatus } from "@/lib/logistics";

/**
 * Simulación 3D tipo Google Earth (Figma "05 · Simulación 3D · Timelapse").
 * Datos reales de /api/sim/[token]: acceso OSM del lote, estado y lámina de agua por día, lluvia por día.
 * Con NEXT_PUBLIC_CESIUM_ION_TOKEN usa Google Photorealistic 3D Tiles; sin token, globo con imagen Esri.
 */

type Leg = { id: number; name: string; surface: string; km: number; line: [number, number][]; water: [number, number][]; days: { status: RoadStatus; waterCm: number; rainMm: number }[] };
type SimData = {
  scenario: { label: string; source: string };
  enso: { oni: number; season: string };
  lot: { name: string; hectares: number; tonnes: number; crop: string; ring: [number, number][]; center: [number, number] };
  producer: { name: string; farm: string };
  days: { date: string; status: RoadStatus; rainMm: number }[];
  legs: Leg[];
  context: { id: number; line: [number, number][]; days: RoadStatus[] }[];
  truck: [number, number];
  pickups: { date: string; from: string; to: string; tonnes: number; truckIds: string[]; status: string; destinationName: string }[];
};
type Caption = { dia: number; texto: string };

const COLOR: Record<RoadStatus, string> = { ok: "#1F9D47", riesgo: "#E89B00", cortado: "#E0433F", anegado: "#2F7DF6" };
const LABEL: Record<RoadStatus, string> = { ok: "Transitable", riesgo: "Riesgo", cortado: "Cortado", anegado: "Anegado" };
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const fmtDay = (iso: string) => { const d = new Date(iso + "T12:00:00-03:00"); return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}`; };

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
  float a = -0.3; float si = sin(a), co = cos(a);
  uv *= mat2(co, -si, si, co);
  uv *= length(uv + vec2(0.0, 4.9)) * 0.3 + 1.0;
  float v = 1.0 - sin(hash(floor(uv.x * 100.0)) * 2.0);
  float b = clamp(abs(sin(20.0 * time * v + uv.y * (5.0 / (2.0 + v)))) - 0.95, 0.0, 1.0) * 20.0;
  vec3 drop = vec3(0.7, 0.76, 0.82) * v * b;
  vec3 storm = mix(scene.rgb, scene.rgb * vec3(0.5, 0.56, 0.62), intensity * 0.85);
  out_FragColor = vec4(storm + drop * 0.45 * intensity, 1.0);
}`;

const TRUCK_SVG = (color: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="${color}" stroke="white" stroke-width="4"/><g transform="translate(16 16) scale(1.33)" fill="none" stroke="#0A0D0A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></g></svg>`);

export default function Sim3D({ token = "demo" }: { token?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const [scenario, setScenario] = useState<"nino" | "base">("nino");
  const [data, setData] = useState<SimData | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [day, setDay] = useState(0);
  const [playing, setPlaying] = useState(false);
  const live = useRef({ day: 0, data: null as SimData | null });

  useEffect(() => {
    fetch(`/api/sim/${token}?scenario=${scenario}`).then((r) => r.json()).then(setData);
  }, [token, scenario]);
  useEffect(() => {
    fetch("/api/plan").then((r) => (r.ok ? r.json() : null)).then((p) => p?.captions && setCaptions(p.captions));
  }, []);
  useEffect(() => {
    live.current = { day, data };
  }, [day, data]);
  useEffect(() => {
    if (!playing || !data) return;
    const t = setInterval(() => setDay((d) => (d + 1 >= data.days.length ? (setPlaying(false), d) : d + 1)), 1100);
    return () => clearInterval(t);
  }, [playing, data]);

  // Cesium: se crea una vez por set de datos (cambio de escenario recrea)
  useEffect(() => {
    if (!el.current || !data) return;
    let destroyed = false;
    let viewer: import("cesium").Viewer | undefined;
    (async () => {
      (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = "/cesium";
      const C = await import("cesium");
      if (destroyed || !el.current) return;
      const token = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN;
      if (token) C.Ion.defaultAccessToken = token;
      viewer = new C.Viewer(el.current, {
        baseLayer: token ? undefined : new C.ImageryLayer(new C.UrlTemplateImageryProvider({ url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", maximumLevel: 19, credit: "Esri World Imagery" })),
        animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
        navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
      });
      const scene = viewer.scene;
      (window as unknown as { __surcoViewer: unknown }).__surcoViewer = viewer; // debug
      if (scene.skyAtmosphere) scene.skyAtmosphere.show = true;
      scene.fog.enabled = true;
      let cls = C.ClassificationType.TERRAIN;
      if (token) {
        try {
          // En dev React monta dos veces: el primer viewer deja el root.json "en vuelo" → reintentar
          let tiles: import("cesium").Cesium3DTileset | undefined;
          for (let i = 0; i < 4 && !tiles; i++) {
            try {
              tiles = await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true });
            } catch (e) {
              if (!String(e).includes("already being fetched")) throw e;
              await new Promise((r) => setTimeout(r, 500));
            }
          }
          if (destroyed || !viewer || viewer.isDestroyed() || !tiles) return;
          scene.primitives.add(tiles);
          scene.globe.show = false;
          cls = C.ClassificationType.CESIUM_3D_TILE;
        } catch (e) {
          console.warn("Sin Google 3D Tiles, uso globo Esri", e);
        }
      }
      if (destroyed || viewer.isDestroyed()) return;
      const cur = () => live.current.day;
      const col = (s: RoadStatus, a = 1) => C.Color.fromCssColorString(COLOR[s]).withAlpha(a);

      // lote: verde que se apaga a marrón cuando el acceso queda bloqueado (grano que espera)
      const lotPos = C.Cartesian3.fromDegreesArray(data.lot.ring.flat());
      viewer.entities.add({
        polygon: {
          hierarchy: new C.PolygonHierarchy(lotPos), classificationType: cls,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => {
            const blocked = data.days.slice(0, cur() + 1).filter((d) => d.status === "cortado" || d.status === "anegado").length;
            return C.Color.lerp(C.Color.fromCssColorString("#D9B44A"), C.Color.fromCssColorString("#6B4F2A"), Math.min(1, blocked / 6), new C.Color()).withAlpha(0.45);
          }, false)),
        },
      });
      viewer.entities.add({ polyline: { positions: [...lotPos, lotPos[0]], width: 3, clampToGround: true, classificationType: cls, material: C.Color.fromCssColorString("#C8F7C5") } });

      // caminos de contexto
      for (const r of data.context) {
        viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(r.line.flat()), width: 3, clampToGround: true, classificationType: cls,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => col(r.days[cur()] ?? "ok", 0.55), false)) } });
      }
      // acceso real del lote + agua
      for (const l of data.legs) {
        viewer.entities.add({ polygon: { hierarchy: new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(l.water.flat())), classificationType: cls,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => C.Color.fromCssColorString("#4F8FC0").withAlpha(Math.min(0.8, (l.days[cur()]?.waterCm ?? 0) / 12)), false)) } });
        viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(l.line.flat()), width: 7, clampToGround: true, classificationType: cls,
          material: new C.PolylineGlowMaterialProperty({ glowPower: 0.25, color: new C.CallbackProperty(() => col(l.days[cur()]?.status ?? "ok"), false) as unknown as import("cesium").Color }) } });
      }
      // camión
      viewer.entities.add({
        position: C.Cartesian3.fromDegrees(data.truck[0], data.truck[1]),
        billboard: { image: new C.CallbackProperty(() => TRUCK_SVG((data.days[cur()]?.status === "ok" ? "#3CCB4E" : "#E89B00")), false), width: 40, height: 40, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        label: { text: new C.CallbackProperty(() => (data.days[cur()]?.status === "ok" || data.days[cur()]?.status === "riesgo" ? "Camión · entra al lote" : "Camión · esperando en el asfalto"), false), font: "600 13px Helvetica Neue, Arial", fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString("#090D0A").withAlpha(0.7), pixelOffset: new C.Cartesian2(0, -36), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      });
      // lluvia (con prefers-reduced-motion queda quieta: se ve cuánto llueve sin animación)
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const t0 = performance.now();
      scene.postProcessStages.add(new C.PostProcessStage({ fragmentShader: RAIN_SHADER, uniforms: {
        time: () => (reduce ? 0 : (performance.now() - t0) / 1000),
        intensity: () => Math.min(1, (live.current.data?.days[cur()]?.rainMm ?? 0) / 40),
      } }));
      // cámara oblicua que encuadra lote + acceso
      const all = [...data.lot.ring, ...data.legs.flatMap((l) => l.line), data.truck];
      const sphere = C.BoundingSphere.fromPoints(all.map(([x, y]) => C.Cartesian3.fromDegrees(x, y)));
      viewer.camera.flyToBoundingSphere(sphere, { offset: new C.HeadingPitchRange(C.Math.toRadians(25), C.Math.toRadians(-38), sphere.radius * 2.6), duration: 2.5 });
      if (!reduce) viewer.clock.onTick.addEventListener(() => { if (viewer && !viewer.isDestroyed()) viewer.camera.rotate(C.Cartesian3.normalize(sphere.center, new C.Cartesian3()), 0.00025); });
    })();
    return () => { destroyed = true; viewer?.destroy(); };
  }, [data]);

  const d = data?.days[day];
  const maxWater = useMemo(() => Math.max(0, ...(data?.legs.map((l) => l.days[day]?.waterCm ?? 0) ?? [0])), [data, day]);
  const caption = captions.filter((c) => c.dia <= day).at(-1)?.texto;
  const pickup = data?.pickups.find((p) => p.date === d?.date && p.status === "programado");
  const atRisk = data?.pickups.filter((p) => p.status === "en_riesgo").reduce((a, p) => a + p.tonnes, 0) ?? 0;

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#0b0f0c] text-[#F4F7F2]">
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/cesium/Widgets/widgets.css" />
      <div ref={el} className="absolute inset-0" />

      {data && d && (
        <>
          <div className="absolute left-6 top-6 flex items-center gap-3">
            <div className="glass-dark rounded-panel px-5 py-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#3CCB4E]">Simulación 3D · {data.producer.farm} · {data.lot.name}</p>
              <p className="text-[17px] font-bold tracking-tight">{fmtDay(d.date)} — {d.status === "ok" ? "el camino está transitable" : d.status === "riesgo" ? "camino en riesgo" : d.status === "cortado" ? "el camino de tierra está cortado" : "el camino queda bajo agua"}</p>
            </div>
            <div className="glass-dark flex items-center gap-2 rounded-full px-4 py-2 text-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF6B1A] shadow-[0_0_10px_#FF6B1A]" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/70">El Niño</span>
              <b className="font-mono">+{data.enso.oni?.toFixed(2)}</b>
              <span className="text-white/70">NOAA · {data.enso.season}</span>
            </div>
          </div>

          <div className="glass-dark absolute right-6 top-6 flex gap-1 rounded-full p-1">
            {(["nino", "base"] as const).map((s) => (
              <button key={s} onClick={() => { setScenario(s); setDay(0); }}
                className={`rounded-full px-4 py-2 text-sm font-bold ${scenario === s ? (s === "nino" ? "bg-[#FF6B1A] text-[#0A0D0A]" : "bg-[#3CCB4E] text-[#0A0D0A]") : "text-white/75"}`}>
                {s === "nino" ? "Réplica El Niño · abr 2024" : "Pronóstico real"}
              </button>
            ))}
          </div>

          <div className="glass-dark rounded-panel absolute right-6 top-24 w-[270px] space-y-3 p-5">
            <Stat label="Lluvia del día" value={`${d.rainMm.toFixed(0)} mm`} color="#6FB7FF" />
            <Stat label="Agua en el camino" value={`${maxWater.toFixed(0)} cm`} color="#6FB7FF" />
            <Stat label="Acceso" value={LABEL[d.status]} color={COLOR[d.status]} />
            <Stat label="Retiro del día" value={pickup ? `${pickup.truckIds.length} camiones · ${pickup.from}–${pickup.to}` : "—"} />
            <Stat label="Grano que no sale" value={atRisk ? `${Math.round(atRisk).toLocaleString("es-AR")} t → silo bolsa` : "0 t"} color={atRisk ? "#E89B00" : undefined} />
            <p className="pt-1 text-[11px] text-white/70">{data.scenario.label} · {data.scenario.source}. Caminos: OpenStreetMap.</p>
          </div>

          <div className="glass-dark rounded-panel absolute inset-x-6 bottom-6 space-y-3 px-5 py-4">
            <div className="flex items-end gap-4">
              <button aria-label={playing ? "Pausar" : "Reproducir"} onClick={() => { if (day >= data.days.length - 1) setDay(0); setPlaying(!playing); }}
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#3CCB4E] text-xl text-[#0A0D0A]">{playing ? "❚❚" : "▶"}</button>
              <div className="flex flex-1 items-end justify-between gap-1">
                {data.days.map((x, i) => (
                  <button key={x.date} onClick={() => { setPlaying(false); setDay(i); }}
                    className={`flex flex-1 flex-col items-center gap-1.5 rounded-xl py-1.5 ${i === day ? "bg-white/10" : ""}`}>
                    <span className="block w-7 rounded" style={{ height: Math.max(3, x.rainMm * 1.1), background: x.rainMm >= 30 ? "#6FB7FF" : "rgba(255,255,255,.3)" }} />
                    <span className="h-1 w-6 rounded-full" style={{ background: COLOR[x.status] }} />
                    <span className={`font-mono text-[11px] ${i === day ? "text-[#3CCB4E]" : "text-white/70"}`}>{x.date.slice(8)}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[15px] text-white/90">⚠︎ {caption ?? "Tocá play para ver cómo evoluciona el acceso al lote día por día."}</p>
          </div>
        </>
      )}
      {!data && <div className="absolute inset-0 grid place-items-center text-white/70">Cargando datos reales del lote…</div>}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/70">{label}</p>
      <p className="text-[17px] font-bold tracking-tight" style={{ color }}>{value}</p>
    </div>
  );
}
