import { getPort } from "@/lib/port";

// Puerto y río: altura del Paraná en Rosario (INA, en vivo con fallback) + line-up de buques por terminal (MAGyP).
export async function GET() {
  return Response.json(await getPort(), { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400" } });
}
