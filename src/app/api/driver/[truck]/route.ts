import type { LngLat } from "@/lib/logistics";

/**
 * GET /api/driver/t01[?pickup=r-4] — vista del chofer (app iOS): su camión, el próximo viaje armado (horarios, ruta, reportes de la
 * comunidad en el recorrido, avisos por semáforo y pasos con acciones) y el resto de su agenda.
 * Compone /api/fleet, /api/schedule y /api/route para no duplicar la lógica de ruteo.
 */

type Report = { id: number; status: "pasable" | "complicado" | "intransitable"; title: string; author: string; createdAt: string; confirms: number };
type Opt = { id: string; reports: Report[]; geometry: { type: "LineString"; coordinates: LngLat[] }; km: number; durationMin: number; dirtKm: number; cutKm: number; riskKm: number; firstCutDate: string | null };
type Pickup = { id: string; lotId: string; clientId: string; truckIds: string[]; date: string; from: string; to: string; tonnes: number; destinationName: string; status: string };

const LOAD_MIN = 80;
const toMin = (s: string) => (s.includes(":") ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)) : 6 * 60);
const hhmm = (m: number) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`;
const km = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });
const gmaps = (to: LngLat, from?: LngLat) =>
  `https://www.google.com/maps/dir/?api=1${from ? `&origin=${from[1].toFixed(5)},${from[0].toFixed(5)}` : ""}&destination=${to[1].toFixed(5)},${to[0].toFixed(5)}&travelmode=driving`;
const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};

export async function GET(req: Request, { params }: { params: Promise<{ truck: string }> }) {
  const truckId = (await params).truck;
  const origin = new URL(req.url).origin;
  const get = (path: string) => fetch(origin + path, { cache: "no-store" }).then((r) => r.json());
  try {
    const [fleet, sched] = await Promise.all([get("/api/fleet"), get("/api/schedule")]);
    const truck = fleet.trucks.find((t: { id: string }) => t.id === truckId);
    if (!truck) return Response.json({ error: `Camión ${truckId} no existe` }, { status: 404 });

    const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); // Argentina
    const mine = (sched.pickups as Pickup[])
      .filter((p) => p.status === "programado" && p.truckIds.includes(truckId) && p.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
    const clientOf = (id: string) => fleet.clients.find((c: { id: string }) => c.id === id);
    const lotOf = (p: Pickup) => clientOf(p.clientId)?.lots.find((l: { id: string }) => l.id === p.lotId);
    const share = (p: Pickup) => Math.round(p.tonnes / p.truckIds.length);
    const agenda = mine.map((p) => ({
      pickupId: p.id, date: p.date, from: p.from, to: p.to, farm: clientOf(p.clientId)?.farm ?? "", lot: lotOf(p)?.name ?? "",
      destination: p.destinationName, tonnes: share(p),
    }));

    // por defecto el próximo retiro; `?pickup=` abre otro de su agenda
    const want = new URL(req.url).searchParams.get("pickup");
    const next = mine.find((p) => p.id === want) ?? mine[0];
    if (!next) return Response.json({ truck, carrier: { name: fleet.carrier.name, phone: fleet.carrier.phone }, trip: null, agenda: [] });

    const route = await get(`/api/route?pickup=${encodeURIComponent(next.id)}&lot=${encodeURIComponent(next.lotId)}`);
    if (route.error) return Response.json({ error: route.error }, { status: 502 });
    const rec: Opt = route.recommended;
    const client = clientOf(next.clientId);
    const lot = lotOf(next);

    // horarios: sale de la base para llegar al lote cuando abre la ventana
    const start = toMin(next.from);
    const toLot = (route.base?.durationMin ?? 0) + (route.access?.durationMin ?? 0);
    const leave = Math.floor((start - toLot - 10) / 5) * 5;
    const loaded = start + LOAD_MIN;
    const junction = loaded + (route.access?.durationMin ?? 0);
    const arrive = loaded + rec.durationMin;

    // reportes del recorrido (acceso + ruta), del más grave al menos
    const reports: Report[] = [...(route.access?.reports ?? []), ...rec.reports].filter((r: Report, i: number, all: Report[]) => all.findIndex((x) => x.id === r.id) === i);
    const clean = (route.alternatives as Opt[]).find((a) => a.id !== rec.id && !a.reports.some((r) => r.status === "intransitable"));
    const warnings: { tone: "cut" | "warn" | "ok"; text: string }[] = reports.map((r) => {
      const who = `${r.author}, ${ago(r.createdAt)}`;
      return r.status === "intransitable"
        ? { tone: "cut", text: `Reportado intransitable: "${r.title}" (${who}). ${clean ? "Tomá la ruta alternativa." : "No salgas: avisá a la base antes de ir."}` }
        : r.status === "complicado"
          ? { tone: "warn", text: `Reportado complicado: "${r.title}" (${who}). Andá despacio; cargado podés quedarte.` }
          : { tone: "ok", text: `Reportado pasable: "${r.title}" (${who}).` };
    });
    if (rec.cutKm > 0) warnings.push({ tone: "cut", text: `${km(rec.cutKm)} km cortados por lluvia ese día. Avisá a la base antes de salir.` });
    else if (rec.riskKm > 0) warnings.push({ tone: "warn", text: `${km(rec.riskKm)} km de tierra en riesgo: cargá primero y salí rápido si se nubla.` });
    const rank = { cut: 0, warn: 1, ok: 2 };
    warnings.sort((a, b) => rank[a.tone] - rank[b.tone]);
    const blocked = warnings.some((w) => w.tone === "cut");

    const lotLngLat: LngLat | null = route.lot?.lngLat ?? null;
    const dest: LngLat = route.destination.lngLat;
    const steps = [
      { id: "leave", time: hhmm(leave), title: "Salí de la base", detail: route.base ? `${route.base.name.replace(/^Base /, "")} · ${km(route.base.km)} km hasta el acceso` : "Base",
        action: lotLngLat ? { kind: "navigate", label: "Navegar al lote", url: gmaps(lotLngLat) } : null },
      { id: "load", time: hhmm(start), title: `Cargá en ${client?.farm ?? "el lote"}`, detail: `${lot?.name ?? ""} · ${share(next)} t de ${lot?.crop ?? "grano"} · ~1 h 20 de carga`,
        action: client?.phone ? { kind: "call", label: `Llamar a ${client.producer}`, url: `tel:${String(client.phone).replace(/[^+\d]/g, "")}` } : { kind: "call", label: "Llamar a la base", url: `tel:${String(fleet.carrier.phone).replace(/[^+\d]/g, "")}` } },
      ...(route.access ? [{ id: "junction", time: hhmm(junction), title: "Salí al asfalto", detail: `${km(route.access.km)} km de tierra${route.access.cutKm > 0 ? ` · ${km(route.access.cutKm)} km cortados` : route.access.reports?.length ? ` · ${route.access.reports.length} reporte${route.access.reports.length > 1 ? "s" : ""}` : " · transitable"}`,
        action: { kind: "report", label: "Reportar este camino", url: null } }] : []),
      { id: "unload", time: hhmm(arrive), title: `Descargá en ${route.destination.name}`, detail: `Turno STOP ${hhmm(Math.floor(arrive / 60) * 60)}–${hhmm(Math.floor(arrive / 60) * 60 + 120)}`,
        action: { kind: "navigate", label: `Navegar a ${route.destination.name}`, url: gmaps(dest, route.junction ?? lotLngLat ?? undefined) } },
    ];

    // trazado para el mapa: base → lote, acceso de tierra, empalme → puerto
    const segments = [
      ...(route.base ? [{ kind: "base", coordinates: route.base.geometry.coordinates }] : []),
      ...((route.access?.geometry.coordinates ?? []) as LngLat[][]).map((c) => ({ kind: "access", coordinates: c })),
      { kind: "route", coordinates: rec.geometry.coordinates },
    ];

    return Response.json({
      truck,
      carrier: { name: fleet.carrier.name, phone: fleet.carrier.phone },
      trip: {
        pickupId: next.id, date: next.date, window: { from: next.from, to: next.to },
        farm: client?.farm ?? "", producer: client?.producer ?? "", lot: { name: lot?.name ?? "", crop: lot?.crop ?? "", lngLat: lotLngLat },
        tonnes: share(next), trucksOnPickup: next.truckIds.length,
        base: route.base ? { name: route.base.name, lngLat: route.base.lngLat } : null,
        junction: route.junction, destination: { name: route.destination.name, lngLat: dest },
        times: { leave: hhmm(leave), load: hhmm(start), loaded: hhmm(loaded), junction: hhmm(junction), arrive: hhmm(arrive) },
        route: { km: rec.km, durationMin: rec.durationMin, dirtKm: rec.dirtKm, segments },
        status: blocked ? "no_salir" : warnings.some((w) => w.tone === "warn") ? "con_cuidado" : "ok",
        warnings, reports, steps,
      },
      agenda,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
