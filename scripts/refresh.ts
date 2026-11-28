// pnpm db:refresh — recalcula clima, transitabilidad, agenda y alertas en Neon.
import { neon } from "@neondatabase/serverless";
import { refresh } from "../src/lib/refresh";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Falta DATABASE_URL");
refresh(neon(url)).then((s) => console.log(JSON.stringify(s, null, 2)));
