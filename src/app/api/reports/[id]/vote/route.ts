import { z } from "zod";
import { ensureTable, q, toReport } from "@/lib/reports";

const Body = z.object({ kind: z.enum(["confirm", "gone"]) });

/** La comunidad confirma ("sigue así") o da por resuelto ("ya no está") un reporte. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || !parsed.success) return Response.json({ error: "datos inválidos" }, { status: 400 });
  await ensureTable();
  const col = parsed.data.kind === "confirm" ? "confirms" : "gone";
  const [row] = await q(
    `WITH up AS (UPDATE road_reports SET ${col} = ${col} + 1 WHERE id = $1 RETURNING *)
     SELECT up.*, rd.name AS road_name FROM up LEFT JOIN roads rd ON rd.id = up.road_id`,
    [id],
  );
  if (!row) return Response.json({ error: "no existe" }, { status: 404 });
  return Response.json({ report: toReport(row) });
}
