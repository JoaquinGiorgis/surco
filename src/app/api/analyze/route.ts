import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const maxDuration = 120;

const client = new Anthropic();

const AnalysisSchema = z.object({
  resumen: z.string().describe("2-3 oraciones, en lenguaje de productor, qué le pasa al lote y qué está en juego"),
  nivelRiesgo: z.enum(["bajo", "medio", "alto", "critico"]),
  alertas: z.array(z.object({ titulo: z.string(), detalle: z.string(), dia: z.number().int() })),
  planAccion: z.array(
    z.object({
      accion: z.string(),
      porque: z.string(),
      cuando: z.enum(["hoy", "esta_semana", "antes_del_evento", "despues_del_evento"]),
      usdEvitables: z.number(),
    }),
  ),
  captions: z.array(z.object({ dia: z.number().int(), texto: z.string().describe("máx 90 caracteres, para el timelapse 3D") })),
});

const SYSTEM = `Sos un ingeniero agrónomo de la zona núcleo (Rosario, sur de Santa Fe) especialista en gestión de riesgo climático y El Niño.
Recibís: el lote (cultivo, hectáreas, días desde siembra), el estado ENSO (ONI de NOAA), el pronóstico de 16 días (Open-Meteo) con y sin el amplificador de lluvias de El Niño, la simulación de impacto día a día y los precios.
Tu trabajo es PREVENIR y GESTIONAR: anticipar qué va a pasar en el lote, y dar un plan de acción concreto y priorizado (drenaje/canales, adelantar o postergar labores, cosecha anticipada, logística de salida antes de que se corten caminos rurales, almacenaje en silo bolsa en lomas, fungicidas por humedad, resiembra, etc.).
Hablá como le habla un agrónomo a un productor: directo, sin jerga innecesaria, en castellano rioplatense. Cuantificá en USD y quintales cuando puedas, basándote SOLO en los números que te pasan. No inventes datos meteorológicos.
Las captions describen lo que se ve en el lote en ese día del timelapse (agua, vuelco, color del cultivo).`;

export async function POST(req: NextRequest) {
  const payload = await req.json();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(AnalysisSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `Datos del lote y del clima (JSON):\n${JSON.stringify(payload)}` }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return NextResponse.json({ error: "sin análisis", stop_reason: response.stop_reason }, { status: 502 });
    }
    return NextResponse.json(response.parsed_output);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "rate limit" }, { status: 429 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
    throw e;
  }
}
