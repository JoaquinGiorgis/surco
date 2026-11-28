// Contratos de datos de Surco (lado transportista + productor).
// Fuente de verdad: Postgres/PostGIS en Neon (db/schema.sql). La UI consume estos tipos.

export type Surface = "tierra" | "ripio" | "asfalto";
export type RoadStatus = "ok" | "riesgo" | "cortado" | "anegado";
export type Scenario = "base" | "nino";
export type LngLat = [number, number];

export interface RoadSegment {
  id: number; // OSM way id
  name: string | null;
  surface: Surface;
  lengthKm: number;
  coords: LngLat[];
}

/** Estado de un tramo para un día y escenario (salida del motor de transitabilidad). */
export interface RoadDayStatus {
  roadId: number;
  date: string; // YYYY-MM-DD
  status: RoadStatus;
  rainMm: number;
  waterCm: number;
}

export interface Place {
  id: string;
  name: string;
  kind: "pueblo" | "acopio" | "puerto" | "base";
  lngLat: LngLat;
  meta?: Record<string, unknown>;
}

export interface Truck {
  id: string;
  plate: string;
  driver: string;
  capacityT: number;
}

export interface Lot {
  id: string;
  clientId: string;
  name: string;
  crop: "trigo" | "soja" | "maiz" | "girasol";
  cropSource: "inta" | "satellite" | "manual";
  cropConfidence: number | null;
  hectares: number;
  yieldTHa: number;
  tonnes: number;
  harvestReady: string | null;
  accessRoadIds: number[];
  accessKm: number;
  dirtKm: number;
  ring: LngLat[];
}

export interface Client {
  id: string;
  producer: string;
  farm: string;
  phone: string | null;
  token: string;
  lots: Lot[];
}

/** Estado del acceso de un lote día por día (peor tramo del camino al asfalto). */
export interface AccessDay {
  date: string;
  status: RoadStatus;
  rainMm: number;
  rainNinoMm: number;
}

export interface Pickup {
  id: string;
  lotId: string;
  clientId: string;
  truckIds: string[];
  date: string;
  from: string; // HH:MM
  to: string;
  tonnes: number;
  destinationId: string;
  destinationName: string;
  status: "programado" | "en_camino" | "cargando" | "a_puerto" | "descargado" | "en_riesgo";
  movedByNino: boolean;
  reason: string | null;
}

export interface ScheduleSummary {
  tonnesAtRisk: number;
  usdAtStake: number;
  movedPickups: number;
  cutRoadsKm: number;
  criticalDate: string | null; // primer día con cortes masivos
}

export interface Fleet {
  carrier: { id: string; name: string; phone: string | null; base: Place };
  trucks: Truck[];
  clients: Client[];
  places: Place[];
}
