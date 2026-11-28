import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { refresh } from "@/lib/refresh";

export const maxDuration = 60;

// Recalcula clima → transitabilidad → agenda → alertas. Pensado para Vercel Cron (cada 3 h) o a mano.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 });
  return Response.json(await refresh(sql));
}
