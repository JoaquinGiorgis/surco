"use client";
import { CalendarDays, Map as MapIcon, Route, Users } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Component, useEffect } from "react";
import { ElNinoChip, Logo, NavItem } from "@/components/ui";
import LotSheet from "./LotSheet";
import { SurcoProvider, useSurco } from "./SurcoProvider";

const AppMap = dynamic(() => import("./AppMap"), { ssr: false });

const NAV = [
  { href: "/app", label: "Panel del día", icon: MapIcon },
  { href: "/app/agenda", label: "Agenda de retiros", icon: CalendarDays },
  { href: "/app/rutas", label: "Rutas", icon: Route },
  { href: "/app/clientes", label: "Clientes y lotes", icon: Users },
];

/** Shell de la app (Figma 01 · Panel del día): mapa satelital persistente + sidebar + barra superior. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SurcoProvider>
      <Shell>{children}</Shell>
    </SurcoProvider>
  );
}

class MapBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error("Mapa:", e); }
  render() {
    return this.state.failed
      ? <div className="absolute inset-0 bg-[url(/landing/bg-1-seco.webp)] bg-cover bg-center opacity-40" aria-hidden />
      : this.props.children;
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { fleet, summary } = useSurco();
  // demo: dejamos listo el recorrido 3D de La Celina (código de Cesium + snapshot) apenas abre la app
  useEffect(() => {
    const go = () => {
      (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = "/cesium";
      import("@/components/Sim3D");
      import("cesium");
      fetch("/demo/la-celina.json");
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(go); else setTimeout(go, 1500);
  }, []);
  // el plan IA muestra cuántas acciones urgentes hay
  return (
    <div className="fixed inset-0 overflow-hidden bg-ink-900 text-on-dark">
      {/* si el mapa falla (WebGL, worker, tiles), el resto de la app se sigue viendo */}
      <MapBoundary><AppMap /></MapBoundary>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(6,9,7,.55),rgba(6,9,7,0)_35%,rgba(6,9,7,0)_65%,rgba(6,9,7,.5))]" />

      <aside className="glass-dark absolute left-4 top-4 z-20 flex w-[232px] flex-col gap-1 rounded-panel px-3 pb-3 pt-5">
        <Link href="/" className="mb-5 px-2.5" aria-label="Surco, ir a la landing"><Logo /></Link>
        {NAV.map((n) => (
          <NavItem key={n.href} href={n.href} icon={n.icon} label={n.label} active={n.href === "/app" ? path === "/app" : path.startsWith(n.href)} />
        ))}
        <div className="mt-3 rounded-card bg-white/6 px-3.5 py-3">
          <p className="text-[15px] font-bold tracking-title">{fleet?.carrier.name ?? "Transportes Pampa"}</p>
          <p className="text-[13px] text-on-dark/68">{fleet ? `${fleet.trucks.length} camiones · ${fleet.clients.length} clientes` : "cargando…"}</p>
        </div>
      </aside>

      <TopBar oni={summary?.oni ?? null} />

      <main className="pointer-events-none absolute inset-0 z-10">{children}</main>
      <LotSheet />

      {/* la app de transportista es de escritorio: en pantallas chicas mandamos a la landing o al flujo del productor */}
      <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink-900/92 px-8 text-center backdrop-blur lg:hidden">
        <Logo />
        <p className="max-w-[32ch] text-[17px] leading-snug">El panel del transportista está pensado para una pantalla grande.</p>
        <div className="flex flex-col gap-2">
          <Link href="/p/demo" className="rounded-full bg-grass-500 px-5 py-3 text-[15px] font-bold text-ink-900">Ver la app del productor</Link>
          <Link href="/" className="rounded-full border border-white/20 px-5 py-3 text-[15px] font-bold">Volver a la landing</Link>
        </div>
      </div>
    </div>
  );
}

function TopBar({ oni }: { oni: number | null }) {
  const { summary } = useSurco();
  return (
    <div className="absolute left-[264px] right-[412px] top-5 z-20 flex flex-wrap items-center gap-2.5">
      <ElNinoChip oni={oni} />
      {summary && <span className="hidden text-[12px] text-on-dark/60 xl:inline">Actualizado {new Date(summary.at).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>}
    </div>
  );
}
