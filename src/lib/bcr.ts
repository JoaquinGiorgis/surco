// Pizarra de la Cámara Arbitral de Cereales de Rosario (BCR).
// La página es HTML server-rendered: una tabla con los últimos 5 días hábiles en $/t, el más reciente primero.
// Sin imports con alias para poder testearla con `node --test`.
import type { CropId } from "./types";

export const BCR_PIZARRA_URL = "https://www.bcr.com.ar/es/mercados/mercado-de-granos/cotizaciones/cotizaciones-locales-0";

export interface BcrQuote {
  crop: CropId;
  arsT: number; // $/t
  date: string; // YYYY-MM-DD de la rueda
}

const CROPS: Record<string, CropId> = { soja: "soja", trigo: "trigo", maiz: "maiz", girasol: "girasol" };

const text = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const cells = (row: string, tag: "td" | "th") => [...row.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => text(m[1]));

/** "$ 570.000,00" → 570000. "S/C" (sin cotización) o vacío → null. */
export function parseArs(s: string): number | null {
  const n = Number(s.replace(/[$\s.]/g, "").replace(",", "."));
  return s.includes("$") && Number.isFinite(n) && n > 0 ? n : null;
}

/** dd/mm/yyyy → yyyy-mm-dd */
const iso = (dmy: string) => dmy.split("/").reverse().join("-");

/** Último precio cotizado de cada grano que nos interesa (los "S/C" se saltean). */
export function parseBcrPizarra(html: string): BcrQuote[] {
  const table = html.match(/<table[^>]*>([\s\S]*?)<\/table>/)?.[1];
  if (!table) return [];
  const head = table.match(/<thead[^>]*>([\s\S]*?)<\/thead>/)?.[1] ?? "";
  const dates = cells(head, "th").filter((h) => /^\d{2}\/\d{2}\/\d{4}$/.test(h)).map(iso);
  const body = table.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/)?.[1] ?? "";

  const quotes: BcrQuote[] = [];
  for (const [, row] of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const [name, , ...values] = cells(row, "td");
    const crop = CROPS[norm(name ?? "")];
    if (!crop) continue;
    // columnas alineadas con las fechas; nos quedamos con la rueda más reciente que tenga precio
    const best = values
      .map((v, i) => ({ arsT: parseArs(v), date: dates[i] }))
      .filter((q): q is { arsT: number; date: string } => q.arsT !== null && !!q.date)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (best) quotes.push({ crop, ...best });
  }
  return quotes;
}
