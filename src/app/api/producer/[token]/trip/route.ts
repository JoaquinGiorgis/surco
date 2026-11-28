import { NextRequest } from "next/server";
import { GET as routeGET } from "@/app/api/route/route";
import { GET as simGET } from "@/app/api/sim/[token]/route";
import { findWave, getPort, networkByDay, producerPort } from "@/lib/port";
import { getRoadsGeo } from "@/lib/queries";
import { buildTrip, type Pt, type TripLeg } from "@/lib/trip";

const r1 = (n: number) => Math.round(n * 10) / 10;
const r6 = (p: Pt): Pt => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

/**
 * Recorrido del camión para la app del productor (iOS): base → asfalto → camino de tierra → lote.
 * Por día: estado de cada tramo, a qué km se corta (si se corta) y el clima. Sin nada más.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const lotQ = req.nextUrl.searchParams.get("lot");
  const origin = req.nextUrl.origin;

  const simRes = await simGET(new NextRequest(`${origin}/api/sim/${token}?scenario=base${lotQ ? `&lot=${lotQ}` : ""}`), { params: Promise.resolve({ token }) });
  if (!simRes.ok) return simRes;
  const sim = await simRes.json();
  const routeRes = await routeGET(new NextRequest(`${origin}/api/route?lot=${sim.lot.id}&scenario=base`));
  if (!routeRes.ok) return Response.json({ error: "no pudimos calcular el recorrido" }, { status: 502 });
  const route = await routeRes.json();
  if (!route.base || !route.access) return Response.json({ error: "el lote no tiene acceso" }, { status: 404 });

  const legs: TripLeg[] = sim.legs.map((l: TripLeg) => ({ name: l.name, surface: l.surface, km: l.km, line: l.line, days: l.days }));
  const t = buildTrip(route.base.geometry.coordinates, route.access.geometry.coordinates, legs);
  const total = t.s[t.s.length - 1];
  const dirtStart = t.s[t.dirtFrom] ?? 0;

  const days = sim.days.map((d: { date: string; status: string; rainMm: number; windKmh?: number; gustKmh?: number; humidity?: number; tMax?: number; tMin?: number }, i: number) => {
    // primer punto de tierra bloqueado ese día → el camión frena antes
    const ci = t.leg.findIndex((li) => li >= 0 && ["cortado", "anegado"].includes(legs[li].days[i]?.status));
    const water = Math.max(0, ...legs.map((l) => l.days[i]?.waterCm ?? 0));
    return {
      date: d.date, status: d.status, rainMm: d.rainMm,
      windKmh: d.windKmh ?? null, gustKmh: d.gustKmh ?? null, humidity: d.humidity ?? null, tMax: d.tMax ?? null, tMin: d.tMin ?? null,
      waterCm: r1(water),
      cutAtKm: ci >= 0 ? r1(t.s[ci] / 1000) : null,
      legStatus: legs.map((l) => l.days[i]?.status ?? "ok"),
    };
  });

  // después del lote: su terminal, el río y la ola de camiones cuando se reabre la red
  const [port, roads] = await Promise.all([getPort(), getRoadsGeo("base").catch(() => null)]);
  const wave = roads ? findWave(networkByDay(roads.features, sim.days.map((d: { date: string }) => d.date))) : null;

  return Response.json({
    lot: { id: sim.lot.id, name: sim.lot.name, crop: sim.lot.crop, hectares: sim.lot.hectares, tonnes: sim.lot.tonnes, ring: sim.lot.ring, center: sim.lot.center },
    base: { name: route.base.name, lngLat: route.base.lngLat },
    junction: route.junction,
    destination: { name: route.destination?.name ?? null },
    km: r1(total / 1000), asphaltKm: r1(dirtStart / 1000), dirtKm: r1((total - dirtStart) / 1000),
    // minutos de la base al lote (OSRM + tierra a 25 km/h)
    toLotMin: Math.round((route.base.durationMin ?? 0) + (route.access.durationMin ?? 0)),
    legs: legs.map((l) => ({ name: l.name, surface: l.surface, km: r1(l.km) })),
    path: t.path.map(r6),
    pathLeg: t.leg,
    dirtFrom: t.dirtFrom,
    days,
    port: producerPort(port, route.destination?.id ?? null, route.destination?.name ?? null, wave),
  }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
}
