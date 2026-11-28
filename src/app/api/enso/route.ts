import { NextResponse } from "next/server";
import type { EnsoStatus } from "@/lib/types";

// NOAA CPC Oceanic Niño Index (ONI). Texto plano, sin key.
export async function GET() {
  try {
    const r = await fetch("https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt", { next: { revalidate: 86400 } });
    const lines = (await r.text()).trim().split("\n").slice(1);
    const history = lines.slice(-12).map((l) => {
      const [seas, yr, , anom] = l.trim().split(/\s+/);
      return { season: `${seas} ${yr}`, oni: Number(anom) };
    });
    const last = history[history.length - 1];
    const a = Math.abs(last.oni);
    const status: EnsoStatus = {
      oni: last.oni,
      season: last.season,
      phase: last.oni >= 0.5 ? "nino" : last.oni <= -0.5 ? "nina" : "neutral",
      strength: a < 0.5 ? "neutral" : a < 1 ? "debil" : a < 1.5 ? "moderado" : a < 2 ? "fuerte" : "muy fuerte",
      history,
    };
    return NextResponse.json(status);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
