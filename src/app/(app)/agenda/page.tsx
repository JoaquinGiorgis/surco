import type { Metadata } from "next";
import { Agenda } from "@/components/agenda/Agenda";

export const metadata: Metadata = { title: "Agenda de retiros · Surco" };

export default function AgendaPage() {
  return <Agenda />;
}
