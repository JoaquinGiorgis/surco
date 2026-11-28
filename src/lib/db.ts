import { neon } from "@neondatabase/serverless";

// Neon (Vercel Marketplace). DATABASE_URL lo inyecta Vercel; en local está en .env.local.
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Falta DATABASE_URL (vercel env pull)");

export const sql = neon(url);
