import type { NextConfig } from "next";

// Sin DATABASE_URL (ej. Valentino trabajando sólo UI) las /api/* se sirven desde producción:
// datos reales sin compartir secretos. Con DATABASE_URL (vercel env pull) corren locales.
const PROD = process.env.SURCO_API_ORIGIN ?? "https://surco-silk.vercel.app";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    if (process.env.DATABASE_URL) return [];
    return { beforeFiles: [{ source: "/api/:path*", destination: `${PROD}/api/:path*` }], afterFiles: [], fallback: [] };
  },
};

export default nextConfig;
