import { NextRequest, NextResponse } from "next/server";
import { fromUrl } from "geotiff";

/**
 * Detección de cultivo del lote (issue #6) con Sentinel-2 L2A.
 *   1. STAC de Element84 Earth Search (sin auth): escenas de los últimos 120 días con <30 % de nubes.
 *   2. Para hasta 4 fechas leemos sólo la ventana del lote de las COG red (B04) y nir (B08) → NDVI mediano.
 *   3. Reglas de fenología para fines de noviembre en la Pampa:
 *      trigo = pico de NDVI en sep–oct y hoy en caída (senescente, <0.45);
 *      soja/maíz = hoy bajo (<0.3, recién sembrado o emergiendo);
 *      si no, pastura/otro.
 * Cualquier falla o si tarda más de ~9 s → respuesta mock (source "mock").
 */

export const maxDuration = 15;

type Ring = [number, number][];
type Point = { date: string; ndvi: number };

const STAC = "https://earth-search.aws.element84.com/v1/search";
const BUDGET_MS = 9500; // corte duro: aborta todo y cae al mock
const SCENES_MS = 7500; // a los 7,5 s nos quedamos con las fechas que ya llegaron
const MAX_DATES = 4; // 8 COGs en paralelo: el cuello es el ancho de banda a S3 us-west-2
const cache = new Map<string, object>();

const mock = (ring: unknown) => ({
  crop: "soja",
  confidence: 0.82,
  source: "mock",
  ndvi: [0.21, 0.24, 0.3, 0.38, 0.47, 0.55],
  ringPoints: Array.isArray(ring) ? ring.length : 0,
});

export async function POST(req: NextRequest) {
  let ring: unknown;
  try {
    ({ ring } = await req.json());
  } catch {
    return NextResponse.json(mock(null));
  }
  if (!isRing(ring)) return NextResponse.json(mock(ring));
  const key = ring.map((p) => p.map((n) => n.toFixed(5)).join(",")).join(";");
  const hit = cache.get(key);
  if (hit) return NextResponse.json(hit);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BUDGET_MS);
  try {
    const series = await ndviSeries(ring, ctrl.signal);
    if (series.length < 2) throw new Error("serie NDVI insuficiente");
    const body = { ...classify(series), source: "sentinel-2", ndvi: series, ringPoints: ring.length };
    cache.set(key, body);
    return NextResponse.json(body);
  } catch (e) {
    console.warn("[crop] fallback a mock:", e instanceof Error ? e.message : e);
    return NextResponse.json(mock(ring));
  } finally {
    clearTimeout(timer);
  }
}

function isRing(r: unknown): r is Ring {
  return Array.isArray(r) && r.length >= 3 && r.every((p) => Array.isArray(p) && p.length >= 2 && p.every((n) => typeof n === "number" && Number.isFinite(n)));
}

// ───────── STAC + COG ─────────

interface StacItem {
  id: string;
  properties: { datetime: string; "proj:epsg"?: number; "proj:code"?: string };
  assets: Record<string, { href: string }>;
}

async function ndviSeries(ring: Ring, signal: AbortSignal): Promise<Point[]> {
  const t0 = Date.now();
  const closed: Ring = ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1] ? ring : [...ring, ring[0]];
  const now = new Date();
  const from = new Date(now.getTime() - 120 * 86400e3);
  const res = await fetch(STAC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      collections: ["sentinel-2-c1-l2a"],
      intersects: { type: "Polygon", coordinates: [closed] },
      datetime: `${from.toISOString()}/${now.toISOString()}`,
      query: { "eo:cloud_cover": { lt: 30 } },
      limit: 12,
      sortby: [{ field: "properties.datetime", direction: "desc" }],
    }),
    signal,
  });
  if (!res.ok) throw new Error(`STAC ${res.status}`);
  const { features = [] } = (await res.json()) as { features?: StacItem[] };

  // una escena por fecha (puede haber tiles solapados), y espaciadas en el tiempo
  const byDay = new Map<string, StacItem>();
  for (const f of features) {
    const day = f.properties.datetime.slice(0, 10);
    if (!byDay.has(day) && f.assets.red && f.assets.nir) byDay.set(day, f);
  }
  const picked = spread([...byDay.values()], MAX_DATES);

  const late = new Promise<null>((ok) => setTimeout(() => ok(null), Math.max(1000, SCENES_MS - (Date.now() - t0))));
  const results = await Promise.allSettled(picked.map((it) => Promise.race([sceneNdvi(it, closed, signal), late])));
  return results
    .map((r, i) => (r.status === "fulfilled" && r.value !== null ? { date: picked[i].properties.datetime.slice(0, 10), ndvi: round(r.value) } : null))
    .filter((p): p is Point => p !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Elige n escenas repartidas entre la más nueva y la más vieja (vienen ordenadas desc). */
function spread<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(items[Math.round((i * (items.length - 1)) / (n - 1))]);
  return [...new Set(out)];
}

async function sceneNdvi(it: StacItem, ring: Ring, signal: AbortSignal): Promise<number | null> {
  const epsg = it.properties["proj:epsg"] ?? Number(it.properties["proj:code"]?.split(":")[1]);
  if (!epsg || !((epsg > 32600 && epsg <= 32660) || (epsg > 32700 && epsg <= 32760))) return null;
  const zone = epsg % 100;
  const south = epsg > 32700;
  const utm = ring.map(([lng, lat]) => toUtm(lng, lat, zone, south));

  const [red, nir] = await Promise.all([readWindow(it.assets.red.href, utm, signal), readWindow(it.assets.nir.href, utm, signal)]);
  if (!red || !nir || red.width !== nir.width || red.height !== nir.height) return null;

  const vals: number[] = [];
  for (let y = 0; y < red.height; y++) {
    for (let x = 0; x < red.width; x++) {
      const i = y * red.width + x;
      const r = red.data[i], n = nir.data[i];
      if (!r || !n) continue; // nodata = 0
      // centro del píxel en UTM, dentro del lote
      const px = red.x0 + (red.col0 + x + 0.5) * red.res;
      const py = red.y0 - (red.row0 + y + 0.5) * red.res;
      if (!inside(px, py, utm)) continue;
      // L2A colección 1: reflectancia = DN·1e-4 − 0.1
      const rr = r * 1e-4 - 0.1, nn = n * 1e-4 - 0.1;
      if (nn + rr <= 0) continue;
      vals.push((nn - rr) / (nn + rr));
    }
  }
  if (vals.length < 8) return null;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)];
}

/**
 * Lee sólo la ventana del lote. Usa el overview más grueso que todavía deje ≥800 píxeles en el bbox:
 * los tiles nativos de 10 m pesan ~2 MB y desde S3 us-west-2 tardan segundos; a 40 m sobra para un lote.
 */
async function readWindow(href: string, utm: [number, number][], signal: AbortSignal) {
  const tiff = await fromUrl(href, {}, signal);
  const full = await tiff.getImage(0);
  const [x0, y0] = full.getOrigin();
  const [fullRes] = full.getResolution();
  const xs = utm.map((p) => p[0]), ys = utm.map((p) => p[1]);
  const bboxM2 = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  const count = await tiff.getImageCount();
  // nunca nativo (10 m): mínimo el overview de 20 m, que alcanza hasta para lotes de ~10 ha
  let level = Math.min(1, count - 1);
  for (let l = 2; l < count; l++) if (bboxM2 / (fullRes * 2 ** l) ** 2 >= 800) level = l;
  const img = level ? await tiff.getImage(level) : full;
  const res = fullRes * (full.getWidth() / img.getWidth());

  const col0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / res));
  const col1 = Math.min(img.getWidth(), Math.ceil((Math.max(...xs) - x0) / res));
  const row0 = Math.max(0, Math.floor((y0 - Math.max(...ys)) / res));
  const row1 = Math.min(img.getHeight(), Math.ceil((y0 - Math.min(...ys)) / res));
  if (col1 <= col0 || row1 <= row0) return null;
  const rasters = await img.readRasters({ window: [col0, row0, col1, row1], samples: [0], interleave: true, signal });
  return { data: rasters as unknown as ArrayLike<number>, width: col1 - col0, height: row1 - row0, col0, row0, x0, y0, res };
}

function inside(x: number, y: number, poly: [number, number][]) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

/** WGS84 → UTM (Transverse Mercator, serie de Snyder). Precisión sub-métrica en la zona. */
function toUtm(lng: number, lat: number, zone: number, south: boolean): [number, number] {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const φ = (lat * Math.PI) / 180;
  const λ0 = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const λ = (lng * Math.PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2);
  const T = Math.tan(φ) ** 2;
  const C = ep2 * Math.cos(φ) ** 2;
  const A = Math.cos(φ) * (λ - λ0);
  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * φ -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * φ) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * φ) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * φ));
  const x = k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5) / 120) + 500000;
  let y = k0 * (M + N * Math.tan(φ) * (A ** 2 / 2 + ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24 + ((61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6) / 720));
  if (south) y += 10000000;
  return [x, y];
}

// ───────── fenología ─────────

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function classify(series: Point[]): { crop: "trigo" | "soja" | "maiz" | "pastura/otro"; confidence: number } {
  const now = series.at(-1)!.ndvi;
  const peak = series.reduce((m, p) => (p.ndvi > m.ndvi ? p : m), series[0]);
  const peakMonth = Number(peak.date.slice(5, 7));
  const drop = peak.ndvi - now;

  // Trigo: pico invernal-primaveral (sep–oct, tolera fin de ago) y hoy senescente.
  if (peakMonth >= 8 && peakMonth <= 10 && peak.ndvi >= 0.55 && now < 0.45 && drop > 0.15) {
    const margin = Math.min((0.45 - now) / 0.2, drop / 0.4, (peak.ndvi - 0.55) / 0.25);
    return { crop: "trigo", confidence: round(clamp(0.65 + 0.3 * margin, 0.6, 0.95), 2) };
  }
  // Gruesa (soja/maíz): hoy suelo casi desnudo → recién sembrado o emergiendo.
  if (now < 0.3) {
    const margin = (0.3 - now) / 0.15;
    // Maíz temprano se siembra sep–oct: si ya hay algo de verde a fin de nov, más probable maíz.
    const rising = series.length >= 2 && now - series.at(-2)!.ndvi > 0.05;
    return { crop: rising ? "maiz" : "soja", confidence: round(clamp(0.55 + 0.25 * margin, 0.5, 0.85), 2) };
  }
  // Verde todo el período sin caída fuerte → pastura u otro uso.
  const margin = Math.min((now - 0.3) / 0.2, 1);
  return { crop: "pastura/otro", confidence: round(clamp(0.5 + 0.3 * margin, 0.5, 0.8), 2) };
}
