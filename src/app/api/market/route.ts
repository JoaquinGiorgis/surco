import { NextResponse } from "next/server";
import { FALLBACK_PRICES } from "@/lib/agro";
import { BCR_PIZARRA_URL, parseBcrPizarra } from "@/lib/bcr";
import type { CropId, Market } from "@/lib/types";

const HOUR = 3600;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// Dólar mayorista (dolarapi.com) + pizarra Cámara Arbitral de Rosario (BCR) en $/t → USD/t. Cache 1 h.
export async function GET() {
  let usdArs = 1600;
  let usdSource = "estimado";
  try {
    const r = await fetch("https://dolarapi.com/v1/dolares/mayorista", { next: { revalidate: HOUR } });
    const j = await r.json();
    if (Number(j.venta) > 0) {
      usdArs = Number(j.venta);
      usdSource = "dolarapi.com · mayorista";
    }
  } catch {}

  const prices: Record<CropId, number> = { ...FALLBACK_PRICES };
  let pricesSource = "Referencia pizarra Rosario (estimado: BCR no disponible)";
  try {
    const r = await fetch(BCR_PIZARRA_URL, { next: { revalidate: HOUR }, headers: { "user-agent": "Mozilla/5.0 (Surco)" } });
    if (!r.ok) throw new Error(`BCR ${r.status}`);
    const quotes = parseBcrPizarra(await r.text());
    if (quotes.length) {
      for (const q of quotes) prices[q.crop] = Math.round(q.arsT / usdArs);
      const last = quotes.map((q) => q.date).sort().at(-1)!;
      const missing = (Object.keys(FALLBACK_PRICES) as CropId[]).filter((c) => !quotes.some((q) => q.crop === c));
      pricesSource = `BCR pizarra ${ddmm(last)}` + (missing.length ? ` · ${missing.join(", ")} sin cotización (referencia)` : "");
    }
  } catch {}

  const market: Market = { usdArs, usdSource, prices, pricesSource };
  return NextResponse.json(market);
}
