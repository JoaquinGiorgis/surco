"use client";
import { useState } from "react";
import { Segmented } from "@/components/ui";

export function SegmentedDemo() {
  const [v, setV] = useState("2026-12-05");
  return (
    <Segmented
      label="Día del mapa (ejemplo)"
      value={v}
      onChange={setV}
      options={[
        { value: "2026-11-28", label: "Hoy" },
        { value: "2026-11-29", label: "Mañana" },
        { value: "2026-12-05", label: "Sáb 05", ariaLabel: "sábado 5, día con más caminos cortados" },
        { value: "all", label: "16 días" },
      ]}
    />
  );
}
