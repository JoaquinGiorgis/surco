import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArs, parseBcrPizarra } from "./bcr";

// Recorte real de la pizarra BCR (cotizaciones-locales-0) del 26/11/2026.
const HTML = `
<div class="table-responsive"><table class="table table-condensed table-striped">
  <thead><tr>
    <th>Fecha Negociación</th><th>Trading date</th>
    <th>26/11/2026</th><th>25/11/2026</th><th>24/11/2026</th><th>20/11/2026</th><th>19/11/2026</th>
  </tr></thead>
  <tbody>
    <tr><td>Soja</td><td>Soybean</td>
      <td>$ 570.000,00</td><td>$ 574.700,00</td><td>$ 570.000,00</td><td>$ 560.000,00</td><td>$ 550.000,00</td></tr>
    <tr><td>Sorgo</td><td>Grain sorghum</td><td>S/C</td><td>S/C</td><td>S/C</td><td>S/C</td><td>S/C</td></tr>
    <tr><td>Girasol</td><td>Sunseed</td><td>S/C</td><td>S/C</td><td>S/C</td><td>S/C</td><td>S/C</td></tr>
    <tr><td>Trigo</td><td>Wheat</td>
      <td>S/C</td><td>$ 303.000,00</td><td>$ 293.040,00</td><td>$ 298.490,00</td><td>$ 294.084,00</td></tr>
    <tr><td>Maíz</td><td>Yellow corn</td>
      <td>$ 270.725,00</td><td>$ 271.000,00</td><td>$ 272.448,00</td><td>$ 270.212,00</td><td>$ 272.000,00</td></tr>
  </tbody>
</table></div>`;

test("parseArs entiende el formato argentino y S/C", () => {
  assert.equal(parseArs("$ 570.000,00"), 570000);
  assert.equal(parseArs("$ 293.040,50"), 293040.5);
  assert.equal(parseArs("S/C"), null);
  assert.equal(parseArs(""), null);
});

test("parseBcrPizarra toma la rueda más reciente con precio de cada grano", () => {
  const quotes = parseBcrPizarra(HTML);
  assert.deepEqual(quotes, [
    { crop: "soja", arsT: 570000, date: "2026-11-26" },
    // trigo sin cotización el 26: usa el 25
    { crop: "trigo", arsT: 303000, date: "2026-11-25" },
    // "Maíz" con tilde
    { crop: "maiz", arsT: 270725, date: "2026-11-26" },
  ]);
  // girasol y sorgo todo S/C → no aparecen
  assert.ok(!quotes.some((q) => q.crop === "girasol"));
});

test("parseBcrPizarra devuelve [] si cambia la página", () => {
  assert.deepEqual(parseBcrPizarra("<html><body>mantenimiento</body></html>"), []);
});
