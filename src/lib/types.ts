// Tipos compartidos de Surco. Si cambiás algo acá, avisá al equipo: lo usan API y UI.

export type CropId = "soja" | "maiz" | "trigo" | "girasol";

/** Anillo exterior del lote: [lng, lat][] (cerrado o no, da igual) */
export type Ring = [number, number][];

export interface Field {
  id: string;
  name: string;
  ring: Ring;
  hectares: number;
  crop: CropId;
  /** de dónde salió el cultivo */
  cropSource: "manual" | "inta" | "satellite" | "mock";
  cropConfidence?: number;
  /** días desde siembra (define el estadio fenológico) */
  daysSinceSowing: number;
}

export interface WeatherDay {
  date: string; // YYYY-MM-DD
  precipMm: number;
  tMax: number;
  tMin: number;
  gustKmh: number;
  et0Mm: number;
  soilMoisture: number; // m³/m³, promedio diario 0–1cm
  /** precipitación con el amplificador del escenario El Niño aplicado */
  precipNinoMm: number;
}

export interface EnsoStatus {
  oni: number;
  season: string; // ej "ASO 2026"
  phase: "nino" | "nina" | "neutral";
  strength: "debil" | "moderado" | "fuerte" | "muy fuerte" | "neutral";
  history: { season: string; oni: number }[];
}

export interface ImpactDay {
  date: string;
  day: number;
  /** 1 = sano, 0 = perdido */
  health: number;
  /** lámina de agua en superficie (cm), alimenta la simulación 3D */
  waterCm: number;
  /** % de plantas volcadas por viento */
  lodging: number;
  yieldLossPct: number;
  /** USD en riesgo acumulados en el lote */
  lossUsd: number;
  /** USD que se evitan si se aplican las acciones preventivas */
  avoidableUsd: number;
  events: string[];
}

export interface Market {
  usdArs: number;
  usdSource: string;
  prices: Record<CropId, number>; // USD/t pizarra Rosario
  pricesSource: string;
}

/** Salida estructurada del agrónomo IA (Claude Opus 5.5) */
export interface Analysis {
  resumen: string;
  nivelRiesgo: "bajo" | "medio" | "alto" | "critico";
  alertas: { titulo: string; detalle: string; dia: number }[];
  /** plan de prevención y gestión frente a El Niño */
  planAccion: {
    accion: string;
    porque: string;
    cuando: "hoy" | "esta_semana" | "antes_del_evento" | "despues_del_evento";
    usdEvitables: number;
  }[];
  /** textos para el timelapse 3D, uno por día clave */
  captions: { dia: number; texto: string }[];
}
