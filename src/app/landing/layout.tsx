import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Surco · El Niño corta caminos" },
  description: "Pronóstico de transitabilidad de caminos rurales a 16 días para transportistas y acopios de la zona núcleo. Sacá la cosecha antes de que el agua cierre el acceso.",
  openGraph: { images: ["/landing/bg-1-seco.webp"] },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
