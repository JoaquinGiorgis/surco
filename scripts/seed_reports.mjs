// Reportes de ejemplo de la comunidad (fotos en public/reports, generadas con Nano Banana 2 por AI Gateway).
// Uso: node scripts/seed_reports.mjs   (lee DATABASE_URL de .env.local; borra los reportes de ejemplo anteriores)
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^DATABASE_URL=(.*)/);
  if (m) process.env.DATABASE_URL = m[1].replace(/^"|"$/g, "");
}
const sql = neon(process.env.DATABASE_URL);

const SEED = [
  { road: 762567072, status: "intransitable", photo: "/reports/intransitable.jpg", hours: 2, confirms: 4, author: "Chofer de Transportes Pampa",
    title: "Se anegó el bajo antes de La Esperanza", description: "Unos 300 m con agua de lado a lado. Una camioneta se quedó del otro lado. No entra un camión." },
  { road: 319920705, status: "complicado", photo: "/reports/complicado.jpg", hours: 6, confirms: 2, author: "Productor de El Trébol",
    title: "Huellas hondas y barro en el acceso", description: "Se pasa despacio con 4x4. Con camión cargado conviene esperar a mañana." },
  { road: 762568544, status: "pasable", photo: "/reports/pasable.jpg", hours: 1, confirms: 1, author: "La Celina",
    title: "Ya se secó, se pasa normal", description: "Quedan charcos en las orillas, el centro está firme." },
];

await sql.query(`DELETE FROM road_reports WHERE photo LIKE '/reports/%'`);
for (const s of SEED) {
  const [pt] = await sql.query(`SELECT ST_X(p) lng, ST_Y(p) lat FROM (SELECT ST_LineInterpolatePoint(ST_LineMerge(geom), 0.5) p FROM roads WHERE id = $1) x`, [s.road]);
  if (!pt) { console.log("sin camino", s.road); continue; }
  await sql.query(
    `INSERT INTO road_reports (lng,lat,road_id,status,title,description,photo,author,confirms,created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() - make_interval(hours => $10))`,
    [pt.lng, pt.lat, s.road, s.status, s.title, s.description, s.photo, s.author, s.confirms, s.hours],
  );
  console.log("ok", s.status, s.title);
}
