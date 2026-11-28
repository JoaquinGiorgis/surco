import type { Metadata } from "next";
import { PanelDelDia } from "@/components/panel/PanelDelDia";

export const metadata: Metadata = { title: "Panel del día · Surco" };

export default function PanelPage() {
  return <PanelDelDia />;
}
