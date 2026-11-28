import { sql } from "@/lib/db";
import { getClientByToken } from "@/lib/queries";

// action: "confirm" (el productor confirma el retiro) | "request-earlier" (pide adelantarlo)
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await getClientByToken(token);
  if (!c) return Response.json({ error: "token inválido" }, { status: 404 });
  const { action } = await req.json();
  const [p] = (await sql.query(
    `UPDATE pickups SET reason = coalesce(reason,'') || $1 WHERE id = (SELECT p.id FROM pickups p JOIN lots l ON l.id=p.lot_id WHERE l.client_id=$2 AND p.status='programado' ORDER BY p.date LIMIT 1) RETURNING id, status`,
    [action === "confirm" ? " · Confirmado por el productor." : " · El productor pidió adelantar.", c.id],
  )) as { id: string }[];
  await sql.query(`INSERT INTO alerts (id, client_id, level, title, body) VALUES ($1,$2,'info',$3,$4) ON CONFLICT (id) DO NOTHING`, [
    `ev-${Date.now()}`, c.id, action === "confirm" ? "Retiro confirmado" : "Pediste adelantar el retiro", "Transportes Pampa ya lo ve en su agenda.",
  ]);
  return Response.json({ ok: true, pickupId: p?.id ?? null });
}
