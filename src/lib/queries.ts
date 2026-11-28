// Lecturas de la DB para las API routes (web y app iOS).
import { sql } from "./db";
import type { AccessDay, Client, Fleet, LngLat, Lot, Pickup, Place, RoadStatus, Scenario, Truck } from "./logistics";
import { worst } from "./passability";

type Row = Record<string, unknown>;
const q = (text: string, params: unknown[] = []) => sql.query(text, params) as Promise<Row[]>;
const ring = (geojson: string): LngLat[] => (JSON.parse(geojson).coordinates[0] as LngLat[]).slice(0, -1);

export interface RunSummary {
  at: string;
  oni: number;
  season: string;
  dates: string[];
  scenario: { start: string; label: string; source: string };
  tonnesAtStake: number;
  tonnesAtRisk: number;
  usdAtStake: number;
  movedPickups: number;
  criticalDate: string | null;
  cutRoadsKm: number;
  /** tormenta de prueba sumada al pronóstico real (solo demo) */
  demoStorm?: { date: string; mm: number } | null;
}

export async function lastRun(): Promise<RunSummary | null> {
  const [r] = await q(`SELECT at, summary FROM runs ORDER BY id DESC LIMIT 1`);
  return r ? ({ at: r.at as string, ...(r.summary as object) } as RunSummary) : null;
}

export async function getPlaces(): Promise<Place[]> {
  const rows = await q(`SELECT id, name, kind, meta, ST_X(geom) lng, ST_Y(geom) lat FROM places ORDER BY kind, name`);
  return rows.map((r) => ({ id: r.id as string, name: r.name as string, kind: r.kind as Place["kind"], lngLat: [r.lng as number, r.lat as number], meta: r.meta as Record<string, unknown> }));
}

export async function getLots(clientId?: string): Promise<Lot[]> {
  const rows = await q(
    `SELECT id, client_id, name, crop, crop_source, crop_confidence::float8, hectares::float8, yield_t_ha::float8, tonnes::float8,
            to_char(harvest_ready,'YYYY-MM-DD') harvest_ready, access_road_ids, access_km::float8, dirt_km::float8, ST_AsGeoJSON(geom) geo
     FROM lots ${clientId ? "WHERE client_id = $1" : ""} ORDER BY id`,
    clientId ? [clientId] : [],
  );
  return rows.map((r) => ({
    id: r.id as string, clientId: r.client_id as string, name: r.name as string, crop: r.crop as Lot["crop"],
    cropSource: r.crop_source as Lot["cropSource"], cropConfidence: r.crop_confidence as number | null,
    hectares: r.hectares as number, yieldTHa: r.yield_t_ha as number, tonnes: r.tonnes as number,
    harvestReady: r.harvest_ready as string | null, accessRoadIds: (r.access_road_ids as string[]).map(Number),
    accessKm: r.access_km as number, dirtKm: r.dirt_km as number, ring: ring(r.geo as string),
  }));
}

export async function getFleet(): Promise<Fleet> {
  const [carrier] = await q(`SELECT c.id, c.name, c.phone, c.base_id FROM carriers c LIMIT 1`);
  const [trucks, clients, lots, places] = await Promise.all([
    q(`SELECT id, plate, driver, capacity_t::float8 capacity_t FROM trucks ORDER BY id`),
    q(`SELECT id, producer, farm, phone, token FROM clients ORDER BY id`),
    getLots(),
    getPlaces(),
  ]);
  return {
    carrier: { id: carrier.id as string, name: carrier.name as string, phone: carrier.phone as string | null, base: places.find((p) => p.id === carrier.base_id)! },
    trucks: trucks.map((t) => ({ id: t.id as string, plate: t.plate as string, driver: t.driver as string, capacityT: t.capacity_t as number })) as Truck[],
    clients: clients.map((c) => ({ id: c.id as string, producer: c.producer as string, farm: c.farm as string, phone: c.phone as string | null, token: c.token as string, lots: lots.filter((l) => l.clientId === c.id) })) as Client[],
    places,
  };
}

/** GeoJSON de caminos con el estado del día pedido (o de los 16 días si date no viene). */
export async function getRoadsGeo(scenario: Scenario, date?: string) {
  const rows = await q(
    `SELECT r.id, r.name, r.surface, r.length_km::float8 length_km, ST_AsGeoJSON(r.geom, 6) geo,
            json_agg(json_build_object('date', to_char(s.date,'YYYY-MM-DD'), 'status', s.status, 'rainMm', s.rain_mm::float8, 'waterCm', s.water_cm::float8) ORDER BY s.date) days
     FROM roads r LEFT JOIN road_status s ON s.road_id = r.id AND s.scenario = $1 ${date ? "AND s.date = $2" : ""}
     GROUP BY r.id`,
    date ? [scenario, date] : [scenario],
  );
  return {
    type: "FeatureCollection" as const,
    features: rows.map((r) => {
      const days = (r.days as { date: string | null; status: RoadStatus }[]).filter((d) => d.date);
      return {
        type: "Feature" as const,
        id: Number(r.id),
        geometry: JSON.parse(r.geo as string),
        properties: { id: Number(r.id), name: r.name, surface: r.surface, lengthKm: r.length_km, status: date ? days[0]?.status ?? "ok" : undefined, days },
      };
    }),
  };
}

export async function getPickups(clientId?: string): Promise<Pickup[]> {
  const rows = await q(
    `SELECT p.id, p.lot_id, l.client_id, p.truck_ids, to_char(p.date,'YYYY-MM-DD') date, to_char(p.window_from,'HH24:MI') wf, to_char(p.window_to,'HH24:MI') wt,
            p.tonnes::float8 tonnes, p.destination_id, pl.name destination_name, p.status, p.moved_by_nino, p.reason
     FROM pickups p JOIN lots l ON l.id = p.lot_id LEFT JOIN places pl ON pl.id = p.destination_id
     ${clientId ? "WHERE l.client_id = $1" : ""} ORDER BY p.date, p.window_from`,
    clientId ? [clientId] : [],
  );
  return rows.map((r) => ({
    id: r.id as string, lotId: r.lot_id as string, clientId: r.client_id as string, truckIds: r.truck_ids as string[], date: r.date as string,
    from: r.status === "en_riesgo" ? "—" : (r.wf as string), to: r.status === "en_riesgo" ? "—" : (r.wt as string),
    tonnes: r.tonnes as number, destinationId: r.destination_id as string, destinationName: r.destination_name as string,
    status: r.status as Pickup["status"], movedByNino: r.moved_by_nino as boolean, reason: r.reason as string | null,
  }));
}

/** Estado del acceso de un lote día a día, en ambos escenarios + lluvia del punto más cercano. */
export async function getLotAccess(lot: Lot): Promise<{ base: AccessDay[]; nino: AccessDay[] }> {
  const [status, rain] = await Promise.all([
    q(`SELECT scenario, to_char(date,'YYYY-MM-DD') date, status FROM road_status WHERE road_id = ANY($1::bigint[]) ORDER BY date`, [lot.accessRoadIds]),
    q(
      `WITH p AS (SELECT point_id FROM weather_days ORDER BY geom <-> ST_Centroid(ST_GeomFromGeoJSON($1)) LIMIT 1)
       SELECT to_char(date,'YYYY-MM-DD') date, rain_mm::float8 rain, rain_nino_mm::float8 rain_nino FROM weather_days WHERE point_id = (SELECT point_id FROM p) ORDER BY date`,
      [JSON.stringify({ type: "Polygon", coordinates: [[...lot.ring, lot.ring[0]]] })],
    ),
  ]);
  const build = (scenario: Scenario): AccessDay[] =>
    rain.map((d) => ({
      date: d.date as string,
      rainMm: d.rain as number,
      rainNinoMm: d.rain_nino as number,
      status: status.filter((s) => s.scenario === scenario && s.date === d.date).reduce<RoadStatus>((a, s) => worst(a, s.status as RoadStatus), "ok"),
    }));
  return { base: build("base"), nino: build("nino") };
}

export async function getAccessLegs(lot: Lot, scenario: Scenario) {
  if (!lot.accessRoadIds.length) return [];
  const rows = await q(
    `SELECT r.id, coalesce(r.name, 'Camino rural s/n') name, r.surface, r.length_km::float8 km, ST_AsGeoJSON(r.geom, 6) geo,
            json_agg(json_build_object('date', to_char(s.date,'YYYY-MM-DD'), 'status', s.status) ORDER BY s.date) days
     FROM roads r JOIN road_status s ON s.road_id = r.id AND s.scenario = $2
     WHERE r.id = ANY($1::bigint[]) GROUP BY r.id`,
    [lot.accessRoadIds, scenario],
  );
  const order = new Map(lot.accessRoadIds.map((id, i) => [id, i]));
  return rows
    .sort((a, b) => order.get(Number(a.id))! - order.get(Number(b.id))!)
    .map((r) => {
      const days = r.days as { date: string; status: RoadStatus }[];
      const cut = days.findIndex((d) => d.status === "cortado" || d.status === "anegado");
      const reopen = cut >= 0 ? days.findIndex((d, i) => i > cut && (d.status === "ok" || d.status === "riesgo")) : -1;
      return {
        id: Number(r.id), name: r.name as string, surface: r.surface as string, km: Math.round((r.km as number) * 10) / 10,
        status: days[0]?.status ?? "ok", cutFrom: cut >= 0 ? days[cut].date : null, reopens: reopen >= 0 ? days[reopen].date : null,
        geometry: JSON.parse(r.geo as string).coordinates as LngLat[],
      };
    });
}

export async function getClientByToken(token: string) {
  const [c] = await q(`SELECT c.id, c.producer, c.farm, c.phone, ca.name carrier, ca.phone carrier_phone, ST_X(b.geom) blng, ST_Y(b.geom) blat
                       FROM clients c JOIN carriers ca ON ca.id = c.carrier_id LEFT JOIN places b ON b.id = ca.base_id WHERE c.token = $1`, [token]);
  return c ?? null;
}

export async function getAlerts(clientId?: string) {
  return q(`SELECT id, client_id, level, title, body, at FROM alerts ${clientId ? "WHERE client_id = $1" : ""} ORDER BY at DESC`, clientId ? [clientId] : []);
}
