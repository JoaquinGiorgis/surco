import type { Metadata, Viewport } from "next";
import ProducerFlow from "./ProducerFlow";

export const metadata: Metadata = {
  title: { absolute: "Surco · Tu retiro" },
  description: "Marcá tu lote y confirmá tu retiro antes de las lluvias.",
};

export const viewport: Viewport = { themeColor: "#0a0d0a", width: "device-width", initialScale: 1, viewportFit: "cover" };

// Link que el transportista manda por WhatsApp: /p/{token}
export default async function ProducerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ProducerFlow token={token} />;
}
