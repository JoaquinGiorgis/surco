import type { ReactNode } from "react";

/**
 * Panel de vidrio de una pantalla del shell.
 * - right (Panel del día, Plan IA): columna de 340/380 px (xl/2xl) a la derecha, de arriba a abajo (al lado del top bar).
 * - left (Ruta del día): misma columna pegada al sidebar, debajo del top bar.
 * Debajo de xl pasa a ocupar la parte de abajo de la pantalla como hoja.
 */
export function SidePanel({ side = "right", label, children, className = "" }: { side?: "left" | "right"; label: string; children: ReactNode; className?: string }) {
  // derecha: sube hasta la altura del top bar (el top bar le deja ese ancho libre, ver AppShell)
  const pos = side === "right" ? "xl:-top-14 xl:left-auto xl:right-0 xl:w-[340px] 2xl:w-[380px]" : "xl:top-0 xl:left-0 xl:right-auto xl:w-[340px] 2xl:w-[380px]";
  return (
    <section
      aria-label={label}
      className={`glass-dark rounded-panel pointer-events-auto absolute inset-x-0 bottom-0 top-[40%] flex flex-col overflow-y-auto p-5 ${pos} ${className}`}
    >
      {children}
    </section>
  );
}
