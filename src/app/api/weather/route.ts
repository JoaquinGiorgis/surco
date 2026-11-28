import { NextRequest, NextResponse } from "next/server";
import { ninoRainFactor } from "@/lib/agro";
import type { WeatherDay } from "@/lib/types";

// Open-Meteo: gratis, sin API key. 16 días de pronóstico.
export async function GET(req: NextRequest) {
  const lat = req.nextUrl.searchParams.get("lat") ?? "-33.07";
  const lng = req.nextUrl.searchParams.get("lng") ?? "-60.91";
  const oni = Number(req.nextUrl.searchParams.get("oni") ?? "0");
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&daily=precipitation_sum,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,et0_fao_evapotranspiration` +
    `&hourly=soil_moisture_0_to_1cm&forecast_days=16&timezone=America%2FArgentina%2FBuenos_Aires`;
  const r = await fetch(url, { next: { revalidate: 1800 } });
  if (!r.ok) return NextResponse.json({ error: "open-meteo " + r.status }, { status: 502 });
  const j = await r.json();
  const f = ninoRainFactor(oni);
  const days: WeatherDay[] = j.daily.time.map((date: string, i: number) => {
    const sm = (j.hourly.soil_moisture_0_to_1cm as (number | null)[])
      .slice(i * 24, i * 24 + 24)
      .filter((v): v is number => v != null);
    return {
      date,
      precipMm: j.daily.precipitation_sum[i] ?? 0,
      tMax: j.daily.temperature_2m_max[i],
      tMin: j.daily.temperature_2m_min[i],
      gustKmh: j.daily.wind_gusts_10m_max[i] ?? 0,
      et0Mm: j.daily.et0_fao_evapotranspiration[i] ?? 0,
      soilMoisture: sm.length ? sm.reduce((a, b) => a + b, 0) / sm.length : 0.3,
      precipNinoMm: Math.round((j.daily.precipitation_sum[i] ?? 0) * f * 10) / 10,
    };
  });
  return NextResponse.json({ days, ninoFactor: f, source: "Open-Meteo" });
}
