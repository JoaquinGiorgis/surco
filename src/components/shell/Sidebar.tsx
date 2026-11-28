"use client";
import { Box, CalendarDays, Map as MapIcon, Route, Sparkles, Users, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Logo, NavItem } from "@/components/ui";
import { useShell } from "./ShellContext";

export const NAV = [
  { href: "/", icon: MapIcon, label: "Panel del día" },
  { href: "/agenda", icon: CalendarDays, label: "Agenda de retiros" },
  { href: "/rutas", icon: Route, label: "Rutas" },
  { href: "/clientes", icon: Users, label: "Clientes y lotes" },
  { href: "/3d", icon: Box, label: "Simulación 3D" }, // full-screen, fuera del layout con mapa
  { href: "/plan", icon: Sparkles, label: "Plan IA" },
] as const;

/** Sidebar glass de 240 px (Figma 7-3). Debajo de lg es un drawer que abre el botón de menú del top bar. */
export function Sidebar() {
  const pathname = usePathname();
  const { fleet, ok, navOpen, setNavOpen } = useShell();

  // cerrar el drawer al navegar o con Escape
  useEffect(() => setNavOpen(false), [pathname, setNavOpen]);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen, setNavOpen]);

  const clients = fleet?.clients.length;
  const trucks = fleet?.trucks.length;

  return (
    <>
      {navOpen && <div className="fixed inset-0 z-30 bg-ink-900/60 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden />}
      <aside
        id="app-nav"
        className={`glass-dark rounded-panel absolute bottom-4 left-4 top-4 z-40 flex w-60 flex-col p-3 max-lg:bg-ink-900/94! transition-transform motion-reduce:transition-none lg:translate-x-0 ${
          navOpen ? "translate-x-0" : "-translate-x-[calc(100%+2rem)]"
        }`}
      >
        <div className="flex items-center justify-between px-2 py-3">
          <Logo />
          <button type="button" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10 lg:hidden" onClick={() => setNavOpen(false)} aria-label="Cerrar menú">
            <X size={18} aria-hidden />
          </button>
        </div>
        <nav aria-label="Principal" className="mt-2 space-y-1">
          {NAV.map((n) => (
            <NavItem key={n.href} href={n.href} icon={n.icon} label={n.label} active={n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)} />
          ))}
        </nav>
        <div className="mt-auto rounded-card bg-white/6 p-3.5">
          <p className="text-[17px] font-bold">{fleet?.carrier.name ?? (ok.fleet === false ? "Tu empresa" : "…")}</p>
          <p className="text-[13px] text-on-dark/68">
            {fleet ? `${trucks} camiones · ${clients} clientes` : ok.fleet === false ? "No pudimos cargar la flota" : "Cargando flota…"}
          </p>
        </div>
      </aside>
    </>
  );
}
