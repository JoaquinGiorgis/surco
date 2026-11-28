import type { Metadata } from "next";
import { Placeholder } from "@/components/shell/Placeholder";

export const metadata: Metadata = { title: "Agenda de retiros · Surco" };

export default function AgendaPage() {
  return (
    <Placeholder
      eyebrow="Agenda · 7 días"
      title="Agenda de retiros"
      body="Grilla de camiones por día con los retiros reprogramados por El Niño, los confirmados, los que están en riesgo y las descargas en puerto."
      issue={12}
    />
  );
}
