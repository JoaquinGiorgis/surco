import { sql } from "@/lib/db";
import { getClientByToken } from "@/lib/queries";

// El productor confirma que la cosecha está lista → actualiza harvest_ready del lote.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await getClientByToken(token);
  if (!c) return Response.json({ error: "token inválido" }, { status: 404 });
  const { lotId, date } = await req.json();
  await sql.query(`UPDATE lots SET harvest_ready = $1 WHERE id = $2 AND client_id = $3`, [date, lotId, c.id]);
  return Response.json({ ok: true });
}
