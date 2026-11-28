import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { refresh } from "@/lib/refresh";

export const maxDuration = 60;

// Recalcula clima → transitabilidad → agenda → alertas. Pensado para Vercel Cron (cada 3 h) o a mano.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 });
  // ?storm=YYYY-MM-DD[&mm=55]: suma una tormenta de prueba al pronóstico real (demo). Sin parámetro, vuelve al real.
  const date = req.nextUrl.searchParams.get("storm");
  const mm = Number(req.nextUrl.searchParams.get("mm") ?? 55);
  const storm = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && mm > 0 && mm <= 200 ? { date, mm } : null;
  return Response.json(await refresh(sql, { storm }));
}
