import { NextResponse } from "next/server";
import { FALLBACK_PRICES } from "@/lib/agro";
import type { Market } from "@/lib/types";

// Dólar mayorista en vivo (dolarapi.com). Precios de granos: TODO issue "Precios BCR en vivo".
export async function GET() {
  let usdArs = 1600;
  let usdSource = "estimado";
  try {
    const r = await fetch("https://dolarapi.com/v1/dolares/mayorista", { next: { revalidate: 3600 } });
    const j = await r.json();
    usdArs = j.venta;
    usdSource = "dolarapi.com · mayorista";
  } catch {}
  const market: Market = {
    usdArs,
    usdSource,
    prices: FALLBACK_PRICES,
    pricesSource: "Referencia pizarra Rosario (estimado, reemplazar por BCR)",
  };
  return NextResponse.json(market);
}
