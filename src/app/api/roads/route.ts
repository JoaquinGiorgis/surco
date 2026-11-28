import type { NextRequest } from "next/server";
import type { Scenario } from "@/lib/logistics";
import { getRoadsGeo } from "@/lib/queries";

// GET /api/roads?scenario=nino|base&date=YYYY-MM-DD  → GeoJSON (sin date: los 16 días en properties.days)
export async function GET(req: NextRequest) {
  const scenario = (req.nextUrl.searchParams.get("scenario") ?? "base") as Scenario;
  const date = req.nextUrl.searchParams.get("date") ?? undefined;
  return Response.json(await getRoadsGeo(scenario, date));
}
