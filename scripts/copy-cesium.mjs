// Copia los assets estáticos de Cesium a /public/cesium (Workers, Assets, Widgets, ThirdParty)
import { cpSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/cesium/Build/Cesium";
const dst = "public/cesium";
if (!existsSync(src)) process.exit(0);
mkdirSync(dst, { recursive: true });
for (const d of ["Workers", "Assets", "Widgets", "ThirdParty"]) cpSync(`${src}/${d}`, `${dst}/${d}`, { recursive: true });
console.log("cesium assets -> public/cesium");
