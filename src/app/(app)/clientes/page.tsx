import type { Metadata } from "next";
import { Placeholder } from "@/components/shell/Placeholder";

export const metadata: Metadata = { title: "Clientes y lotes · Surco" };

export default function ClientesPage() {
  return (
    <Placeholder
      eyebrow="Clientes y lotes"
      title="Clientes y lotes"
      body="Ficha de cada cliente con su lote, cómo llega el camión y la tira de días del acceso, y el alta de clientes dibujando el lote en el mapa."
      issue={13}
    />
  );
}
