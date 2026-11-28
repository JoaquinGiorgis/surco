// Planificador de retiros: saca primero lo que se va a quedar aislado, con la flota disponible.
import type { RoadStatus } from "./logistics";
import { isBlocked, worst } from "./passability";

export interface SchedLot {
  id: string;
  clientId: string;
  tonnes: number;
  harvestReady: string | null;
  accessRoadIds: number[];
}

export interface SchedPickup {
  id: string;
  lotId: string;
  clientId: string;
  truckIds: string[];
  date: string;
  from: string;
  to: string;
  tonnes: number;
  destinationId: string;
  movedByNino: boolean;
  reason: string | null;
  status: "programado" | "en_riesgo";
}

export interface SchedResult {
  pickups: SchedPickup[];
  access: Record<string, { nino: RoadStatus[]; base: RoadStatus[]; cutIdx: number | null; baseCutIdx: number | null }>;
  remainingAtCut: Record<string, number>;
}

const TRUCK_T = 30;
const MAX_TRUCKS_PER_LOT_DAY = 8; // lo que puede cargar una cosechadora + tolva en un día
const PORTS = ["puerto-pgsm", "puerto-timbues", "puerto-san-lorenzo"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export const dayLabel = (iso: string) => {
  const d = new Date(iso + "T12:00:00-03:00");
  return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * @param dates   días del horizonte (YYYY-MM-DD)
 * @param status  roadId -> estados por día, escenario El Niño y base
 */
export function schedule(
  dates: string[],
  lots: SchedLot[],
  truckIds: string[],
  status: { nino: Map<number, RoadStatus[]>; base: Map<number, RoadStatus[]> },
): SchedResult {
  const access: SchedResult["access"] = {};
  for (const l of lots) {
    const series = (m: Map<number, RoadStatus[]>) =>
      dates.map((_, i) => l.accessRoadIds.reduce<RoadStatus>((acc, rid) => worst(acc, m.get(rid)?.[i] ?? "ok"), "ok"));
    const nino = series(status.nino);
    const base = series(status.base);
    const cutIdx = nino.findIndex(isBlocked);
    const baseCutIdx = base.findIndex(isBlocked);
    access[l.id] = { nino, base, cutIdx: cutIdx < 0 ? null : cutIdx, baseCutIdx: baseCutIdx < 0 ? null : baseCutIdx };
  }

  const remaining = new Map(lots.map((l) => [l.id, l.tonnes]));
  const remainingAtCut: Record<string, number> = {};
  const pickups: SchedPickup[] = [];
  let seq = 1;

  dates.forEach((date, d) => {
    // registrar lo que quedó adentro al momento del corte
    for (const l of lots) if (access[l.id].cutIdx === d) remainingAtCut[l.id] = remaining.get(l.id) ?? 0;

    let free = [...truckIds];
    const candidates = lots
      .filter((l) => (remaining.get(l.id) ?? 0) > 0)
      .filter((l) => !l.harvestReady || l.harvestReady <= date)
      .filter((l) => !isBlocked(access[l.id].nino[d]))
      .sort((a, b) => {
        const ua = access[a.id].cutIdx ?? 99, ub = access[b.id].cutIdx ?? 99;
        return ua - ub || (remaining.get(b.id) ?? 0) - (remaining.get(a.id) ?? 0);
      });

    candidates.forEach((l, k) => {
      if (!free.length) return;
      const urgent = access[l.id].cutIdx !== null && access[l.id].cutIdx! > d;
      // sin urgencia no gastamos flota en lo que puede esperar si hay urgentes en cola
      if (!urgent && k > 0 && candidates.slice(0, k).some((c) => access[c.id].cutIdx !== null)) return;
      const need = Math.ceil((remaining.get(l.id) ?? 0) / TRUCK_T);
      const n = Math.min(need, MAX_TRUCKS_PER_LOT_DAY, free.length);
      const assigned = free.slice(0, n);
      free = free.slice(n);
      const t = Math.min(remaining.get(l.id) ?? 0, n * TRUCK_T);
      remaining.set(l.id, (remaining.get(l.id) ?? 0) - t);

      const a = access[l.id];
      const moved = a.cutIdx !== null && (a.baseCutIdx === null || a.baseCutIdx > a.cutIdx);
      const reason = a.cutIdx !== null
        ? `El acceso se corta el ${dayLabel(dates[a.cutIdx])}${moved ? " por la lluvia extra de El Niño" : ""}: retiramos antes.`
        : null;
      const morning = k % 2 === 0;
      pickups.push({
        id: `r-${seq++}`,
        lotId: l.id,
        clientId: l.clientId,
        truckIds: assigned,
        date,
        from: morning ? "06:00" : "13:00",
        to: morning ? "14:00" : "20:00",
        tonnes: t,
        destinationId: PORTS[(seq - 1) % PORTS.length],
        movedByNino: moved,
        reason,
        status: "programado",
      });
    });
  });

  // lotes que el corte deja con grano adentro: retiro en riesgo (sugerir silo bolsa en loma)
  for (const l of lots) {
    const a = access[l.id];
    if (a.cutIdx !== null && (remainingAtCut[l.id] ?? 0) > 0) {
      pickups.push({
        id: `r-${seq++}`,
        lotId: l.id,
        clientId: l.clientId,
        truckIds: [],
        date: dates[a.cutIdx],
        from: "—",
        to: "—",
        tonnes: remainingAtCut[l.id],
        destinationId: PORTS[0],
        movedByNino: false,
        reason: `No alcanza la flota antes del corte: ${Math.round(remainingAtCut[l.id])} t quedan en el campo. Embolsar en loma.`,
        status: "en_riesgo",
      });
    }
  }
  return { pickups, access, remainingAtCut };
}
