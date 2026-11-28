import { sql } from "@/lib/db";
import { getClientByToken } from "@/lib/queries";

// Registro del token APNs del iPhone del productor (push real cuando se configure la key de APNs).
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = await getClientByToken(token);
  if (!c) return Response.json({ error: "token inválido" }, { status: 404 });
  const { apnsToken } = await req.json();
  await sql.query(`INSERT INTO devices (client_id, apns_token) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [c.id, apnsToken]);
  return Response.json({ ok: true });
}
