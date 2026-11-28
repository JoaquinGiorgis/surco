import type { Metadata } from "next";
import { Placeholder } from "@/components/shell/Placeholder";

export const metadata: Metadata = { title: "Ruta del día · Surco" };

export default function RutasPage() {
  return (
    <Placeholder
      side="left"
      eyebrow="Ruta del día"
      title="Rutas"
      body="Ruta sugerida contra la más corta: km de tierra, tiempo y fecha de corte, paradas hasta el puerto y el envío al chofer."
      issue={14}
    />
  );
}
