import { z } from "zod";
import { sql } from "@/lib/db";

type Row = Record<string, unknown>;
const q = (text: string, params: unknown[] = []) => sql.query(text, params) as Promise<Row[]>;

const Body = z.object({
  farm: z.string().trim().min(2).max(80),
  producer: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(30).optional().nullable(),
  lotName: z.string().trim().min(1).max(60).optional(),
  crop: z.enum(["trigo", "soja", "maiz", "girasol"]),
  cropSource: z.enum(["inta", "satellite", "manual"]).default("manual"),
  cropConfidence: z.number().min(0).max(1).optional().nullable(),
  yieldTHa: z.number().positive().max(20).optional(),
  tonnes: z.number().positive().optional(),
  harvestReady: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  ring: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(3).max(200),
});

const YIELD: Record<string, number> = { trigo: 6, soja: 3.5, maiz: 9.5, girasol: 2.2 };
const MAX_HOPS = 8;

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^(est(ancia)?\.?|campo|la|el|los|las)\s+/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "cliente";
const rand4 = () => Math.random().toString(36).slice(2, 6).padEnd(4, "0");

/**
 * Camino del lote al asfalto: tramo de tierra más cercano al centroide y de ahí, en cada salto,
 * el tramo conectado más cerca del asfalto. Corta al tocar asfalto o a los 8 saltos.
 */
async function accessPath(polygon: string) {
  const [start] = await q(
    `SELECT id, surface, length_km::float8 km FROM roads WHERE surface <> 'asfalto'
     ORDER BY geom <-> ST_Centroid(ST_GeomFromGeoJSON($1)) LIMIT 1`,
    [polygon],
  );
  if (!start) return { ids: [] as number[], km: 0, dirt: 0 };
  const ids = [Number(start.id)];
  let km = start.km as number;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const cur = ids[ids.length - 1];
    const next = await q(
      `SELECT n.id, n.surface, n.length_km::float8 km,
              (SELECT ST_Distance(n.geom, a.geom) FROM roads a WHERE a.surface = 'asfalto' ORDER BY a.geom <-> n.geom LIMIT 1) d
       FROM roads c JOIN roads n ON n.id <> c.id AND ST_DWithin(n.geom, c.geom, 1e-5)
       WHERE c.id = $1 AND NOT (n.id = ANY($2::bigint[]))`,
      [cur, ids],
    );
    if (!next.length || next.some((n) => n.surface === "asfalto")) break;
    next.sort((a, b) => (a.d as number) - (b.d as number));
    ids.push(Number(next[0].id));
    km += next[0].km as number;
  }
  // todos los tramos guardados son de tierra/ripio: access_km = dirt_km (igual que el seed)
  const r = Math.round(km * 100) / 100;
  return { ids, km: r, dirt: r };
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Datos inválidos", issues: parsed.error.issues }, { status: 400 });
  const b = parsed.data;

  const ring = b.ring;
  const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring : [...ring, ring[0]];
  const polygon = JSON.stringify({ type: "Polygon", coordinates: [closed] });

  const [{ valid, ha }] = await q(
    `SELECT ST_IsValid(g) valid, (ST_Area(g::geography) / 10000)::float8 ha FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) g) x`,
    [polygon],
  );
  if (!valid) return Response.json({ error: "El lote se cruza consigo mismo. Volvé a dibujarlo." }, { status: 400 });
  const hectares = Math.round((ha as number) * 10) / 10;
  const yieldTHa = b.yieldTHa ?? YIELD[b.crop];
  const tonnes = Math.round((b.tonnes ?? hectares * yieldTHa) * 10) / 10;

  const access = await accessPath(polygon);

  const token = `${slug(b.farm)}-${rand4()}`;
  const clientId = `c-${token}`;
  const lotId = `lote-${token}`;

  const [client] = await q(
    `INSERT INTO clients (id, carrier_id, producer, farm, phone, token) VALUES ($1, 'pampa', $2, $3, $4, $5)
     RETURNING id, producer, farm, phone, token`,
    [clientId, b.producer, b.farm, b.phone || null, token],
  );
  try {
    const [lot] = await q(
      `INSERT INTO lots (id, client_id, name, crop, crop_source, crop_confidence, hectares, yield_t_ha, tonnes, harvest_ready,
                         access_road_ids, access_km, dirt_km, geom)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::bigint[],$12,$13, ST_SetSRID(ST_GeomFromGeoJSON($14), 4326))
       RETURNING id, client_id "clientId", name, crop, crop_source "cropSource", crop_confidence::float8 "cropConfidence",
                 hectares::float8, yield_t_ha::float8 "yieldTHa", tonnes::float8, to_char(harvest_ready,'YYYY-MM-DD') "harvestReady",
                 access_road_ids "accessRoadIds", access_km::float8 "accessKm", dirt_km::float8 "dirtKm"`,
      [lotId, clientId, b.lotName || "Lote 1", b.crop, b.cropSource, b.cropConfidence ?? null, hectares, yieldTHa, tonnes,
        b.harvestReady ?? null, access.ids, access.km, access.dirt, polygon],
    );
    return Response.json(
      { client, lot: { ...lot, accessRoadIds: (lot.accessRoadIds as string[]).map(Number), ring: closed.slice(0, -1) } },
      { status: 201 },
    );
  } catch (e) {
    await q(`DELETE FROM clients WHERE id = $1`, [clientId]);
    throw e;
  }
}
