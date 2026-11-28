import { NextRequest, NextResponse } from "next/server";

/**
 * Detección de cultivo del lote.
 * HOY: mock. OBJETIVO (issue "Cultivo por satélite"):
 *   1. Mapa Nacional de Cultivos INTA (campaña más reciente) → muestrear la clase en el polígono
 *   2. Serie NDVI Sentinel-2 (Copernicus Statistical API) → fenología
 *   3. Claude Opus 5.5 con imagen true-color + curva NDVI → cultivo + confianza
 */
export async function POST(req: NextRequest) {
  const { ring } = await req.json();
  return NextResponse.json({
    crop: "soja",
    confidence: 0.82,
    source: "mock",
    ndvi: [0.21, 0.24, 0.3, 0.38, 0.47, 0.55],
    ringPoints: Array.isArray(ring) ? ring.length : 0,
  });
}
