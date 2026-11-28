// Copia los assets estáticos de Cesium a /public/cesium (Workers, Assets, Widgets, ThirdParty)
import { cpSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/cesium/Build/Cesium";
const dst = "public/cesium";
if (!existsSync(src)) process.exit(0);
mkdirSync(dst, { recursive: true });
for (const d of ["Workers", "Assets", "Widgets", "ThirdParty"]) cpSync(`${src}/${d}`, `${dst}/${d}`, { recursive: true });
// MapLibre 6: el worker es un módulo ESM aparte que Turbopack no empaqueta → servirlo estático
cpSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/maplibre-gl-worker.mjs");
console.log("cesium assets -> public/cesium · maplibre worker -> public/");
