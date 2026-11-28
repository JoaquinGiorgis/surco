// Motor de transitabilidad de caminos rurales.
// Sin imports con alias: lo usan tanto las API routes como scripts/refresh.mts (node --experimental-strip-types).
import type { RoadStatus, Surface } from "./logistics";

export interface WeatherDayInput {
  date: string;
  rainMm: number;
  et0Mm: number;
  soilMoisture: number; // m³/m³ capa superficial
}

export interface RoadDayOut {
  date: string;
  status: RoadStatus;
  rainMm: number;
  waterCm: number;
}

/**
 * Amplificador de lluvia por El Niño para la región núcleo en primavera-verano.
 * GEA/BCR proyecta +70% nov / +90% dic con El Niño fuerte; acotamos a +45% sobre el pronóstico
 * determinístico (que ya incorpora parte de la señal).
 */
export function ninoRainFactor(oni: number): number {
  if (oni <= 0.5) return 1;
  return 1 + Math.min(0.45, 0.16 * oni);
}

/**
 * Umbrales por superficie (mm). Base empírica: "con lluvias de más de 30 mm diarios los caminos
 * rurales pampeanos se vuelven inutilizables" (Bichos de Campo / BCR). Ripio aguanta ~2x.
 */
const T = {
  tierra: { risk: 12, cut: 30, wetRisk: 22, wetCut: 42, flood: 75, recovery: 3 },
  ripio: { risk: 25, cut: 55, wetRisk: 40, wetCut: 75, flood: 120, recovery: 1 },
} as const;

/**
 * Simula día a día el "índice de humedad" W del camino (mm retenidos) y su estado.
 * W se acumula con la lluvia, drena más lento si el suelo ya está saturado y se seca con la ET0.
 * `warmup` son días observados previos (past_days) que sólo inicializan W.
 */
export function roadSeries(surface: Surface, days: WeatherDayInput[], factor = 1, warmup = 0): RoadDayOut[] {
  if (surface === "asfalto") {
    return days.slice(warmup).map((d) => ({ date: d.date, status: "ok", rainMm: round1(d.rainMm * factor), waterCm: 0 }));
  }
  const t = T[surface];
  let W = 0;
  let cooldown = 0;
  const out: RoadDayOut[] = [];
  days.forEach((d, i) => {
    const rain = i < warmup ? d.rainMm : d.rainMm * factor; // lo observado no se amplifica
    const saturated = d.soilMoisture >= 0.36;
    const keep = saturated ? 0.82 : 0.62;
    W = Math.max(0, W * keep + rain - d.et0Mm);

    let status: RoadStatus;
    if (W >= t.flood) {
      status = "anegado";
      cooldown = t.recovery + (saturated ? 2 : 1);
    } else if (rain >= t.cut || W >= t.wetCut) {
      status = "cortado";
      cooldown = t.recovery + (saturated ? 1 : 0);
    } else if (cooldown > 0) {
      cooldown -= 1;
      status = cooldown > 0 ? "cortado" : "riesgo";
    } else if (rain >= t.risk || W >= t.wetRisk) {
      status = "riesgo";
    } else {
      status = "ok";
    }
    if (i >= warmup) {
      out.push({ date: d.date, status, rainMm: round1(rain), waterCm: round1(Math.max(0, (W - t.wetCut) / 4)) });
    }
  });
  return out;
}

const RANK: Record<RoadStatus, number> = { ok: 0, riesgo: 1, cortado: 2, anegado: 3 };
export const worst = (a: RoadStatus, b: RoadStatus): RoadStatus => (RANK[a] >= RANK[b] ? a : b);
export const isBlocked = (s: RoadStatus) => s === "cortado" || s === "anegado";

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
