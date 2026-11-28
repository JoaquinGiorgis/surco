import type { NextRequest } from "next/server";
import type { Scenario } from "@/lib/logistics";
import { getAccessLegs, getAlerts, getClientByToken, getLotAccess, getLots, getPickups, lastRun } from "@/lib/queries";
import { dayLabel } from "@/lib/scheduler";

const WHEAT_USD_T = 218, CORN_USD_T = 193;

// Contrato de la app iOS "Surco Productor" (docs/prompt-ios-productor.md). Token demo: "demo".
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const scenario = (req.nextUrl.searchParams.get("scenario") ?? "base") as Scenario;
  const c = await getClientByToken(token);
  if (!c) return Response.json({ error: "token inválido" }, { status: 404 });

  const [lots, pickups, alerts, run] = await Promise.all([getLots(c.id as string), getPickups(c.id as string), getAlerts(c.id as string), lastRun()]);
  const lot = lots[0];
  const [access, legs] = await Promise.all([getLotAccess(lot), getAccessLegs(lot, scenario)]);
  const days = scenario === "nino" ? access.nino : access.base;
  const next = pickups.find((p) => p.status === "programado");
  const atRisk = pickups.filter((p) => p.status === "en_riesgo").reduce((a, p) => a + p.tonnes, 0);
  const cut = days.find((d) => d.status === "cortado" || d.status === "anegado");
  const price = lot.crop === "maiz" ? CORN_USD_T : WHEAT_USD_T;

  return Response.json({
    producer: { name: c.producer, farm: c.farm, phone: c.phone },
    carrier: { name: c.carrier, phone: c.carrier_phone, base: [c.blng, c.blat] },
    lots: lots.map((l) => ({ id: l.id, name: l.name, hectares: l.hectares, crop: l.crop, cropSource: l.cropSource, cropConfidence: l.cropConfidence, tonnes: l.tonnes, harvestReady: l.harvestReady, ring: l.ring })),
    access: { legs },
    forecast: days.map((d) => ({ date: d.date, rainMm: d.rainMm, rainNinoMm: d.rainNinoMm, roadStatus: d.status })),
    enso: { oni: run?.oni, season: run?.season, phase: "nino", strength: (run?.oni ?? 0) >= 2 ? "muy fuerte" : "fuerte" },
    scenario: scenario === "nino" ? run?.scenario : { label: "Pronóstico real 16 días", source: "Open-Meteo" },
    pickups,
    pickup: next ? { ...next, trucks: next.truckIds.length, destination: next.destinationName } : null,
    alerts,
    actions: [
      { id: "confirm-ready", title: "Confirmá que la cosecha está lista", kind: "primary", usdAtStake: Math.round(lot.tonnes * price) },
      ...(atRisk > 0 ? [{ id: "silobolsa", title: `Embolsá ${Math.round(atRisk)} t en la loma: no entran antes del corte`, kind: "secondary" }] : []),
      { id: "call-carrier", title: `Llamar a ${c.carrier}`, kind: "secondary" },
    ],
    aiSummary: cut
      ? `Tu camino de tierra se corta el ${dayLabel(cut.date)}. ${next ? `Retiramos el ${dayLabel(next.date)} de ${next.from} a ${next.to} con ${next.truckIds.length} camiones.` : ""}${atRisk > 0 ? ` No llegamos con todo: ${Math.round(atRisk)} t conviene embolsarlas en la parte alta del lote.` : ""}`
      : "Tu camino está transitable los próximos 16 días.",
    updatedAt: run?.at,
  });
}
