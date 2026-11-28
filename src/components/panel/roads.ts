// Datos del Panel del día: caminos por día, acceso de cada lote y prioridades.
import type { Client, Lot, Pickup, RoadStatus, Surface } from "@/lib/logistics";
import { isBlocked, worst } from "@/lib/passability";

export interface RoadDay {
  date: string;
  status: RoadStatus;
  rainMm: number;
  waterCm: number;
}
export interface RoadFeature {
  type: "Feature";
  id: number;
  geometry: { type: "LineString"; coordinates: [number, number][] };
  properties: { id: number; name: string | null; surface: Surface; lengthKm: number; days: RoadDay[] };
}
export interface RoadsFC {
  type: "FeatureCollection";
  features: RoadFeature[];
}

export const STATUS_HEX: Record<RoadStatus, string> = { ok: "#1F9D47", riesgo: "#E89B00", cortado: "#E0433F", anegado: "#2F7DF6" };

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const d12 = (iso: string) => new Date(iso + "T12:00:00-03:00");
/** "jue 03" */
export const dayShort = (iso: string) => `${DIAS[d12(iso).getDay()]} ${String(d12(iso).getDate()).padStart(2, "0")}`;
/** "jueves" */
export const dayName = (iso: string) => DIAS_LARGO[d12(iso).getDay()];
export const tons = (n: number) => Math.round(n).toLocaleString("es-AR");

/**
 * GeoJSON liviano para MapLibre: el estado de cada día va como propiedad plana s0…s15 (y `sw`, el peor de los 16),
 * así cambiar de día es sólo cambiar la expresión de color, sin volver a cargar datos.
 */
export function toMapData(fc: RoadsFC) {
  return {
    type: "FeatureCollection" as const,
    features: fc.features.map((f) => {
      const props: Record<string, string | number | null> = { id: f.id, name: f.properties.name, surface: f.properties.surface };
      f.properties.days.forEach((d, i) => (props[`s${i}`] = d.status));
      props.sw = f.properties.days.reduce<RoadStatus>((a, d) => worst(a, d.status), "ok");
      return { type: "Feature" as const, id: f.id, geometry: f.geometry, properties: props };
    }),
  };
}

export interface LotRow {
  lot: Lot;
  client: Client;
  /** peor estado del camino de acceso, por día */
  access: RoadStatus[];
  cutIdx: number | null;
  reopenIdx: number | null;
  centroid: [number, number];
}

export function lotRows(clients: Client[], roadsById: Map<number, RoadFeature>, nDays: number): LotRow[] {
  return clients.flatMap((client) =>
    client.lots.map((lot) => {
      const access = Array.from({ length: nDays }, (_, i) =>
        lot.accessRoadIds.reduce<RoadStatus>((a, id) => worst(a, roadsById.get(id)?.properties.days[i]?.status ?? "ok"), "ok"),
      );
      const cut = access.findIndex(isBlocked);
      const reopen = cut >= 0 ? access.findIndex((s, i) => i > cut && !isBlocked(s)) : -1;
      const n = lot.ring.length;
      const centroid: [number, number] = [lot.ring.reduce((a, p) => a + p[0], 0) / n, lot.ring.reduce((a, p) => a + p[1], 0) / n];
      return { lot, client, access, cutIdx: cut >= 0 ? cut : null, reopenIdx: reopen >= 0 ? reopen : null, centroid };
    }),
  );
}

/** Lotes que pierden el acceso, del corte más próximo al más lejano (desempate: más toneladas primero). */
export function priorities(rows: LotRow[]) {
  return rows.filter((r) => r.cutIdx !== null).sort((a, b) => a.cutIdx! - b.cutIdx! || b.lot.tonnes - a.lot.tonnes);
}

/** Primer retiro programado del lote (o el retiro en riesgo si la flota no llega). */
export function nextPickup(pickups: Pickup[], lotId: string) {
  const mine = pickups.filter((p) => p.lotId === lotId).sort((a, b) => a.date.localeCompare(b.date));
  return mine.find((p) => p.status !== "en_riesgo") ?? mine[0] ?? null;
}

/** Estado de "tu red" por día: el peor acceso entre tus lotes y la lluvia máxima sobre esos caminos. */
export function networkDays(rows: LotRow[], roadsById: Map<number, RoadFeature>, dates: string[]) {
  const accessIds = new Set(rows.flatMap((r) => r.lot.accessRoadIds));
  return dates.map((date, i) => {
    let rain = 0;
    accessIds.forEach((id) => (rain = Math.max(rain, roadsById.get(id)?.properties.days[i]?.rainMm ?? 0)));
    return { date, rainMm: rain, status: rows.reduce<RoadStatus>((a, r) => worst(a, r.access[i] ?? "ok"), "ok") };
  });
}

/** Tramo de corte que contiene el día `i` (o el próximo después de `i`): [inicio, reapertura]. */
export function cutWindow(days: RoadDay[], i: number) {
  let start = -1;
  if (isBlocked(days[i]?.status ?? "ok")) {
    start = i;
    while (start > 0 && isBlocked(days[start - 1].status)) start--;
  } else {
    start = days.findIndex((d, k) => k > i && isBlocked(d.status));
  }
  if (start < 0) return null;
  const reopen = days.findIndex((d, k) => k > start && !isBlocked(d.status));
  return { start, reopen: reopen >= 0 ? reopen : null, days: (reopen >= 0 ? reopen : days.length) - start };
}
