import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { sql } from "@/lib/db";
import { getFleet, getPickups, lastRun } from "@/lib/queries";
import { dayLabel } from "@/lib/scheduler";

export const maxDuration = 120;

const client = new Anthropic();

const PlanSchema = z.object({
  resumen: z.string().describe("2-3 oraciones para el dueño de la empresa de transporte: qué pasa esta semana y qué está en juego"),
  nivelRiesgo: z.enum(["bajo", "medio", "alto", "critico"]),
  acciones: z.array(
    z.object({
      cuando: z.string().describe("ej. 'Hoy', 'Lun 30', 'Jue 03'"),
      accion: z.string().describe("imperativo, concreto, con clientes/camiones/lugares reales del input"),
      porque: z.string().describe("una oración con el dato que lo justifica (mm, km de tierra, fecha de corte)"),
      evitaArs: z.number().describe("pesos argentinos que se evitan perder; 0 si no aplica"),
    }),
  ).describe("4 a 6 acciones ordenadas por urgencia"),
  mensajeChoferes: z.string().describe("mensaje de WhatsApp corto para el grupo de choferes, con días y horarios"),
  mensajeProductores: z.string().describe("mensaje de WhatsApp para los productores afectados"),
  captions: z.array(z.object({ dia: z.number().int(), texto: z.string().describe("máx 110 caracteres, describe lo que se ve ese día en el timelapse 3D") }))
    .describe("una caption por día clave del horizonte (índice 0 = hoy)"),
});
export type Plan = z.infer<typeof PlanSchema>;

const SYSTEM = `Sos el jefe de tráfico de una empresa de transporte de granos de la zona núcleo (Casilda, sur de Santa Fe) y conocés los caminos rurales al detalle.
Te pasan la agenda de retiros que calculó el sistema, el estado de los caminos de tierra día a día y el escenario de lluvia.
Tu trabajo: convertir eso en un plan de acción para esta semana que un dueño de transporte entienda en 30 segundos.
- Usá SÓLO los datos del input (clientes, lotes, toneladas, fechas, camiones, puertos). No inventes lluvias ni lugares.
- Pensá en lo que de verdad le duele: camiones parados (estadía FeTrA ≈ $216.000 por día por camión), turnos STOP perdidos en puerto, grano que queda en el campo y pierde calidad.
- Si la flota no alcanza antes del corte, decilo y proponé alternativas concretas (silo bolsa en loma, sumar fleteros, priorizar).
- Castellano rioplatense, directo, sin jerga innecesaria. Fechas como "lun 30", "jue 03".
- La lluvia es el pronóstico de los próximos 16 días (Open-Meteo) sobre estos caminos. No hables de escenarios ni de réplicas: es lo que viene.`;

async function buildInput() {
  const [run, pickups, fleet] = await Promise.all([lastRun(), getPickups(), getFleet()]);
  const lotInfo = Object.fromEntries(fleet.clients.flatMap((c) => c.lots.map((l) => [l.id, { cliente: c.farm, productor: c.producer, lote: l.name, cultivo: l.crop, toneladas: l.tonnes, kmTierra: l.dirtKm }])));
  const cuts = (await sql.query(
    `SELECT l.id, to_char(min(s.date) FILTER (WHERE s.status IN ('cortado','anegado')),'YYYY-MM-DD') corte
     FROM lots l LEFT JOIN road_status s ON s.road_id = ANY(l.access_road_ids) AND s.scenario='base' GROUP BY l.id`,
  )) as { id: string; corte: string | null }[];
  const rain = (await sql.query(
    `SELECT to_char(date,'YYYY-MM-DD') date, round(avg(rain_mm),1)::float8 mm FROM weather_days GROUP BY date ORDER BY date`,
  )) as { date: string; mm: number }[];
  return {
    hoy: run?.dates[0],
    escenario: { label: "Pronóstico 16 días", source: "Open-Meteo" },
    elNino: { oni: run?.oni, temporada: run?.season },
    resumenSistema: run && { toneladasEnJuego: run.tonnesAtStake, toneladasQueNoLlegan: run.tonnesAtRisk, usdEnJuego: run.usdAtStake, retirosAdelantados: run.movedPickups, diaCritico: run.criticalDate && dayLabel(run.criticalDate), kmCortadosDiaCritico: run.cutRoadsKm },
    lluviaPromedioPorDia: rain.map((r, i) => ({ dia: i, fecha: dayLabel(r.date), mm: r.mm })),
    flota: { empresa: fleet.carrier.name, camiones: fleet.trucks.length, capacidadT: 30 },
    clientes: Object.entries(lotInfo).map(([id, v]) => ({ ...v, corteAcceso: cuts.find((c) => c.id === id)?.corte ? dayLabel(cuts.find((c) => c.id === id)!.corte!) : "sin corte" })),
    agenda: pickups.map((p) => ({ fecha: dayLabel(p.date), ventana: `${p.from}-${p.to}`, ...lotInfo[p.lotId], camiones: p.truckIds.length, toneladas: p.tonnes, destino: p.destinationName, estado: p.status, adelantadoPorElNino: p.movedByNino })),
  };
}

async function ensureTable() {
  await sql.query(`CREATE TABLE IF NOT EXISTS plans (id serial PRIMARY KEY, at timestamptz DEFAULT now(), plan jsonb NOT NULL, model text)`);
}

// GET: último plan generado (instantáneo para la demo). POST: genera uno nuevo con Opus 5.5.
export async function GET() {
  await ensureTable();
  const [row] = (await sql.query(`SELECT at, plan, model FROM plans ORDER BY id DESC LIMIT 1`)) as { at: string; plan: Plan; model: string }[];
  return row ? Response.json({ ...row.plan, generatedAt: row.at, model: row.model }) : Response.json({ error: "todavía no hay plan; hacé POST" }, { status: 404 });
}

export async function POST() {
  await ensureTable();
  const input = await buildInput();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(PlanSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `Datos de la semana (JSON):\n${JSON.stringify(input)}` }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return Response.json({ error: "sin plan", stop_reason: response.stop_reason }, { status: 502 });
    }
    await sql.query(`INSERT INTO plans (plan, model) VALUES ($1::jsonb, $2)`, [JSON.stringify(response.parsed_output), response.model]);
    return Response.json({ ...response.parsed_output, generatedAt: new Date().toISOString(), model: response.model });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return Response.json({ error: "rate limit" }, { status: 429 });
    if (e instanceof Anthropic.APIError) return Response.json({ error: e.message }, { status: e.status ?? 500 });
    throw e;
  }
}
