import { getPickups, lastRun } from "@/lib/queries";

// Agenda de retiros calculada por el último refresh + resumen (t en riesgo, USD, retiros movidos, día crítico)
export async function GET() {
  const [pickups, run] = await Promise.all([getPickups(), lastRun()]);
  return Response.json({ summary: run, pickups });
}
