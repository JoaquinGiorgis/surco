"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as CesiumT from "cesium";
import type { RoadStatus } from "@/lib/logistics";

/**
 * Simulación 3D (Figma "05 · Simulación 3D · Timelapse").
 * Dos vistas: "POV camión" (cámara de persecución que maneja la ruta real base → asfalto → acceso de tierra
 * hasta el lote, y frena antes del tramo cortado) y "Vista dron" (encuadre del lote y su acceso).
 * Datos reales: /api/sim/[token] (acceso OSM, estado y lámina de agua por día, clima ERA5/pronóstico)
 * y /api/route (trayecto OSRM de la base al empalme + acceso de tierra).
 * Con NEXT_PUBLIC_CESIUM_ION_TOKEN usa Google Photorealistic 3D Tiles; sin token, globo con imagen Esri.
 */

type Pt = [number, number];
type DayWx = { tMax?: number; tMin?: number; windKmh?: number; gustKmh?: number; humidity?: number; soil?: number };
type Leg = { id: number; name: string; surface: string; km: number; line: Pt[]; water: Pt[]; days: { status: RoadStatus; waterCm: number; rainMm: number }[] };
type SimData = {
  scenario: { label: string; source: string };
  enso: { oni: number; season: string };
  lot: { id: string; name: string; hectares: number; tonnes: number; crop: string; harvestReady?: string; ring: Pt[]; center: Pt };
  producer: { name: string; farm: string };
  days: ({ date: string; status: RoadStatus; rainMm: number } & DayWx)[];
  legs: Leg[];
  context: { id: number; line: Pt[]; days: RoadStatus[] }[];
  truck: Pt;
  pickups: { date: string; from: string; to: string; tonnes: number; truckIds: string[]; status: string; destinationName: string }[];
};
type RouteData = {
  junction: Pt | null;
  access: { geometry: { type: "MultiLineString"; coordinates: Pt[][] }; km: number } | null;
  base: { name: string; geometry: { type: "LineString"; coordinates: Pt[] }; km: number } | null;
};
type Caption = { dia: number; texto: string };
type Profile = { s: number[]; h: number[] };
/** snapshots para la demo: datos + ruta + perfil de alturas ya medidos (carga en pocos segundos) */
const SNAPSHOTS: Record<string, string> = { "lote-7": "/demo/la-celina.json" };
type Mode = "pov" | "drone";
type EnvInfo = { puddles: number; potholes: number; ruts: boolean; ponds: number; silos: number; barrier: boolean; spray: boolean };
type Tele = { km: number; totalKm: number; speedKmh: number; phase: "asfalto" | "tierra" | "detenido" | "llegó"; status: RoadStatus; toCutKm: number | null; cutWaterCm: number; done: boolean };

const COLOR: Record<RoadStatus, string> = { ok: "#1F9D47", riesgo: "#E89B00", cortado: "#E0433F", anegado: "#2F7DF6" };
const LABEL: Record<RoadStatus, string> = { ok: "Transitable", riesgo: "Riesgo", cortado: "Cortado", anegado: "Anegado" };
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const fmtDay = (iso: string) => { const d = new Date(iso + "T12:00:00-03:00"); return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}`; };
const blocked = (s?: RoadStatus) => s === "cortado" || s === "anegado";
const n1 = (x: number) => x.toLocaleString("es-AR", { maximumFractionDigits: 1 });

/* ───────── geometría del trayecto (metros planos locales, alcanza para ~40 km) ───────── */
const M_LAT = 110540;
const mLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
const dist = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * mLng((a[1] + b[1]) / 2), (b[1] - a[1]) * M_LAT);
const bearing = (a: Pt, b: Pt) => Math.atan2((b[0] - a[0]) * mLng(a[1]), (b[1] - a[1]) * M_LAT); // 0 = norte, horario

/** encadena tramos sueltos empezando por `start`, dando vuelta los que vienen al revés */
function chain(start: Pt[], segs: Pt[][]): Pt[] {
  const out = [...start];
  const rest = segs.map((s) => [...s]);
  while (rest.length) {
    const end = out[out.length - 1];
    let bi = 0, rev = false, bd = Infinity;
    rest.forEach((s, i) => {
      const d0 = dist(end, s[0]), d1 = dist(end, s[s.length - 1]);
      if (d0 < bd) { bd = d0; bi = i; rev = false; }
      if (d1 < bd) { bd = d1; bi = i; rev = true; }
    });
    const s = rest.splice(bi, 1)[0];
    if (rev) s.reverse();
    out.push(...s);
  }
  return out;
}

type Path = { pts: Pt[]; s: number[]; leg: number[]; dirtFrom: number; total: number };
/** trayecto POV: últimos 2,5 km de asfalto + todo el acceso de tierra, densificado cada ~12 m, con el tramo OSM de cada punto */
function buildPath(route: RouteData, legs: Leg[]): Path | null {
  if (!route.access || !route.base) return null;
  const base = route.base.geometry.coordinates;
  const raw = chain(base, route.access.geometry.coordinates);
  const pts: Pt[] = [];
  for (let i = 0; i < raw.length - 1; i++) {
    const a = raw[i], b = raw[i + 1], d = dist(a, b);
    if (d < 0.5) continue;
    const n = Math.max(1, Math.ceil(d / 12));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  pts.push(raw[raw.length - 1]);
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i - 1], pts[i]));
  // el asfalto termina en el último punto de la geometría base
  const jEnd = base[base.length - 1];
  let jIdx = 0, jd = Infinity;
  pts.forEach((p, i) => { const d = dist(p, jEnd); if (d < jd) { jd = d; jIdx = i; } });
  const from = s.findIndex((x) => x >= s[jIdx] - 1200);
  const P = pts.slice(from), S = s.slice(from).map((x) => x - s[from]);
  const dirtFrom = jIdx - from;
  const leg = P.map((p, i) => {
    if (i < dirtFrom) return -1;
    let best = -1, bd = Infinity;
    legs.forEach((l, li) => l.line.forEach((q) => { const d = Math.abs(p[0] - q[0]) * 93000 + Math.abs(p[1] - q[1]) * M_LAT; if (d < bd) { bd = d; best = li; } }));
    return bd < 400 ? best : -1;
  });
  return { pts: P, s: S, leg, dirtFrom, total: S[S.length - 1] };
}

const RAIN_SHADER = `
uniform sampler2D colorTexture;
uniform float intensity;
uniform float time;
uniform float flash;
uniform float mistDensity;
in vec2 v_textureCoordinates;
float hash(float x){ return fract(sin(x*133.3)*13.13); }
void main(void){
  vec4 scene = texture(colorTexture, v_textureCoordinates);
  // neblina de lluvia: más densa hacia el horizonte (arriba de la pantalla), sin depender del depth buffer
  float h = smoothstep(0.35, 0.85, v_textureCoordinates.y);
  float mist = clamp(mistDensity * (0.25 + 0.75 * h), 0.0, 0.85);
  vec3 col = mix(scene.rgb, vec3(0.56, 0.60, 0.64), mist);
  if (intensity > 0.001) {
    vec2 res = czm_viewport.zw;
    vec2 uv = (gl_FragCoord.xy*2.0 - res.xy) / min(res.x, res.y);
    float a = -0.3; float si = sin(a), co = cos(a);
    uv *= mat2(co, -si, si, co);
    uv *= length(uv + vec2(0.0, 4.9)) * 0.3 + 1.0;
    float v = 1.0 - sin(hash(floor(uv.x * 100.0)) * 2.0);
    float b = clamp(abs(sin(20.0 * time * v + uv.y * (5.0 / (2.0 + v)))) - 0.95, 0.0, 1.0) * 20.0;
    vec3 drop = vec3(0.7, 0.76, 0.82) * v * b;
    col = mix(col, col * vec3(0.62, 0.66, 0.7), intensity * 0.6) + drop * 0.22 * intensity;
  }
  col += vec3(0.75, 0.8, 0.95) * flash;
  out_FragColor = vec4(col, 1.0);
}`;

const TRUCK_SVG = (color: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="${color}" stroke="white" stroke-width="4"/><g transform="translate(16 16) scale(1.33)" fill="none" stroke="#0A0D0A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></g></svg>`);

// partes del camión cerealero (chasis + tolva), en metros: [adelante, alto del centro, largo, ancho, alto, color]
const TRUCK_PARTS: [number, number, number, number, number, string][] = [
  [0, 0.95, 16.5, 2.3, 0.45, "#1A1C1B"], // chasis
  [6.9, 2.35, 2.4, 2.5, 2.5, "#E9EEE7"], // cabina
  [8.2, 1.55, 0.25, 2.4, 0.9, "#3CCB4E"], // frente
  [-1.2, 2.55, 12.2, 2.6, 2.3, "#B98A3A"], // tolva
  [-1.2, 3.78, 12.0, 2.5, 0.16, "#2E5B3A"], // lona
  [6.6, 0.55, 1.1, 2.6, 1.1, "#111"], // ruedas delanteras
  [3.2, 0.55, 2.4, 2.6, 1.1, "#111"], // ruedas medias
  [-5.2, 0.55, 3.6, 2.6, 1.1, "#111"], // ruedas traseras
];

/**
 * `compact`: solo el POV del camión, sin paneles, para embeber (ficha del lote). El día lo controla el padre.
 */
export default function Sim3D({ token = "demo", lot, day: dayProp, compact = false, onExpand, onClose }: {
  token?: string; lot?: string; day?: number; compact?: boolean; onExpand?: () => void; onClose?: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const scenario = "base" as const; // pronóstico real (Open-Meteo), igual que el panel
  const [modeState, setMode] = useState<Mode>("pov");
  const mode: Mode = compact ? "pov" : modeState;
  const [data, setData] = useState<SimData | null>(null);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [dayState, setDay] = useState(0);
  const day = Math.min(dayProp ?? dayState, Math.max(0, (data?.days.length ?? 1) - 1));
  const [playing, setPlaying] = useState(false);
  const [tele, setTele] = useState<Tele | null>(null);
  const [speed, setSpeed] = useState(0.5); // por defecto a media velocidad
  const [env, setEnv] = useState<EnvInfo | null>(null);
  const [load, setLoad] = useState<{ step: "terreno" | "alturas"; pct: number } | null>({ step: "terreno", pct: 0 });
  const live = useRef({ day: 0, data: null as SimData | null, mode: "pov" as Mode, restart: 0, speed: 0.5 });
  const snapProfile = useRef<Profile | null>(null);

  useEffect(() => {
    const snap = lot ? SNAPSHOTS[lot] : undefined;
    if (snap) {
      // del snapshot usamos solo el terreno y la ruta (cargan rápido); clima y estado del camino, en vivo
      const live = fetch(`/api/sim/${token}?scenario=${scenario}&lot=${lot}`).then((r) => r.json());
      fetch(snap).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j: { route: RouteData; profile: Profile }) => {
        snapProfile.current = j.profile;
        setRoute(j.route);
      }).catch(() => {}).finally(() => live.then(setData));
      return;
    }
    fetch(`/api/sim/${token}?scenario=${scenario}${lot ? `&lot=${lot}` : ""}`).then((r) => r.json()).then(setData);
  }, [token, scenario, lot]);
  const lotId = data?.lot.id;
  const haveRoute = !!route;
  useEffect(() => {
    if (!lotId) return;
    if (haveRoute) return; // vino en el snapshot
    fetch(`/api/route?lot=${lotId}&scenario=${scenario}`).then((r) => (r.ok ? r.json() : null)).then((r) => setRoute(r ?? { junction: null, access: null, base: null }));
  }, [lotId, scenario, haveRoute]);
  useEffect(() => {
    fetch("/api/plan").then((r) => (r.ok ? r.json() : null)).then((p) => p?.captions && setCaptions(p.captions));
  }, []);
  useEffect(() => {
    live.current.day = day;
    live.current.data = data;
    live.current.mode = mode;
    live.current.speed = speed;
  }, [day, data, mode, speed]);

  const path = useMemo(() => (route && data ? buildPath(route, data.legs) : null), [route, data]);
  const povOk = !!path;
  const view: Mode = povOk ? mode : "drone";

  // play: en dron avanza un día por segundo; en POV espera a que el camión llegue (o frene) y pasa al siguiente
  useEffect(() => {
    if (!playing || !data) return;
    const next = () => setDay((d) => (d + 1 >= data.days.length ? (setPlaying(false), d) : d + 1));
    if (view === "drone") { const t = setInterval(next, 1100); return () => clearInterval(t); }
    if (tele?.done) { const t = setTimeout(next, 2200); return () => clearTimeout(t); }
  }, [playing, data, view, tele?.done]);

  // Cesium: se crea una vez por set de datos (cambio de escenario recrea)
  useEffect(() => {
    if (!el.current || !data || !route) return;
    let destroyed = false;
    let viewer: CesiumT.Viewer | undefined;
    (async () => {
      (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = "/cesium";
      const C = await import("cesium");
      if (destroyed || !el.current) return;
      const ionToken = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN;
      if (ionToken) C.Ion.defaultAccessToken = ionToken;
      viewer = new C.Viewer(el.current, {
        baseLayer: ionToken ? undefined : new C.ImageryLayer(new C.UrlTemplateImageryProvider({ url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", maximumLevel: 19, credit: "Esri World Imagery" })),
        animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
        navigationHelpButton: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
      });
      const v = viewer;
      const scene = v.scene;
      (window as unknown as { __surcoViewer: unknown }).__surcoViewer = v; // debug
      if (scene.skyAtmosphere) scene.skyAtmosphere.show = true;
      scene.fog.enabled = true;
      let cls = C.ClassificationType.TERRAIN;
      let tileset: CesiumT.Cesium3DTileset | undefined;
      if (ionToken) {
        try {
          // En dev React monta dos veces: el primer viewer deja el root.json "en vuelo" → reintentar
          let tiles: CesiumT.Cesium3DTileset | undefined;
          for (let i = 0; i < 4 && !tiles; i++) {
            try {
              tiles = await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true });
            } catch (e) {
              if (!String(e).includes("already being fetched")) throw e;
              await new Promise((r) => setTimeout(r, 500));
            }
          }
          if (destroyed || v.isDestroyed() || !tiles) return;
          tiles.maximumScreenSpaceError = 8; // más detalle de cerca (POV)
          tiles.shadows = C.ShadowMode.RECEIVE_ONLY;
          scene.primitives.add(tiles);
          tileset = tiles;
          scene.globe.show = false;
          cls = C.ClassificationType.CESIUM_3D_TILE;
        } catch (e) {
          console.warn("Sin Google 3D Tiles, uso globo Esri", e);
        }
      }
      if (destroyed || v.isDestroyed()) return;
      scene.postProcessStages.fxaa.enabled = true;
      // sol real de esa fecha a media tarde: el camión proyecta sombra sobre el camino (solo en días secos)
      v.shadowMap.softShadows = true;
      v.shadowMap.maximumDistance = 400;
      v.clock.shouldAnimate = false;
      const cur = () => live.current.day;
      const pov = () => live.current.mode === "pov" && !!path;
      const col = (s: RoadStatus, a = 1) => C.Color.fromCssColorString(COLOR[s]).withAlpha(a);

      // lote: dorado (trigo) que se apaga a marrón cuando el acceso queda bloqueado (grano que espera)
      const lotPos = C.Cartesian3.fromDegreesArray(data.lot.ring.flat());
      v.entities.add({
        polygon: {
          hierarchy: new C.PolygonHierarchy(lotPos), classificationType: cls,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => {
            const b = data.days.slice(0, cur() + 1).filter((d) => blocked(d.status)).length;
            return C.Color.lerp(C.Color.fromCssColorString("#D9B44A"), C.Color.fromCssColorString("#6B4F2A"), Math.min(1, b / 6), new C.Color()).withAlpha(pov() ? 0.3 : 0.45);
          }, false)),
        },
      });
      v.entities.add({ polyline: { positions: [...lotPos, lotPos[0]], width: 3, clampToGround: true, classificationType: cls, material: C.Color.fromCssColorString("#C8F7C5") } });
      v.entities.add({
        position: C.Cartesian3.fromDegrees(data.lot.center[0], data.lot.center[1], 95),
        label: { text: `${data.lot.name} · ${data.lot.tonnes.toLocaleString("es-AR")} t de ${data.lot.crop}`, font: "700 15px Helvetica Neue, Arial", fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString("#090D0A").withAlpha(0.72), disableDepthTestDistance: Number.POSITIVE_INFINITY, scaleByDistance: new C.NearFarScalar(300, 1.1, 9000, 0.7) },
      });

      // caminos de contexto
      for (const r of data.context) {
        v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(r.line.flat()), width: 3, clampToGround: true, classificationType: cls,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => col(r.days[cur()] ?? "ok", 0.55), false)) } });
      }
      // acceso real del lote + agua
      for (const l of data.legs) {
        v.entities.add({ polygon: { hierarchy: new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(l.water.flat())), classificationType: cls,
          material: new C.ColorMaterialProperty(new C.CallbackProperty(() => C.Color.fromCssColorString(pov() ? "#5D7486" : "#4F8FC0").withAlpha(Math.min(pov() ? 0.7 : 0.8, (l.days[cur()]?.waterCm ?? 0) / 12)), false)) } });
        v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(l.line.flat()), show: new C.CallbackProperty(() => !pov(), false), width: 7, clampToGround: true, classificationType: cls,
          material: new C.PolylineGlowMaterialProperty({ glowPower: 0.25, color: new C.CallbackProperty(() => col(l.days[cur()]?.status ?? "ok", pov() ? 0.6 : 1), false) as unknown as CesiumT.Color }) } });
      }
      // camión en vista dron: ícono en el empalme con el asfalto
      v.entities.add({
        position: C.Cartesian3.fromDegrees(data.truck[0], data.truck[1]),
        billboard: { show: new C.CallbackProperty(() => !pov(), false), image: new C.CallbackProperty(() => TRUCK_SVG(data.days[cur()]?.status === "ok" ? "#3CCB4E" : "#E89B00"), false), width: 40, height: 40, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        label: { show: new C.CallbackProperty(() => !pov(), false), text: new C.CallbackProperty(() => (blocked(data.days[cur()]?.status) ? "Camión · esperando en el asfalto" : "Camión · entra al lote"), false), font: "600 13px Helvetica Neue, Arial", fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString("#090D0A").withAlpha(0.7), pixelOffset: new C.Cartesian2(0, -36), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      });

      /* ───────── POV: camión cerealero que maneja el trayecto real ───────── */
      const truckState = { quat: C.Quaternion.clone(C.Quaternion.IDENTITY), enu: new C.Matrix4() };
      // estado del manejo
      // ready: no arranca hasta tener el terreno cargado y el perfil de alturas (evita tirones y saltos al montar)
      const drive = { s: 0, stopped: false, day: -1, restart: -1, stoppedAt: 0, h: 74, camH: 0, last: performance.now(), lastTele: 0, flash: 0, frame: 0, wasPov: false, ready: !path, startAt: 0 };
      // perfil de alturas del trayecto (muestreado una vez sobre los 3D tiles, sin árboles ni postes)
      const prof = { s: [] as number[], h: [] as number[] };
      const heightAt = (x: number) => {
        const S = prof.s, H = prof.h;
        if (!S.length) return drive.h;
        if (x <= S[0]) return H[0];
        if (x >= S[S.length - 1]) return H[H.length - 1];
        let lo = 0, hi = S.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= x) lo = m; else hi = m; }
        return H[lo] + ((H[hi] - H[lo]) * (x - S[lo])) / (S[hi] - S[lo]);
      };
      const partPos = new Map<number, CesiumT.Cartesian3>();
      const parts: CesiumT.Entity[] = [];
      if (path) {
        TRUCK_PARTS.forEach(([, , len, wid, hgt, color], i) => {
          partPos.set(i, C.Cartesian3.fromDegrees(path.pts[0][0], path.pts[0][1], 80));
          parts.push(v.entities.add({
            position: new C.CallbackPositionProperty(() => partPos.get(i), false),
            orientation: new C.CallbackProperty(() => truckState.quat, false),
            box: { show: new C.CallbackProperty(() => pov(), false), dimensions: new C.Cartesian3(len, wid, hgt), material: C.Color.fromCssColorString(color) },
          }));
        });
        // faros (se notan con lluvia)
        for (let h = 0; h < 2; h++) {
          const k = TRUCK_PARTS.length + h;
          partPos.set(k, C.Cartesian3.fromDegrees(path.pts[0][0], path.pts[0][1], 80));
          parts.push(v.entities.add({ position: new C.CallbackPositionProperty(() => partPos.get(k), false),
            point: { show: new C.CallbackProperty(() => pov(), false), pixelSize: 7, color: C.Color.fromCssColorString("#FFF3C4"), outlineColor: C.Color.fromCssColorString("#FFF3C4").withAlpha(0.35), outlineWidth: 6 } }));
        }
        // cartel en el punto donde el camino se corta
        const cutAt = (d: number) => path.leg.findIndex((li) => li >= 0 && blocked(data.legs[li].days[d]?.status));
        v.entities.add({
          position: new C.CallbackPositionProperty(() => { const i = Math.max(0, cutAt(cur())); const p = path.pts[i]; return C.Cartesian3.fromDegrees(p[0], p[1], drive.h + 9); }, false),
          label: { show: new C.CallbackProperty(() => pov() && cutAt(cur()) >= 0, false), text: new C.CallbackProperty(() => { const i = cutAt(cur()); const l = data.legs[path.leg[i]]; const dd = l?.days[cur()]; return dd ? `⚠ ${LABEL[dd.status]} · ${n1(dd.waterCm)} cm de agua` : ""; }, false),
            font: "700 15px Helvetica Neue, Arial", fillColor: C.Color.WHITE, showBackground: true, backgroundColor: C.Color.fromCssColorString("#B3261E").withAlpha(0.85), disableDepthTestDistance: Number.POSITIVE_INFINITY },
        });
      }

      const posAt = (s: number): { p: Pt; i: number } => {
        const P = path!;
        let lo = 0, hi = P.s.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P.s[m] <= s) lo = m; else hi = m; }
        const t = P.s[hi] === P.s[lo] ? 0 : (s - P.s[lo]) / (P.s[hi] - P.s[lo]);
        return { p: [P.pts[lo][0] + (P.pts[hi][0] - P.pts[lo][0]) * t, P.pts[lo][1] + (P.pts[hi][1] - P.pts[lo][1]) * t], i: lo };
      };
      const statusAt = (i: number, d: number): RoadStatus => { const li = path!.leg[i]; return li < 0 ? "ok" : data.legs[li].days[d]?.status ?? "ok"; };
      const waterAt = (i: number, d: number) => { const li = path!.leg[i]; return li < 0 ? 0 : data.legs[li].days[d]?.waterCm ?? 0; };
      // lluvia de los últimos 3 días (el barro y los charcos duran)
      const rain3 = (d: number) => data.days.slice(Math.max(0, d - 2), d + 1).reduce((a, x) => a + x.rainMm, 0);

      /* ───────── entorno del día: charcos, baches, huellas, agua en los lotes, corte, silo bolsa ─────────
         Ilustrativo pero derivado de los datos: cantidad y tamaño según la lámina de agua del tramo y la lluvia acumulada.
         Se reconstruye (estático, barato) cada vez que cambia el día. */
      const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
      const off = (p: Pt, b: number, fwd: number, right: number): Pt => [
        p[0] + (Math.sin(b) * fwd + Math.cos(b) * right) / mLng(p[1]),
        p[1] + (Math.cos(b) * fwd - Math.sin(b) * right) / M_LAT,
      ];
      const inRing = (p: Pt, ring: Pt[]) => {
        let ins = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i], [xj, yj] = ring[j];
          if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ins = !ins;
        }
        return ins;
      };
      let envEnts: CesiumT.Entity[] = [];
      const add = (e: CesiumT.Entity.ConstructorOptions) => { const x = v.entities.add(e); envEnts.push(x); return x; };
      const ground = (p: Pt, a: number, b: number, rot: number, color: string, alpha: number) =>
        add({ position: C.Cartesian3.fromDegrees(p[0], p[1]), ellipse: { semiMajorAxis: Math.max(a, b), semiMinorAxis: Math.min(a, b), rotation: rot, classificationType: cls, material: C.Color.fromCssColorString(color).withAlpha(alpha) } });
      const boxAt = (p: Pt, heading: number, up: number, dims: [number, number, number], color: string) =>
        add({ position: C.Cartesian3.fromDegrees(p[0], p[1], up), orientation: C.Transforms.headingPitchRollQuaternion(C.Cartesian3.fromDegrees(p[0], p[1]), new C.HeadingPitchRoll(heading, 0, 0)),
          box: { dimensions: new C.Cartesian3(...dims), material: C.Color.fromCssColorString(color), heightReference: C.HeightReference.RELATIVE_TO_GROUND } });
      const buildEnv = (d: number): EnvInfo => {
        envEnts.forEach((e) => v.entities.remove(e));
        envEnts = [];
        const P = path!;
        const info: EnvInfo = { puddles: 0, potholes: 0, ruts: false, ponds: 0, silos: 0, barrier: false, spray: false };
        const r3 = rain3(d), rain = data.days[d]?.rainMm ?? 0, wetSky = rain >= 3;
        const bAt = (i: number) => bearing(P.pts[Math.max(0, i - 2)], P.pts[Math.min(P.pts.length - 1, i + 2)]);
        // charcos y baches sobre la calzada (cada ~60 m)
        for (let i = P.dirtFrom; i < P.pts.length; i += 3) {
          const w = waterAt(i, d), st = statusAt(i, d), b = bAt(i);
          const pPuddle = w > 0 ? Math.min(0.9, 0.3 + w / 15) : r3 >= 10 ? 0.3 : r3 >= 4 ? 0.12 : 0;
          if (rnd(i, 1) < pPuddle) {
            const len = Math.min(7, 2.2 + rnd(i, 2) * 3 + w * 0.35), wid = Math.min(2.4, 0.7 + rnd(i, 3) * 0.9 + w * 0.06);
            const p = off(P.pts[i], b, 0, (rnd(i, 4) - 0.5) * 2.6);
            ground(p, len * 1.15, wid * 1.2, Math.PI / 2 - b, "#3A2F22", 0.55); // borde de barro
            ground(p, len, wid, Math.PI / 2 - b, wetSky ? "#66737A" : "#77705C", 0.82); // agua turbia que refleja el cielo
            info.puddles++;
          }
          if ((blocked(st) || st === "riesgo" || r3 >= 15) && rnd(i, 5) < 0.18) {
            const p = off(P.pts[i], b, 3, (rnd(i, 6) - 0.5) * 3);
            const rr = 0.5 + rnd(i, 7) * 0.6;
            ground(p, rr * 1.25, rr, Math.PI / 2 - b, "#1E1A14", 0.9);
            if (r3 >= 5) ground(p, rr * 0.9, rr * 0.7, Math.PI / 2 - b, "#56605F", 0.8);
            info.potholes++;
          }
        }
        // huellas de barro: dos surcos oscuros donde pisan las ruedas
        if (r3 >= 8 || P.leg.some((li) => li >= 0 && data.legs[li].days[d]?.status !== "ok")) {
          const center: number[] = [];
          for (let i = P.dirtFrom; i < P.pts.length; i += 2) center.push(P.pts[i][0], P.pts[i][1]);
          // calzada mojada: barro oscuro en todo el ancho
          if (center.length >= 4) add({ corridor: { positions: C.Cartesian3.fromDegreesArray(center), width: 7, classificationType: cls, material: C.Color.fromCssColorString("#2E241A").withAlpha(Math.min(0.5, 0.15 + r3 / 80)) } });
          for (const side of [-0.95, 0.95]) {
            const line: number[] = [];
            for (let i = P.dirtFrom; i < P.pts.length; i += 2) { const q = off(P.pts[i], bAt(i), 0, side); line.push(q[0], q[1]); }
            if (line.length >= 4) add({ corridor: { positions: C.Cartesian3.fromDegreesArray(line), width: 0.55, classificationType: cls, material: C.Color.fromCssColorString("#1E160E").withAlpha(0.7) } });
          }
          info.ruts = true;
        }
        // agua en los lotes vecinos al camino cuando el tramo se anega o el suelo está saturado
        const soil = data.days[d]?.soil ?? 0;
        if (soil >= 0.42 || P.leg.some((li) => li >= 0 && data.legs[li].days[d]?.status === "anegado")) {
          for (let i = P.dirtFrom; i < P.pts.length; i += 14) {
            if (rnd(i, 8) > (waterAt(i, d) >= 8 ? 0.65 : 0.25)) continue;
            const side = rnd(i, 9) < 0.5 ? -1 : 1, b = bAt(i);
            const p = off(P.pts[i], b, 0, side * (22 + rnd(i, 10) * 40));
            ground(p, 18 + rnd(i, 11) * 30, 9 + rnd(i, 12) * 14, Math.PI / 2 - b + (rnd(i, 13) - 0.5), "#5E7480", 0.72);
            info.ponds++;
          }
          // bajos dentro del propio lote
          const xs = data.lot.ring.map((q) => q[0]), ys = data.lot.ring.map((q) => q[1]);
          for (let k = 0; k < 3; k++) {
            const q: Pt = [Math.min(...xs) + rnd(k, 20) * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + rnd(k, 21) * (Math.max(...ys) - Math.min(...ys))];
            if (!inRing(q, data.lot.ring)) continue;
            ground(q, 25 + rnd(k, 22) * 30, 12 + rnd(k, 23) * 16, rnd(k, 24) * Math.PI, "#5E7480", 0.7);
            info.ponds++;
          }
        }
        // corte: barrera a rayas atravesada en el camino
        const ci = P.leg.findIndex((li) => li >= 0 && blocked(data.legs[li].days[d]?.status));
        if (ci >= 0) {
          const b = bAt(ci), c = P.pts[Math.max(P.dirtFrom, ci - 2)];
          for (let k = -3; k < 3; k++) boxAt(off(c, b, 0, k + 0.5), b, 1.05, [1, 0.16, 0.28], k % 2 ? "#E0433F" : "#F4F4F0");
          for (const sd of [-3.3, 3.3]) boxAt(off(c, b, 0, sd), b, 0.6, [0.16, 0.16, 1.2], "#F4F4F0");
          info.barrier = true;
        }
        // grano que no sale: silo bolsa (200 t c/u) al borde del lote
        const h = harvestInfo(data, d);
        const cutBefore = data.days.slice(0, d + 1).some((x) => blocked(x.status));
        if (h.phase === "campo" && h.inField > 0 && cutBefore) {
          const n = Math.min(5, Math.ceil(h.inField / 200));
          const end = P.pts[P.pts.length - 1], b = bAt(P.pts.length - 1);
          for (let k = 0; k < n; k++) {
            const q = off(end, b, 45, -12 + k * 4.5);
            add({ position: C.Cartesian3.fromDegrees(q[0], q[1], 1.3),
              orientation: C.Transforms.headingPitchRollQuaternion(C.Cartesian3.fromDegrees(q[0], q[1]), new C.HeadingPitchRoll(b + Math.PI / 2, 0, Math.PI / 2)),
              cylinder: { length: 60, topRadius: 1.35, bottomRadius: 1.35, material: C.Color.fromCssColorString("#EDEDE6"), heightReference: C.HeightReference.RELATIVE_TO_GROUND } });
          }
          info.silos = n;
        }
        info.spray = r3 >= 5 || P.leg.some((li) => li >= 0 && (data.legs[li].days[d]?.waterCm ?? 0) > 0);
        v.shadows = rain < 3; // con lluvia está nublado: sin sombras duras
        v.clock.currentTime = C.JulianDate.fromIso8601(`${data.days[d]?.date ?? data.days[0].date}T18:30:00Z`); // 15:30 hora argentina
        return info;
      };
      let envDay = -1;
      const env0 = (d: number) => rain3(d) >= 5;

      // salpicaduras de barro detrás de las ruedas cuando el camino está mojado
      const dot = document.createElement("canvas");
      dot.width = dot.height = 32;
      const g2 = dot.getContext("2d")!;
      const grd = g2.createRadialGradient(16, 16, 0, 16, 16, 16);
      grd.addColorStop(0, "rgba(255,255,255,1)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g2.fillStyle = grd;
      g2.fillRect(0, 0, 32, 32);
      const spray = path ? scene.primitives.add(new C.ParticleSystem({
        image: dot.toDataURL(), startColor: C.Color.fromCssColorString("#8C8270").withAlpha(0.6), endColor: C.Color.fromCssColorString("#8C8270").withAlpha(0),
        startScale: 0.6, endScale: 2.4, minimumParticleLife: 0.35, maximumParticleLife: 0.9, minimumSpeed: 2, maximumSpeed: 5.5,
        imageSize: new C.Cartesian2(0.7, 0.7), sizeInMeters: true, emissionRate: 0, emitter: new C.ConeEmitter(C.Math.toRadians(40)), lifetime: 16, loop: true,
        updateCallback: (pt: CesiumT.Particle, dt: number) => { const gv = C.Cartesian3.normalize(pt.position, new C.Cartesian3()); C.Cartesian3.multiplyByScalar(gv, -9.8 * dt, gv); C.Cartesian3.add(pt.velocity, gv, pt.velocity); },
      })) as CesiumT.ParticleSystem | null : null;

      const sphere = C.BoundingSphere.fromPoints([...data.lot.ring, ...data.legs.flatMap((l) => l.line), data.truck].map(([x, y]) => C.Cartesian3.fromDegrees(x, y)));
      const droneView = (duration: number) => {
        v.camera.lookAtTransform(C.Matrix4.IDENTITY);
        v.camera.flyToBoundingSphere(sphere, { offset: new C.HeadingPitchRange(C.Math.toRadians(25), C.Math.toRadians(-38), sphere.radius * 2.6), duration });
      };
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!pov()) droneView(2.5);

      scene.preRender.addEventListener(() => {
        if (v.isDestroyed()) return;
        const now = performance.now();
        const dt = Math.min(0.05, (now - drive.last) / 1000); // un cuadro lento no hace saltar al camión
        drive.last = now;
        drive.frame++;
        const d = cur();
        const rain = live.current.data?.days[d]?.rainMm ?? 0;
        if (path && envDay !== d) { envDay = d; const info = buildEnv(d); setEnv(info); }
        // relámpagos con tormenta fuerte
        drive.flash *= 0.86;
        if (rain >= 25 && Math.random() < dt * 0.35) drive.flash = 0.55 + Math.random() * 0.35;

        if (!pov()) {
          if (drive.wasPov) { drive.wasPov = false; droneView(1.8); }
          if (!reduce) v.camera.rotate(C.Cartesian3.normalize(sphere.center, new C.Cartesian3()), 0.00025);
          return;
        }
        const P = path!;
        if (!drive.wasPov || drive.day !== d || drive.restart !== live.current.restart) {
          drive.wasPov = true; drive.day = d; drive.restart = live.current.restart;
          drive.s = 0; drive.stopped = false; drive.startAt = now;
          if (prof.h.length) drive.h = prof.h[0];
          const b0 = bearing(P.pts[0], P.pts[Math.min(P.pts.length - 1, 4)]);
          drive.camH = b0;
        }
        // tope: 70 m antes del primer tramo cortado, o el final del acceso
        const ci = P.leg.findIndex((li) => li >= 0 && blocked(data.legs[li].days[d]?.status));
        const limit = ci >= 0 ? Math.max(0, P.s[ci] - 70) : P.total;
        const here = posAt(drive.s);
        const st = statusAt(here.i, d);
        const dirt = here.i >= P.dirtFrom;
        const sim = (dirt ? (st === "riesgo" ? 32 : 65) : 110) * live.current.speed; // m/s de animación (timelapse)
        if (!drive.stopped && drive.ready) {
          // arranca suave (rampa de ~2 s) y frena suave al acercarse al tope
          const t = Math.min(1, (now - drive.startAt) / 2000);
          const ramp = t * t * (3 - 2 * t);
          const k = Math.min(1, Math.max(0.12, (limit - drive.s) / 250));
          drive.s = Math.min(limit, drive.s + sim * k * ramp * dt);
          if (drive.s >= limit - 0.5) { drive.stopped = true; drive.stoppedAt = now; }
        }
        const { p } = posAt(drive.s);
        const ahead = posAt(Math.min(P.total, drive.s + 30)).p;
        const back = posAt(Math.max(0, drive.s - 10)).p;
        const b = bearing(back, ahead);
        // altura del suelo desde el perfil precalculado, suavizada
        drive.h += (heightAt(drive.s) - drive.h) * Math.min(1, dt * 6);
        const base = C.Cartesian3.fromDegrees(p[0], p[1], drive.h);
        C.Transforms.eastNorthUpToFixedFrame(base, C.Ellipsoid.WGS84, truckState.enu);
        C.Transforms.headingPitchRollQuaternion(base, new C.HeadingPitchRoll(b - Math.PI / 2, 0, 0), C.Ellipsoid.WGS84, C.Transforms.eastNorthUpToFixedFrame, truckState.quat);
        const local = (fwd: number, right: number, up: number, out: CesiumT.Cartesian3) =>
          C.Matrix4.multiplyByPoint(truckState.enu, new C.Cartesian3(Math.sin(b) * fwd + Math.cos(b) * right, Math.cos(b) * fwd - Math.sin(b) * right, up), out);
        TRUCK_PARTS.forEach(([fwd, up], k) => local(fwd, 0, up, partPos.get(k)!));
        local(8.4, -0.9, 1.3, partPos.get(TRUCK_PARTS.length)!);
        local(8.4, 0.9, 1.3, partPos.get(TRUCK_PARTS.length + 1)!);
        if (spray) {
          spray.modelMatrix = C.Transforms.eastNorthUpToFixedFrame(local(-6.5, 0, 0.4, new C.Cartesian3()));
          const wet = env0(d) || waterAt(here.i, d) > 0;
          spray.emissionRate = !drive.stopped && dirt && wet ? (st === "ok" ? 45 : 110) * Math.min(1.5, live.current.speed) : 0;
        }
        // cámara de persecución: detrás y arriba, girando suave hacia el rumbo
        let dh = b - drive.camH;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        drive.camH += dh * Math.min(1, dt * 2.2);
        const stoppedFor = drive.stopped ? (now - drive.stoppedAt) / 1000 : 0;
        // al frenar, la cámara avanza la mirada hacia el tramo cortado (charcos, agua, barrera)
        const look = posAt(Math.min(P.total, drive.s + Math.min(22, stoppedFor * 10))).p;
        const target = C.Cartesian3.fromDegrees(look[0], look[1], drive.h + 2);
        const range = 46 + Math.min(14, stoppedFor * 5);
        const pitch = -0.22 - Math.min(0.12, stoppedFor * 0.05);
        // campo de visión vertical fijo (~40°): en recuadros anchos y bajos el camión no se va al borde de abajo
        const fr = v.camera.frustum as CesiumT.PerspectiveFrustum;
        const aspect = v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight);
        const vfov = C.Math.toRadians(40);
        fr.fov = aspect > 1 ? 2 * Math.atan(Math.tan(vfov / 2) * aspect) : vfov;
        v.camera.lookAt(target, new C.HeadingPitchRange(drive.camH, pitch, range));

        if (now - drive.lastTele > 200) {
          drive.lastTele = now;
          const cutLeg = ci >= 0 ? data.legs[P.leg[ci]] : undefined;
          const reachedLot = ci < 0 && drive.stopped;
          setTele({
            km: drive.s / 1000, totalKm: P.total / 1000,
            speedKmh: drive.stopped ? 0 : dirt ? (st === "riesgo" ? 15 : 40) : 80,
            phase: drive.stopped ? (reachedLot ? "llegó" : "detenido") : dirt ? "tierra" : "asfalto",
            status: st, toCutKm: ci >= 0 ? Math.max(0, (P.s[ci] - drive.s) / 1000) : null,
            cutWaterCm: cutLeg?.days[d]?.waterCm ?? 0,
            done: drive.ready && drive.stopped && stoppedFor > 1.5,
          });
        }
      });

      // lluvia + neblina + relámpagos
      const t0 = performance.now();
      scene.postProcessStages.add(new C.PostProcessStage({ fragmentShader: RAIN_SHADER, uniforms: {
        time: () => (performance.now() - t0) / 1000,
        intensity: () => Math.min(1, (live.current.data?.days[cur()]?.rainMm ?? 0) / 40),
        flash: () => drive.flash,
        mistDensity: () => {
          const r = Math.min(1, (live.current.data?.days[cur()]?.rainMm ?? 0) / 40);
          return pov() ? r * 0.42 : r * 0.25;
        },
      } }));

      /* ───────── precarga: terreno del arranque + perfil de alturas, y recién ahí arranca ───────── */
      if (path) {
        const wait = (ms: number) => new Promise<null>((res) => setTimeout(() => res(null), ms));
        const p0 = path.pts[0];
        drive.camH = bearing(p0, path.pts[Math.min(path.pts.length - 1, 4)]);
        // con el modo estricto de dev el tileset puede quedar destruido entre montajes
        if (tileset && !destroyed && tileset.loadProgress && tileset.allTilesLoaded) {
          let maxN = 1;
          const offP = tileset.loadProgress.addEventListener((pending: number, processing: number) => {
            const n = pending + processing;
            maxN = Math.max(maxN, n);
            setLoad({ step: "terreno", pct: Math.round(100 * (1 - n / maxN)) });
          });
          const ts = tileset;
          // con perfil ya medido (snapshot) alcanza con que carguen las teselas cercanas: espera corta
          await Promise.race([new Promise<void>((res) => { const off = ts.allTilesLoaded.addEventListener(() => { off(); res(); }); }), wait(snapProfile.current ? 2500 : 9000)]);
          offP();
        }
        if (destroyed || v.isDestroyed()) return;
        const cached = snapProfile.current;
        if (cached?.s.length) {
          prof.s = cached.s; prof.h = cached.h; drive.h = prof.h[0];
          drive.s = 0; drive.stopped = false; drive.last = performance.now(); drive.startAt = performance.now();
          drive.ready = true;
          setLoad(null);
          return;
        }
        setLoad({ step: "alturas", pct: 0 });
        const idx: number[] = [];
        for (let i = 0; i < path.pts.length; i += 5) idx.push(i);
        if (idx[idx.length - 1] !== path.pts.length - 1) idx.push(path.pts.length - 1);
        let hs: (number | undefined)[] = [];
        if (scene.sampleHeightSupported) {
          try {
            const res = await Promise.race([scene.sampleHeightMostDetailed(idx.map((i) => C.Cartographic.fromDegrees(path.pts[i][0], path.pts[i][1])), [...parts, ...envEnts, ...(spray ? [spray] : [])]), wait(7000)]);
            if (res) hs = res.map((c) => (c && Number.isFinite(c.height) ? c.height : undefined));
          } catch (e) {
            console.warn("perfil de alturas", e);
          }
        }
        if (destroyed || v.isDestroyed()) return;
        // sin dato → vecino más cercano; picos (árboles, postes, cables) → mediana local; después promedio móvil
        const known = hs.filter((x): x is number => x !== undefined);
        if (known.length) {
          const fill = idx.map((_, k) => { for (let d = 0; d < idx.length; d++) { const a = hs[k - d], b = hs[k + d]; if (a !== undefined) return a; if (b !== undefined) return b; } return known[0]; });
          const med = fill.map((_, k) => { const w = fill.slice(Math.max(0, k - 4), k + 5).sort((a, b) => a - b); return w[w.length >> 1]; });
          prof.h = med.map((_, k) => { const w = med.slice(Math.max(0, k - 3), k + 4); return w.reduce((a, b) => a + b, 0) / w.length; });
          prof.s = idx.map((i) => path.s[i]);
          (window as unknown as { __surcoProfile: unknown }).__surcoProfile = { lot: data.lot.id, s: prof.s, h: prof.h }; // para armar snapshots de demo
          drive.h = prof.h[0];
        }
        drive.s = 0; drive.stopped = false; drive.last = performance.now(); drive.startAt = performance.now();
        drive.ready = true;
        setLoad(null);
      }
    })();
    return () => { destroyed = true; viewer?.destroy(); };
  }, [data, route, path]);

  const preloading = !data || !route || (povOk && load !== null);
  const d = data?.days[day];
  const maxWater = useMemo(() => Math.max(0, ...(data?.legs.map((l) => l.days[day]?.waterCm ?? 0) ?? [0])), [data, day]);
  const caption = captions.filter((c) => c.dia <= day).at(-1)?.texto;
  const pickup = data?.pickups.find((p) => p.date === d?.date && p.status === "programado");
  const harvest = useMemo(() => (data && d ? harvestInfo(data, day) : null), [data, d, day]);

  if (compact)
    return (
      <div className="relative h-full w-full overflow-hidden bg-[#0b0f0c] text-[#F4F7F2]">
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/cesium/Widgets/widgets.css" />
        <div ref={el} className="absolute inset-0" />
        {tele && d && (
          <div className="absolute inset-x-3 top-3 flex items-center gap-3">
            <div className={`hud flex min-w-0 items-center gap-3 rounded-full px-4 py-2 ${tele.phase === "detenido" ? "ring-2 ring-[#E0433F]" : ""}`}>
              <span className="font-mono text-[17px] font-bold tabular-nums">{tele.speedKmh}<span className="ml-1 text-[10px] text-white/55">km/h</span></span>
              <span className="h-5 w-px bg-white/15" />
              <span className="truncate text-[13px] font-bold">{phaseText(tele)}</span>
              <span className="shrink-0 font-mono text-[11px] text-white/60">{n1(tele.km)}/{n1(tele.totalKm)} km</span>
            </div>
            <div className="hud ml-auto flex shrink-0 items-center gap-0.5 rounded-full p-1 text-[12px] font-bold">
              {[0.5, 1, 2].map((x) => (
                <button key={x} onClick={() => setSpeed(x)} aria-label={`Velocidad ${x}x`} className={`rounded-full px-2.5 py-1 ${speed === x ? "bg-[#3CCB4E] text-[#0A0D0A]" : "text-white/75"}`}>{x === 0.5 ? "½" : x}×</button>
              ))}
              <button onClick={() => { live.current.restart++; }} aria-label="Repetir recorrido" className="rounded-full px-2.5 py-1 text-white/85 hover:bg-white/10">↺</button>
              {onExpand && <button onClick={onExpand} aria-label="Agrandar" title="Agrandar" className="rounded-full px-2.5 py-1 text-white/85 hover:bg-white/10">⤢</button>}
              {onClose && <button onClick={onClose} aria-label="Cerrar" title="Cerrar" className="rounded-full px-2.5 py-1 text-white/85 hover:bg-white/10">✕</button>}
            </div>
          </div>
        )}
        {d && (
          <div className="hud absolute bottom-3 left-3 flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px]">
            <span className="h-2 w-2 rounded-full" style={{ background: COLOR[d.status] }} />
            <b>{fmtDay(d.date)}</b>
            <span className="text-white/70">{Math.round(d.rainMm)} mm{d.windKmh != null ? ` · viento ${Math.round(d.windKmh)} km/h` : ""}{maxWater ? ` · ${maxWater.toFixed(0)} cm de agua` : ""}</span>
          </div>
        )}
        {env && <EnvLegend env={env} />}
        {/* fundido al cambiar de día: el camión vuelve al inicio sin verse el salto */}
        {!preloading && <div key={day} aria-hidden className="pointer-events-none absolute inset-0 bg-[#0b0f0c] animate-[surco-fade_0.7s_ease-out_forwards]" />}
        {preloading && <Preloader load={load} hasData={!!data} />}
        {data && !povOk && route && <div className="absolute inset-0 grid place-items-center text-[13px] text-white/60">Sin trayecto para este lote</div>}
      </div>
    );

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#0b0f0c] text-[#F4F7F2]">
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/cesium/Widgets/widgets.css" />
      <div ref={el} className="absolute inset-0" />
      {(view === "pov" || !data) && preloading && <Preloader load={load} hasData={!!data} />}

      {data && d && !(view === "pov" && preloading) && (
        <>
          <div className="absolute left-6 top-6 flex items-center gap-3">
            <div className="hud px-5 py-3">
              <p className="hud-label text-[#3CCB4E]">{view === "pov" ? "POV camión" : "Vista dron"} · {data.producer.farm} · {data.lot.name}</p>
              <p className="text-[17px] font-bold tracking-tight">{fmtDay(d.date)} — {d.status === "ok" ? "el camino está transitable" : d.status === "riesgo" ? "camino en riesgo: barro" : d.status === "cortado" ? "el camino de tierra está cortado" : "el camino queda bajo agua"}</p>
            </div>
            <div className="hud flex items-center gap-2 rounded-full px-4 py-2 text-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF6B1A] shadow-[0_0_10px_#FF6B1A]" />
              <span className="hud-label text-white/70">El Niño</span>
              <b className="font-mono">+{data.enso.oni?.toFixed(2)}</b>
              <span className="text-white/45">NOAA · {data.enso.season}</span>
            </div>
          </div>

          <div className="absolute right-6 top-6 flex gap-2">
            <div className="hud flex gap-1 rounded-full p-1">
              {(["pov", "drone"] as const).map((m) => (
                <button key={m} disabled={m === "pov" && !povOk} onClick={() => setMode(m)}
                  className={`rounded-full px-4 py-2 text-sm font-bold disabled:opacity-40 ${view === m ? "bg-[#3CCB4E] text-[#0A0D0A]" : "text-white/75"}`}>
                  {m === "pov" ? "POV camión" : "Vista dron"}
                </button>
              ))}
            </div>
          </div>

          {/* clima del día */}
          <div className="hud absolute left-6 top-[104px] w-[250px] space-y-3 p-5">
            <p className="hud-label text-white/55">Clima en el lote</p>
            <Stat label="Lluvia del día" value={`${d.rainMm.toFixed(0)} mm`} color="#6FB7FF" sub={d.rainMm >= 25 ? "tormenta fuerte" : d.rainMm >= 5 ? "lluvia" : "seco"} />
            {d.tMax != null && <Stat label="Temperatura" value={`${Math.round(d.tMin ?? 0)}° / ${Math.round(d.tMax)}°`} />}
            {d.windKmh != null && <Stat label="Viento" value={`${Math.round(d.windKmh)} km/h`} sub={d.gustKmh ? `ráfagas ${Math.round(d.gustKmh)} km/h` : undefined} />}
            {d.humidity != null && <Stat label="Humedad" value={`${Math.round(d.humidity)} %`} color={d.humidity >= 85 ? "#E89B00" : undefined} />}
            {d.soil != null && <Stat label="Suelo (0–7 cm)" value={d.soil >= 0.42 ? "Saturado" : d.soil >= 0.32 ? "Húmedo" : "Firme"} sub={`${Math.round(d.soil * 100)} % de agua`} color={d.soil >= 0.42 ? "#6FB7FF" : undefined} />}
            <p className="pt-1 text-[11px] text-white/45">Caminos: OpenStreetMap</p>
          </div>

          {/* camino + cosecha */}
          <div className="hud absolute right-6 top-24 w-[280px] space-y-3 p-5">
            <p className="hud-label text-white/55">Camino</p>
            <Stat label="Acceso de tierra" value={LABEL[d.status]} color={COLOR[d.status]} sub={`${maxWater.toFixed(0)} cm de agua en el peor tramo`} />
            <Stat label="Retiro del día" value={pickup ? `${pickup.truckIds.length} camiones · ${pickup.from}–${pickup.to}` : "—"} sub={pickup ? `${pickup.tonnes} t → ${pickup.destinationName}` : undefined} />
            {harvest && (
              <div className="space-y-3 border-t border-white/10 pt-3">
                <p className="hud-label text-white/55">Cosecha · {data.lot.crop} · {data.lot.hectares} ha</p>
                <div>
                  <div className="flex items-baseline justify-between">
                    <p className="text-[17px] font-bold tracking-tight">{harvest.pct}% retirado</p>
                    <p className="font-mono text-[12px] text-white/60">{harvest.retired.toLocaleString("es-AR")} / {data.lot.tonnes.toLocaleString("es-AR")} t</p>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#3CCB4E]" style={{ width: `${harvest.pct}%` }} /></div>
                </div>
                <Stat label="En el campo" value={harvest.phase === "madurando" ? "Sin cosechar" : `${harvest.inField.toLocaleString("es-AR")} t`} color={harvest.inField && harvest.phase !== "madurando" && blocked(d.status) ? "#E89B00" : undefined} sub={harvest.phase === "madurando" ? `lista desde el ${fmtDay(data.lot.harvestReady!)}` : undefined} />
                <Stat label="Calidad del grano" value={harvest.quality} color={harvest.qColor} sub={harvest.qSub} />
              </div>
            )}
          </div>

          {/* tablero del camión en POV */}
          {view === "pov" && tele && (
            <div className="absolute bottom-[150px] left-1/2 -translate-x-1/2">
              <div className={`hud flex items-center gap-4 rounded-full px-5 py-2.5 ${tele.phase === "detenido" ? "ring-2 ring-[#E0433F]" : ""}`}>
                <span className="font-mono text-[22px] font-bold tabular-nums">{tele.speedKmh}<span className="ml-1 text-[11px] text-white/55">km/h</span></span>
                <span className="h-6 w-px bg-white/15" />
                <span className="text-[14px] font-bold">{phaseText(tele)}</span>
                <span className="font-mono text-[12px] text-white/60">{n1(tele.km)} / {n1(tele.totalKm)} km{tele.toCutKm != null && tele.phase !== "detenido" ? ` · corte a ${n1(tele.toCutKm)} km` : ""}</span>
                <button onClick={() => { live.current.restart++; }} className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold hover:bg-white/20">↺ Repetir</button>
              </div>
            </div>
          )}

          <div className="hud absolute inset-x-6 bottom-6 space-y-3 px-5 py-4">
            <div className="flex items-end gap-4">
              <button aria-label={playing ? "Pausar" : "Reproducir"} onClick={() => { if (day >= data.days.length - 1) setDay(0); setPlaying(!playing); }}
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#3CCB4E] text-xl text-[#0A0D0A]">{playing ? "❚❚" : "▶"}</button>
              <div className="flex flex-1 items-end justify-between gap-1">
                {data.days.map((x, i) => (
                  <button key={x.date} onClick={() => { setPlaying(false); setDay(i); }}
                    className={`flex flex-1 flex-col items-center gap-1.5 rounded-xl py-1.5 ${i === day ? "bg-white/10" : ""}`}>
                    <span className="block w-7 rounded" style={{ height: Math.max(3, x.rainMm * 1.1), background: x.rainMm >= 30 ? "#6FB7FF" : "rgba(255,255,255,.3)" }} />
                    <span className="h-1 w-6 rounded-full" style={{ background: COLOR[x.status] }} />
                    <span className={`font-mono text-[11px] ${i === day ? "text-[#3CCB4E]" : "text-white/60"}`}>{x.date.slice(8)}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[15px] text-white/90">⚠︎ {caption ?? "Tocá play para ver cómo evoluciona el acceso al lote día por día."}</p>
          </div>
        </>
      )}
    </div>
  );
}

/** tapa la escena hasta que el camión está listo para andar: sin saltos ni tirones al montar */
function Preloader({ load, hasData }: { load: { step: "terreno" | "alturas"; pct: number } | null; hasData: boolean }) {
  const label = !hasData ? "Cargando datos del lote" : load?.step === "alturas" ? "Midiendo el perfil del camino" : "Cargando el terreno 3D";
  const pct = !hasData ? 5 : load?.step === "alturas" ? 92 : 10 + Math.round((load?.pct ?? 0) * 0.78);
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-[#0b0f0c]" role="status" aria-live="polite">
      <div className="flex w-[min(320px,80%)] flex-col items-center gap-4 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/isotipo.svg" alt="" width={44} height={44} className="animate-pulse" />
        <div className="w-full">
          <p className="text-[14px] font-bold">{label}…</p>
          <p className="mt-1 text-[12px] text-white/55">El camión sale cuando el camino real está listo.</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-[#3CCB4E] transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** qué elementos del entorno se ven ese día (charcos, baches, etc.), derivados de la lámina de agua y la lluvia */
function EnvLegend({ env }: { env: EnvInfo }) {
  const items = [
    env.puddles > 0 && ["#7D8A8E", `${env.puddles} charcos`],
    env.potholes > 0 && ["#2A231A", `${env.potholes} baches con agua`],
    env.ruts && ["#5A4330", "huellas de barro"],
    env.ponds > 0 && ["#5E7480", "agua en los lotes"],
    env.silos > 0 && ["#EDEDE6", `${env.silos} silo bolsa`],
    env.barrier && ["#E0433F", "corte de camino"],
  ].filter(Boolean) as [string, string][];
  if (!items.length) return null;
  return (
    <div className="hud absolute bottom-3 right-3 flex max-w-[60%] flex-wrap justify-end gap-x-3 gap-y-1 rounded-2xl px-3 py-1.5 text-[11px]">
      {items.map(([c, t]) => <span key={t} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{t}</span>)}
    </div>
  );
}

function phaseText(t: Tele) {
  if (t.phase === "asfalto") return "Por asfalto hacia el empalme";
  if (t.phase === "tierra") return t.status === "riesgo" ? "Camino de tierra con barro · despacio" : "Camino de tierra · transitable";
  if (t.phase === "detenido") return `Frena: tramo ${t.cutWaterCm >= 10 ? "bajo agua" : "cortado"} adelante`;
  return "Llegó al lote · carga";
}

/** cosecha al día `i`: retiros programados acumulados, grano que queda en el campo y riesgo de calidad por lluvia */
function harvestInfo(data: SimData, i: number) {
  const d = data.days[i];
  const ready = data.lot.harvestReady ?? data.days[0].date;
  const retired = Math.min(data.lot.tonnes, data.pickups.filter((p) => p.status === "programado" && p.date <= d.date).reduce((a, p) => a + p.tonnes, 0));
  const inField = data.lot.tonnes - retired;
  const pct = Math.round((retired / data.lot.tonnes) * 100);
  if (d.date < ready) return { retired, inField, pct, phase: "madurando" as const, quality: "Madurando", qColor: undefined, qSub: "todavía no se cosecha" };
  // días de lluvia con grano todavía en el campo desde que está listo
  const wet = data.days.slice(0, i + 1).filter((x) => x.date >= ready && x.rainMm >= 5).length;
  if (!inField) return { retired, inField, pct, phase: "fuera" as const, quality: "Todo retirado", qColor: "#3CCB4E", qSub: "el grano salió antes de la lluvia" };
  if (wet >= 3) return { retired, inField, pct, phase: "campo" as const, quality: "Riesgo de brotado", qColor: "#E0433F", qSub: `${wet} días de lluvia con grano en el campo` };
  if (wet >= 1 || (d.humidity ?? 0) >= 85) return { retired, inField, pct, phase: "campo" as const, quality: "Grano húmedo", qColor: "#E89B00", qSub: "secar o embolsar en loma" };
  return { retired, inField, pct, phase: "campo" as const, quality: "Seco · listo para cargar", qColor: "#3CCB4E", qSub: undefined };
}

function Stat({ label, value, color, sub }: { label: string; value: string; color?: string; sub?: string }) {
  return (
    <div>
      <p className="hud-label text-white/55">{label}</p>
      <p className="text-[17px] font-bold tracking-tight" style={{ color }}>{value}</p>
      {sub && <p className="text-[12px] text-white/55">{sub}</p>}
    </div>
  );
}
