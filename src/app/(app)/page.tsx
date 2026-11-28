import type { Metadata } from "next";
import { Placeholder } from "@/components/shell/Placeholder";

export const metadata: Metadata = { title: "Panel del día · Surco" };

export default function PanelPage() {
  return (
    <Placeholder
      eyebrow="Retiros recomendados · semana"
      title="Panel del día"
      body="Acá va el mapa de transitabilidad coloreado por el día elegido arriba, los pins por prioridad y los retiros recomendados con sus KPIs."
      issue={11}
    />
  );
}
