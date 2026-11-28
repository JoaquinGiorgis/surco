import { z } from "zod";
import { ACTIVE, ensureTable, q, REPORT_STATUS, toReport } from "@/lib/reports";

const SELECT = `SELECT r.*, rd.name AS road_name FROM road_reports r LEFT JOIN roads rd ON rd.id = r.road_id`;

/** Reportes activos de la comunidad (últimos 7 días, los que la gente no marcó como resueltos). */
export async function GET() {
  await ensureTable();
  const rows = await q(`${SELECT} WHERE ${ACTIVE} ORDER BY r.created_at DESC LIMIT 200`);
  return Response.json({ reports: rows.map(toReport) }, { headers: { "Cache-Control": "no-store" } });
}

const Body = z.object({
  lngLat: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  status: z.enum(REPORT_STATUS),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(""),
  // foto ya achicada en el navegador (JPEG ≤ ~960 px): la guardamos como data URL
  photo: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(600_000).nullable().optional(),
  author: z.string().trim().max(40).optional(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "datos inválidos" }, { status: 400 });
  const b = parsed.data;
  await ensureTable();
  // lo pegamos al camino más cercano (hasta 300 m) para pintar el tramo en el mapa
  const [road] = await q(
    `SELECT id FROM roads WHERE ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint($1,$2),4326)::geography, 300)
     ORDER BY geom <-> ST_SetSRID(ST_MakePoint($1,$2),4326) LIMIT 1`,
    b.lngLat,
  ).catch(() => []);
  const [row] = await q(
    `WITH ins AS (INSERT INTO road_reports (lng,lat,road_id,status,title,description,photo,author)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *)
     SELECT ins.*, rd.name AS road_name FROM ins LEFT JOIN roads rd ON rd.id = ins.road_id`,
    [b.lngLat[0], b.lngLat[1], road?.id ?? null, b.status, b.title, b.description, b.photo ?? null, b.author || "Anónimo"],
  );
  return Response.json({ report: toReport(row) }, { status: 201 });
}
