import type { Metadata } from "next";
import { Placeholder } from "@/components/shell/Placeholder";

export const metadata: Metadata = { title: "Plan IA · Surco" };

export default function PlanPage() {
  return (
    <Placeholder
      eyebrow="Plan de la semana · Opus 5.5"
      title="Plan IA"
      body="El plan de Claude Opus 5.5 sobre la agenda y los cortes: resumen, acciones con su ahorro y los mensajes para choferes y productores (/api/plan)."
      issue={12}
    />
  );
}
