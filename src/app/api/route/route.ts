import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import type { LngLat, Scenario } from "@/lib/logistics";
import { ACTIVE, ensureTable } from "@/lib/reports";

/**
 * GET /api/route?lot=lote-1&to=lng,lat|dest=puerto-timbues&date=YYYY-MM-DD&scenario=nino|base
 *     (o from=lng,lat en vez de lot)
 *
 * Arma la ruta lote → empalme con el asfalto → puerto. El camino de tierra del lote sale de
 * lots.access_road_ids (OSRM no siempre lo tiene); desde el empalme pedimos alternativas a OSRM.
 * (No ruteamos directo desde el lote: OSRM lo engancha a caminos que no están en nuestra red y no sabríamos si cortan.)
 * Para cada alternativa calculamos en PostGIS cuántos km van por tierra y por tramos cortados/anegados.
 * Recomendada = menos km cortados, después menos tiempo.
 */

type Row = Record<string, unknown>;
const q = (text: string, params: unknown[] = []) => sql.query(text, params) as Promise<Row[]>;

type Line = { type: "LineString"; coordinates: LngLat[] };
type OsrmRoute = { geometry: Line; distance: number; duration: number };

/** OSRM demo calcula para auto; un camión cargado anda más lento. */
const TRUCK_FACTOR = 1.25;
const OSRM = "https://router.project-osrm.org/route/v1/driving";
const cache = new Map<string, { at: number; routes: OsrmRoute[] }>();
const TTL = 6 * 3600_000;

async function osrm(from: LngLat, to: LngLat, alternatives = 3): Promise<{ routes: OsrmRoute[]; fallback: boolean }> {
  const key = `${from.map((n) => n.toFixed(6)).join(",")};${to.map((n) => n.toFixed(6)).join(",")}`;
  const url = `${OSRM}/${key}?alternatives=${alternatives}&overview=full&geometries=geojson&annotations=false`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return { routes: hit.routes, fallback: false };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { next: { revalidate: 21600 }, signal: AbortSignal.timeout(8000) });
      if (r.status === 429) { await new Promise((res) => setTimeout(res, 1200)); continue; }
      if (!r.ok) break;
      const j = (await r.json()) as { code: string; routes?: OsrmRoute[] };
      if (j.code !== "Ok" || !j.routes?.length) break;
      cache.set(url, { at: Date.now(), routes: j.routes });
      return { routes: j.routes, fallback: false };
    } catch {
      // timeout / red: reintentamos una vez y si no, línea recta
    }
  }
  if (hit) return { routes: hit.routes, fallback: false };
  // sin OSRM: línea recta con 1,3 de tortuosidad a 60 km/h, para que la UI no se caiga
  const km = haversineKm(from, to) * 1.3;
  return { routes: [{ geometry: { type: "LineString", coordinates: [from, to] }, distance: km * 1000, duration: (km / 60) * 3600 }], fallback: true };
}

function haversineKm(a: LngLat, b: LngLat) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const parseLngLat = (s: string | null): LngLat | null => {
  if (!s) return null;
  const [lng, lat] = s.split(",").map(Number);
  return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
};

type DayRisk = { date: string; cutKm: number; riskKm: number };
type Stats = { dirtKm: number; days: DayRisk[] };

/** km de tierra y, día por día, km sobre tramos cortados/anegados y en riesgo (buffer de 25 m al camino). */
async function lineStats(line: Line, scenario: Scenario): Promise<Stats> {
  const [r] = await q(
    `WITH g AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) g),
     near AS (
       SELECT r.id, r.surface,
              ST_Length(ST_Intersection(ST_Buffer(r.geom::geography, 25)::geometry, g.g)::geography) / 1000 km
       FROM roads r, g
       WHERE ST_DWithin(r.geom, g.g, 0.0004) AND ST_DWithin(r.geom::geography, g.g::geography, 25)
     )
     SELECT
       (SELECT coalesce(sum(km), 0)::float8 FROM near WHERE surface <> 'asfalto') dirt_km,
       (SELECT coalesce(json_agg(d ORDER BY d.date), '[]'::json) FROM (
          SELECT to_char(s.date, 'YYYY-MM-DD') date,
                 coalesce(sum(n.km) FILTER (WHERE s.status IN ('cortado','anegado')), 0)::float8 "cutKm",
                 coalesce(sum(n.km) FILTER (WHERE s.status = 'riesgo'), 0)::float8 "riskKm"
          FROM near n JOIN road_status s ON s.road_id = n.id AND s.scenario = $2
          GROUP BY s.date) d) days`,
    [JSON.stringify(line), scenario],
  );
  return { dirtKm: (r?.dirt_km as number) ?? 0, days: (r?.days as DayRisk[]) ?? [] };
}

/** Camino de tierra del lote (en orden lote → asfalto) y el punto donde empalma con el asfalto. */
async function lotAccess(lotId: string, scenario: Scenario) {
  const [lot] = await q(
    `SELECT l.id, l.name, l.access_road_ids, c.farm, ST_X(ST_Centroid(l.geom)) lng, ST_Y(ST_Centroid(l.geom)) lat
     FROM lots l JOIN clients c ON c.id = l.client_id WHERE l.id = $1`,
    [lotId],
  );
  if (!lot) return null;
  const ids = (lot.access_road_ids as string[]).map(Number);
  const centroid: LngLat = [lot.lng as number, lot.lat as number];
  if (!ids.length) return { lot, centroid, junction: centroid, ids, geometry: null, km: 0, dirtKm: 0, days: [] as DayRisk[] };

  // Los tramos son ways OSM enteros: recortamos cada uno entre donde entra (lote o tramo anterior)
  // y donde sale (tramo siguiente). El último sale por su extremo más lejano: el empalme con el asfalto.
  const segs = await q(
    `WITH ids AS (SELECT id, ord FROM unnest($1::bigint[]) WITH ORDINALITY u(id, ord)),
     w AS (SELECT ids.ord, r.id, r.geom, r.surface, lag(r.geom) OVER (ORDER BY ids.ord) prev, lead(r.geom) OVER (ORDER BY ids.ord) nxt
           FROM ids JOIN roads r USING (id)),
     a AS (SELECT *, CASE WHEN prev IS NULL THEN ST_ClosestPoint(geom, ST_SetSRID(ST_MakePoint($2, $3), 4326)) ELSE ST_ClosestPoint(geom, prev) END pa FROM w),
     b AS (SELECT *, CASE WHEN nxt IS NOT NULL THEN ST_ClosestPoint(geom, nxt)
                          WHEN ST_Distance(ST_StartPoint(geom), pa) > ST_Distance(ST_EndPoint(geom), pa) THEN ST_StartPoint(geom)
                          ELSE ST_EndPoint(geom) END pb FROM a),
     f AS (SELECT ord, id, surface, geom, pb, ST_LineLocatePoint(geom, pa) fa, ST_LineLocatePoint(geom, pb) fb FROM b),
     s AS (SELECT ord, id, surface, pb,
                  CASE WHEN abs(fa - fb) < 1e-9 THEN NULL
                       WHEN fa < fb THEN ST_LineSubstring(geom, fa, fb) ELSE ST_Reverse(ST_LineSubstring(geom, fb, fa)) END seg
           FROM f)
     SELECT ord, id, surface, ST_X(pb) jlng, ST_Y(pb) jlat, ST_AsGeoJSON(seg, 6) geo,
            coalesce(ST_Length(seg::geography), 0)::float8 / 1000 km
     FROM s ORDER BY ord`,
    [ids, centroid[0], centroid[1]],
  );
  const last = segs[segs.length - 1];
  const kmById = new Map(segs.map((r) => [Number(r.id), r.km as number]));
  const statusRows = await q(
    `SELECT to_char(date, 'YYYY-MM-DD') date, road_id, status FROM road_status WHERE road_id = ANY($1::bigint[]) AND scenario = $2`,
    [ids, scenario],
  );
  const byDate = new Map<string, DayRisk>();
  for (const r of statusRows) {
    const d = byDate.get(r.date as string) ?? { date: r.date as string, cutKm: 0, riskKm: 0 };
    const km = kmById.get(Number(r.road_id)) ?? 0;
    if (r.status === "cortado" || r.status === "anegado") d.cutKm += km;
    else if (r.status === "riesgo") d.riskKm += km;
    byDate.set(d.date, d);
  }
  const days = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));
  const g = {
    coords: segs.filter((r) => r.geo).map((r) => JSON.parse(r.geo as string).coordinates as LngLat[]),
    km: segs.reduce((acc, r) => acc + (r.km as number), 0),
    dirtKm: segs.filter((r) => r.surface !== "asfalto").reduce((acc, r) => acc + (r.km as number), 0),
  };
  return {
    lot, centroid, ids,
    junction: [last.jlng as number, last.jlat as number] as LngLat,
    geometry: { type: "MultiLineString" as const, coordinates: g.coords },
    km: g.km, dirtKm: g.dirtKm, days,
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export type RouteReport = { id: number; status: "pasable" | "complicado" | "intransitable"; title: string; author: string; createdAt: string; confirms: number };

/** Reportes activos de la comunidad sobre una traza (a menos de 80 m) o sobre los tramos indicados. */
async function reportsNear(geometry: unknown, roadIds: number[] = []): Promise<RouteReport[]> {
  await ensureTable();
  const rows = await q(
    `SELECT id, status, title, author, created_at, confirms FROM road_reports
     WHERE ${ACTIVE} AND (road_id = ANY($2::bigint[])
       OR ST_DWithin(ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography, ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)::geography, 80))
     ORDER BY CASE status WHEN 'intransitable' THEN 0 WHEN 'complicado' THEN 1 ELSE 2 END, created_at DESC`,
    [JSON.stringify(geometry), roadIds],
  ).catch(() => []);
  return rows.map((r) => ({ id: Number(r.id), status: r.status as RouteReport["status"], title: r.title as string, author: r.author as string, createdAt: new Date(r.created_at as string).toISOString(), confirms: Number(r.confirms) }));
}
const countOf = (rs: RouteReport[], s: RouteReport["status"]) => rs.filter((r) => r.status === s).length;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const scenario = (sp.get("scenario") === "base" ? "base" : "nino") as Scenario;
  const lotId = sp.get("lot");
  const pickupId = sp.get("pickup");

  try {
    // fecha y destino: explícitos o del retiro programado
    let date = sp.get("date");
    let destId = sp.get("dest");
    if (pickupId || (lotId && (!date || (!destId && !sp.get("to"))))) {
      const [p] = await q(
        `SELECT to_char(date,'YYYY-MM-DD') date, destination_id FROM pickups
         WHERE ${pickupId ? "id = $1" : "lot_id = $1"} ${!pickupId && date ? "AND date >= $2" : ""} ORDER BY date LIMIT 1`,
        pickupId ? [pickupId] : date ? [lotId, date] : [lotId],
      );
      date ??= (p?.date as string) ?? null;
      destId ??= (p?.destination_id as string) ?? null;
    }
    date ??= new Date().toISOString().slice(0, 10);

    let to = parseLngLat(sp.get("to"));
    let destination: { id: string | null; name: string; lngLat: LngLat } | null = to ? { id: null, name: "Destino", lngLat: to } : null;
    if (!to) {
      const [d] = await q(
        `SELECT id, name, ST_X(geom) lng, ST_Y(geom) lat FROM places WHERE ${destId ? "id = $1" : "kind = 'puerto'"} ORDER BY name LIMIT 1`,
        destId ? [destId] : [],
      );
      if (!d) return Response.json({ error: "Destino desconocido" }, { status: 400 });
      to = [d.lng as number, d.lat as number];
      destination = { id: d.id as string, name: d.name as string, lngLat: to };
    }

    const access = lotId ? await lotAccess(lotId, scenario) : null;
    if (lotId && !access) return Response.json({ error: `Lote ${lotId} no existe` }, { status: 404 });
    const from = access ? access.junction : parseLngLat(sp.get("from"));
    if (!from) return Response.json({ error: "Falta from=lng,lat o lot=<id>" }, { status: 400 });

    // salida de la base hasta el empalme (para el horario) y alternativas desde el empalme al puerto
    const [base] = await q(`SELECT p.name, ST_X(p.geom) lng, ST_Y(p.geom) lat FROM carriers c JOIN places p ON p.id = c.base_id LIMIT 1`);
    const baseLngLat: LngLat | null = base ? [base.lng as number, base.lat as number] : null;
    const viaJunction = await osrm(from, to, 3);
    const baseLeg = baseLngLat ? await osrm(baseLngLat, from, 0) : null;

    const accessDay = (d: string) => access?.days.find((x) => x.date === d) ?? { date: d, cutKm: 0, riskKm: 0 };
    const candidates = [
      ...viaJunction.routes.map((r) => ({ r, viaAccess: !!access })),
    ];
    const [stats, routeReports, accessReports] = await Promise.all([
      Promise.all(candidates.map((c) => lineStats(c.r.geometry, scenario))),
      Promise.all(candidates.map((c) => reportsNear(c.r.geometry))),
      access?.geometry ? reportsNear(access.geometry, access.ids) : Promise.resolve([] as RouteReport[]),
    ]);

    const options = candidates.map(({ r, viaAccess }, i) => {
      const s = stats[i];
      const plus = viaAccess && access ? access : null;
      const dayRisk = (d: string) => {
        const a = s.days.find((x) => x.date === d) ?? { cutKm: 0, riskKm: 0 };
        const b = plus ? accessDay(d) : { cutKm: 0, riskKm: 0 };
        return { cutKm: a.cutKm + b.cutKm, riskKm: a.riskKm + b.riskKm };
      };
      const today = dayRisk(date!);
      const allDates = [...new Set([...s.days.map((d) => d.date), ...(plus?.days.map((d) => d.date) ?? [])])].sort();
      const firstCutDate = allDates.find((d) => d >= date! && dayRisk(d).cutKm > 0.05) ?? null;
      const accessKm = plus ? plus.km : 0;
      // lo que reportó la comunidad sobre esta traza (y el acceso del lote, si pasa por ahí)
      const reports = [...(plus ? accessReports : []), ...routeReports[i]].filter((r, k, all) => all.findIndex((x) => x.id === r.id) === k);
      return {
        reports,
        id: `r${i}`,
        viaAccess,
        geometry: r.geometry,
        km: r1(r.distance / 1000 + accessKm),
        // tierra del lote a ~25 km/h
        durationMin: Math.round((r.duration / 60) * TRUCK_FACTOR + (accessKm / 25) * 60),
        dirtKm: r1(s.dirtKm + (plus?.dirtKm ?? 0)),
        cutKm: r1(today.cutKm),
        riskKm: r1(today.riskKm),
        firstCutDate,
      };
    });
    // dedupe por km+duración (OSRM a veces repite)
    const uniq = options.filter((o, i) => options.findIndex((x) => x.km === o.km && x.durationMin === o.durationMin) === i);
    // sugerida: primero la que no tiene reportes de intransitable, después menos km cortados, menos reportes de complicado y menos tiempo
    const recommended = [...uniq].sort((a, b) =>
      countOf(a.reports, "intransitable") - countOf(b.reports, "intransitable") || a.cutKm - b.cutKm
      || countOf(a.reports, "complicado") - countOf(b.reports, "complicado") || a.durationMin - b.durationMin)[0];
    const shortest = [...uniq].sort((a, b) => a.km - b.km || a.durationMin - b.durationMin)[0];

    return Response.json({
      date, scenario,
      fallback: viaJunction.fallback,
      lot: access ? { id: access.lot.id, name: access.lot.name, farm: access.lot.farm, lngLat: access.centroid } : null,
      junction: access && access.ids.length ? access.junction : null,
      access: access?.geometry
        ? { geometry: access.geometry, km: r1(access.km), dirtKm: r1(access.dirtKm), cutKm: r1(accessDay(date).cutKm), riskKm: r1(accessDay(date).riskKm), durationMin: Math.round((access.km / 25) * 60), reports: accessReports }
        : null,
      base: baseLngLat && baseLeg
        ? { name: base.name as string, lngLat: baseLngLat, geometry: baseLeg.routes[0].geometry, km: r1(baseLeg.routes[0].distance / 1000), durationMin: Math.round((baseLeg.routes[0].duration / 60) * TRUCK_FACTOR) }
        : null,
      destination,
      recommended,
      shortest,
      alternatives: uniq,
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
