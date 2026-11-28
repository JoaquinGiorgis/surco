import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const description =
  "Surco pronostica qué caminos rurales de tierra se cortan por la lluvia de El Niño en los próximos 16 días y planifica los retiros de granos para que los camiones salgan antes. Para transportistas y acopios de la zona núcleo.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  title: { default: "Surco · El Niño corta caminos. Surco te dice cuáles y cuándo.", template: "%s · Surco" },
  description,
  applicationName: "Surco",
  keywords: ["El Niño", "caminos rurales", "logística de granos", "transporte de cereales", "acopio", "zona núcleo", "pronóstico de lluvia", "agro"],
  openGraph: {
    type: "website",
    locale: "es_AR",
    siteName: "Surco",
    title: "El Niño corta caminos. Surco te dice cuáles y cuándo.",
    description,
  },
  twitter: {
    card: "summary_large_image",
    title: "El Niño corta caminos. Surco te dice cuáles y cuándo.",
    description,
  },
  icons: { icon: "/icon.svg", apple: "/brand/appicon-1024.png" },
};

export const viewport: Viewport = { themeColor: "#0A0D0A" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
