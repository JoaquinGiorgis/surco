import { sql } from "@/lib/db";

/** Semáforo de un reporte de la comunidad (tipo Waze) y cómo pinta el camino en el mapa. */
export const REPORT_STATUS = ["pasable", "complicado", "intransitable"] as const;
export type ReportStatus = (typeof REPORT_STATUS)[number];

export interface RoadReport {
  id: number;
  lngLat: [number, number];
  roadId: number | null;
  roadName: string | null;
  status: ReportStatus;
  title: string;
  description: string;
  photo: string | null;
  author: string;
  createdAt: string;
  confirms: number;
  gone: number;
}

type Row = Record<string, unknown>;
export const q = (text: string, params: unknown[] = []) => sql.query(text, params) as Promise<Row[]>;

let ready: Promise<unknown> | null = null;
/** La tabla se crea sola la primera vez (igual que `runs`). */
export function ensureTable() {
  ready ??= q(`CREATE TABLE IF NOT EXISTS road_reports (
    id serial PRIMARY KEY,
    lng float8 NOT NULL, lat float8 NOT NULL,
    road_id bigint,
    status text NOT NULL CHECK (status IN ('pasable','complicado','intransitable')),
    title text NOT NULL, description text NOT NULL DEFAULT '',
    photo text, author text NOT NULL DEFAULT 'Anónimo',
    confirms int NOT NULL DEFAULT 0, gone int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  )`).catch((e) => { ready = null; throw e; });
  return ready;
}

export const toReport = (r: Row): RoadReport => ({
  id: Number(r.id),
  lngLat: [Number(r.lng), Number(r.lat)],
  roadId: r.road_id == null ? null : Number(r.road_id),
  roadName: (r.road_name as string) ?? null,
  status: r.status as ReportStatus,
  title: r.title as string,
  description: r.description as string,
  photo: (r.photo as string) ?? null,
  author: r.author as string,
  createdAt: new Date(r.created_at as string).toISOString(),
  confirms: Number(r.confirms),
  gone: Number(r.gone),
});

/** Un reporte sale del mapa cuando la comunidad dice que "ya no está" (2 votos más que los que lo confirman) o pasaron 7 días. */
export const ACTIVE = `created_at > now() - interval '7 days' AND gone < confirms + 2`;
