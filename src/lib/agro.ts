import type { CropId, Field, ImpactDay, Market, WeatherDay } from "./types";

/**
 * Supuestos agronómicos y económicos para zona núcleo (Rosario / sur de Santa Fe).
 * Fuente: BCR/GEA márgenes zona núcleo campaña 2026/27 (julio 2026), campo propio, costos directos.
 * Girasol: estimado. Actualizar si BCR publica nuevos márgenes.
 */
export const CROPS: Record<
  CropId,
  { label: string; yieldTHa: number; costUsdHa: number; color: string; waterTolerance: number; cycleDays: number }
> = {
  soja: { label: "Soja 1ra", yieldTHa: 4.0, costUsdHa: 735, color: "#7fb800", waterTolerance: 1.0, cycleDays: 140 },
  maiz: { label: "Maíz 1ra", yieldTHa: 10.0, costUsdHa: 1244, color: "#e0b400", waterTolerance: 0.8, cycleDays: 150 },
  trigo: { label: "Trigo", yieldTHa: 4.0, costUsdHa: 697, color: "#d9a441", waterTolerance: 1.1, cycleDays: 170 },
  girasol: { label: "Girasol", yieldTHa: 2.4, costUsdHa: 450, color: "#f5c400", waterTolerance: 0.7, cycleDays: 130 },
};

/** Precios de referencia (USD/t) si falla la fuente en vivo */
export const FALLBACK_PRICES: Record<CropId, number> = { soja: 339, maiz: 193, trigo: 218, girasol: 330 };

/** Lote demo: zona núcleo, entre Rosario y Casilda */
export const DEMO_FIELD: Field = {
  id: "demo",
  name: "La Esperanza · Lote 4",
  ring: [
    [-60.9235, -33.0612],
    [-60.9038, -33.0598],
    [-60.9021, -33.0745],
    [-60.9219, -33.0761],
  ],
  hectares: 0, // se calcula con turf al cargar
  crop: "soja",
  cropSource: "mock",
  cropConfidence: 0.82,
  daysSinceSowing: 35,
};

/**
 * Amplificador de lluvia por El Niño en la región pampeana (primavera-verano).
 * Con ONI fuerte las anomalías de lluvia en zona núcleo son típicamente +20–40%.
 */
export function ninoRainFactor(oni: number): number {
  if (oni <= 0.5) return 1;
  return 1 + Math.min(0.45, 0.16 * oni);
}

/** Sensibilidad por estadio: implantación y floración/llenado son más sensibles */
function stageSensitivity(crop: CropId, daysSinceSowing: number): number {
  const p = daysSinceSowing / CROPS[crop].cycleDays;
  if (p < 0.15) return 1.3; // implantación: el anegamiento mata plántulas
  if (p < 0.45) return 0.8; // vegetativo
  if (p < 0.8) return 1.4; // floración / llenado
  return 1.0; // madurez: problema es piso para cosechar
}

/**
 * Modelo de impacto día a día. Determinístico y simple a propósito:
 * es lo que alimenta el timelapse y lo que Claude explica.
 */
export function simulateImpact(
  field: Field,
  weather: WeatherDay[],
  market: Market,
  opts: { useNino: boolean; mitigated?: boolean },
): ImpactDay[] {
  const crop = CROPS[field.crop];
  const price = market.prices[field.crop];
  const potentialUsd = field.hectares * crop.yieldTHa * price;
  let water = 0; // cm de agua en superficie
  let health = 1;
  let lodging = 0;
  const out: ImpactDay[] = [];

  weather.forEach((w, i) => {
    const rain = opts.useNino ? w.precipNinoMm : w.precipMm;
    const events: string[] = [];
    // Balance de agua superficial: suelo saturado (>0.38) no infiltra
    const infiltration = w.soilMoisture > 0.38 ? 8 : 25; // mm/día
    const drainage = opts.mitigated ? 12 : 4; // mm/día, canales/drenaje
    const excess = Math.max(0, rain - infiltration);
    water = Math.max(0, water + excess / 10 - (drainage + w.et0Mm) / 10);
    if (rain >= 50) events.push(`Tormenta fuerte: ${Math.round(rain)} mm`);
    if (water > 3) events.push(`Anegamiento: ${water.toFixed(1)} cm de agua`);

    const sens = stageSensitivity(field.crop, field.daysSinceSowing + i);
    const waterStress = water > 2 ? (0.035 * (water - 2) * sens) / crop.waterTolerance : 0;
    const windStress = w.gustKmh > 70 ? 0.01 * (w.gustKmh - 70) * sens : 0;
    if (w.gustKmh > 70) {
      lodging = Math.min(60, lodging + (w.gustKmh - 70) * 0.6);
      events.push(`Ráfagas de ${Math.round(w.gustKmh)} km/h: vuelco`);
    }
    const heatStress = w.tMax > 35 ? 0.01 * (w.tMax - 35) * sens : 0;
    if (w.tMax > 35) events.push(`Golpe de calor: ${Math.round(w.tMax)}°C`);
    const recovery = water < 0.5 && health < 1 ? 0.004 : 0;
    health = Math.max(0, Math.min(1, health - waterStress - windStress - heatStress + recovery));

    const yieldLossPct = Math.round((1 - health) * 100 + lodging * 0.3);
    const lossUsd = Math.round((potentialUsd * Math.min(100, yieldLossPct)) / 100);
    out.push({ date: w.date, day: i, health, waterCm: water, lodging, yieldLossPct, lossUsd, avoidableUsd: 0, events });
  });

  if (!opts.mitigated) {
    const mitigated = simulateImpact(field, weather, market, { ...opts, mitigated: true });
    out.forEach((d, i) => (d.avoidableUsd = Math.max(0, d.lossUsd - mitigated[i].lossUsd)));
  }
  return out;
}

export function marginUsd(field: Field, market: Market, yieldLossPct = 0) {
  const c = CROPS[field.crop];
  const income = field.hectares * c.yieldTHa * (1 - yieldLossPct / 100) * market.prices[field.crop];
  const cost = field.hectares * c.costUsdHa;
  return { income: Math.round(income), cost: Math.round(cost), margin: Math.round(income - cost) };
}
