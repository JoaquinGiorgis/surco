/**
 * Recorrido del camión para la app del productor: base → asfalto → empalme → camino de tierra → lote.
 * Encadena la geometría OSRM de la base con los tramos OSM del acceso y marca a qué tramo pertenece cada punto,
 * así la app colorea por día y sabe dónde frena el camión.
 */
export type Pt = [number, number];
const M_LAT = 110540;
const mLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
export const dist = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * mLng((a[1] + b[1]) / 2), (b[1] - a[1]) * M_LAT);

/** encadena tramos sueltos empezando por `start`, dando vuelta los que vienen al revés */
export function chain(start: Pt[], segs: Pt[][]): Pt[] {
  const out = [...start];
  const rest = segs.map((s) => [...s]);
  while (rest.length) {
    const end = out[out.length - 1];
    let bi = 0, rev = false, bd = Infinity;
    rest.forEach((s, i) => {
      const d0 = dist(end, s[0]), d1 = dist(end, s[s.length - 1]);
      if (d0 < bd) { bd = d0; bi = i; rev = false; }
      if (d1 < bd) { bd = d1; bi = i; rev = true; }
    });
    const s = rest.splice(bi, 1)[0];
    if (rev) s.reverse();
    out.push(...(dist(out[out.length - 1], s[0]) < 1 ? s.slice(1) : s));
  }
  return out;
}

export type TripLeg = { name: string; surface: string; km: number; line: Pt[]; days: { status: string; waterCm: number }[] };

/** trayecto completo + tramo de cada punto (-1 = asfalto) + distancia acumulada en metros */
export function buildTrip(base: Pt[], access: Pt[][], legs: TripLeg[]) {
  const path = chain(base, access);
  const dirtFrom = Math.max(0, base.length - 1);
  const leg = path.map((p, i) => {
    if (i < dirtFrom) return -1;
    let best = -1, bd = Infinity;
    legs.forEach((l, li) => l.line.forEach((q) => { const d = dist(p, q); if (d < bd) { bd = d; best = li; } }));
    return bd < 400 ? best : -1;
  });
  // el punto del empalme pertenece al primer tramo de tierra
  if (dirtFrom < leg.length && leg[dirtFrom] < 0) leg[dirtFrom] = leg[dirtFrom + 1] ?? -1;
  const s = [0];
  for (let i = 1; i < path.length; i++) s.push(s[i - 1] + dist(path[i - 1], path[i]));
  return { path, leg, s, dirtFrom };
}
