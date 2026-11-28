"use client";
import { Box, CalendarDays, Map as MapIcon, Route, Sparkles, TriangleAlert, Users } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ElNinoChip, Logo, NavItem } from "@/components/ui";
import LotSheet from "./LotSheet";
import { SurcoProvider, useSurco, type DataIssue } from "./SurcoProvider";

const AppMap = dynamic(() => import("./AppMap"), { ssr: false });

const NAV = [
  { href: "/app", label: "Panel del día", icon: MapIcon },
  { href: "/app/agenda", label: "Agenda de retiros", icon: CalendarDays },
  { href: "/app/rutas", label: "Rutas", icon: Route },
  { href: "/app/clientes", label: "Clientes y lotes", icon: Users },
  { href: "/3d", label: "Simulación 3D", icon: Box },
  { href: "/app/plan", label: "Plan IA", icon: Sparkles },
];

/** Shell de la app (Figma 01 · Panel del día): mapa satelital persistente + sidebar + barra superior. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SurcoProvider>
      <Shell>{children}</Shell>
    </SurcoProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { fleet, oni, issues } = useSurco();
  // el plan IA muestra cuántas acciones urgentes hay
  return (
    <div className="fixed inset-0 overflow-hidden bg-ink-900 text-on-dark">
      <AppMap />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(6,9,7,.55),rgba(6,9,7,0)_35%,rgba(6,9,7,0)_65%,rgba(6,9,7,.5))]" />

      <aside className="glass-dark absolute bottom-4 left-4 top-4 z-20 flex w-[232px] flex-col gap-1 rounded-panel px-3 pb-4 pt-5">
        <Link href="/" className="mb-5 px-2.5" aria-label="Surco, ir a la landing"><Logo /></Link>
        {NAV.map((n) => (
          <NavItem key={n.href} href={n.href} icon={n.icon} label={n.label} active={n.href === "/app" ? path === "/app" : path.startsWith(n.href)} />
        ))}
        <div className="flex-1" />
        <DataNotice issues={issues} />
        <div className="rounded-card bg-white/6 px-3.5 py-3">
          <p className="text-[15px] font-bold tracking-title">{fleet?.carrier.name ?? "Transportes Pampa"}</p>
          <p className="text-[13px] text-on-dark/68">{fleet ? `${fleet.trucks.length} camiones · ${fleet.clients.length} clientes` : "cargando…"}</p>
        </div>
      </aside>

      <TopBar oni={oni} path={path} />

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

const fmtAt = (iso: string) => new Date(iso).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Aviso amable cuando una API no responde: qué dato es viejo (y de cuándo) o qué falta. */
function DataNotice({ issues }: { issues: DataIssue[] }) {
  if (!issues.length) return null;
  const stale = issues.filter((i) => i.cachedAt);
  const missing = issues.filter((i) => !i.cachedAt);
  return (
    <div role="status" className="mb-2 rounded-card border border-warn/55 bg-warn/12 px-3.5 py-3 text-[13px] leading-snug">
      <p className="flex items-center gap-1.5 font-bold">
        <TriangleAlert size={14} className="shrink-0 text-warn" aria-hidden /> Sin conexión con el servidor
      </p>
      {stale.map((i) => (
        <p key={i.source} className="mt-1 text-on-dark/80">
          {i.source.charAt(0).toUpperCase() + i.source.slice(1)}: copia del {fmtAt(i.cachedAt!)}
        </p>
      ))}
      {missing.length > 0 && <p className="mt-1 text-on-dark/80">No pudimos cargar {missing.map((i) => i.source).join(", ")}.</p>}
      <button type="button" onClick={() => location.reload()} className="mt-2 rounded-full border border-white/25 px-3 py-1 text-[12px] font-bold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-grass-500">
        Reintentar
      </button>
    </div>
  );
}

// espacio que deja el top bar a la derecha: el panel de cada pantalla (en el resto ocupa todo el ancho y entra en una fila a 1024 px)
const TOPBAR_RIGHT: Record<string, string> = {
  "/app": "flex right-[412px]", // panel de 380
  "/app/plan": "hidden xl:flex right-[532px]", // drawer de 500: debajo de xl no entra al lado
};

function TopBar({ oni, path }: { oni: number | null; path: string }) {
  const { scenario, setScenario, summary } = useSurco();
  return (
    <div className={`absolute left-[264px] top-5 z-20 flex-wrap items-center gap-2.5 ${TOPBAR_RIGHT[path] ?? "flex right-4"}`}>
      <ElNinoChip oni={oni} />
      <div className="glass-clear flex rounded-full p-1" role="radiogroup" aria-label="Escenario de lluvia">
        {([["nino", "Réplica El Niño · abr 2024"], ["base", "Pronóstico real"]] as const).map(([s, l]) => (
          <button key={s} role="radio" aria-checked={scenario === s} onClick={() => setScenario(s)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-bold transition ${scenario === s ? (s === "nino" ? "bg-nino text-ink-900" : "bg-grass-500 text-ink-900") : "text-on-dark/80 hover:text-on-dark"}`}>
            {l}
          </button>
        ))}
      </div>
      {summary && <span className="hidden text-[12px] text-on-dark/68 xl:inline">Actualizado {new Date(summary.at).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>}
    </div>
  );
}
