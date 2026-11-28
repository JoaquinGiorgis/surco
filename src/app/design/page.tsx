import {
  ArrowRight, Bell, Box, CalendarDays, Check, CloudRain, Droplet, Layers, Link as LinkIcon, Map as MapIcon, PenLine, Play, Plus, Route, Search,
  Sparkles, TriangleAlert, Truck, Users, X,
} from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { RoadStatus } from "@/lib/logistics";
import { Button, DayCell, ElNinoChip, IconButton, KPI, Logo, NavItem, PickupCard, StatusPill } from "@/components/ui";
import { DayStripDemo } from "./DayStripDemo";
import { SegmentedDemo } from "./SegmentedDemo";

export const metadata: Metadata = { title: "Design system · Surco" };

// Set de íconos del Figma (frame "Iconos"), en lucide-react.
const ICONS = [
  ["Map", MapIcon], ["CalendarDays", CalendarDays], ["Route", Route], ["Users", Users], ["Box", Box],
  ["Sparkles", Sparkles], ["Truck", Truck], ["CloudRain", CloudRain], ["TriangleAlert", TriangleAlert], ["Check", Check],
  ["X", X], ["Droplet", Droplet], ["Plus", Plus], ["ArrowRight", ArrowRight], ["Bell", Bell],
  ["Search", Search], ["Play", Play], ["Link", LinkIcon], ["Layers", Layers], ["PenLine", PenLine],
] as const;

const COLORS = [
  { token: "grass-500", hex: "#3CCB4E", use: "Marca, CTA primario", cls: "bg-grass-500" },
  { token: "grass-700", hex: "#14742B", use: "Marca oscura", cls: "bg-grass-700" },
  { token: "ink-900", hex: "#0A0D0A", use: "Fondo, texto sobre verde", cls: "bg-ink-900" },
  { token: "on-dark", hex: "#F4F7F2", use: "Texto (/80 · /68)", cls: "bg-on-dark" },
  { token: "ok", hex: "#1F9D47", use: "Transitable", cls: "bg-ok" },
  { token: "warn", hex: "#E89B00", use: "Riesgo", cls: "bg-warn" },
  { token: "cut", hex: "#E0433F", use: "Cortado", cls: "bg-cut" },
  { token: "water", hex: "#2F7DF6", use: "Anegado, puerto", cls: "bg-water" },
  { token: "nino", hex: "#FF6B1A", use: "El Niño", cls: "bg-nino" },
];

const RADII = [
  { token: "rounded-chip", px: "10" },
  { token: "rounded-card", px: "16" },
  { token: "rounded-panel", px: "24" },
  { token: "rounded-sheet", px: "32" },
  { token: "rounded-full", px: "pill" },
];

const STATUSES: RoadStatus[] = ["ok", "riesgo", "cortado", "anegado"];

// Ejemplos del frame "01 · Panel del día"
const CARDS = [
  { priority: 1, title: "Est. La Esperanza", detail: "Lote 4 · 38 km de tierra · 1.200 t trigo", cut: { status: "riesgo" as const, label: "Corta jue" }, date: "2026-12-01", from: "06:00", to: "14:00", trucks: 6 },
  { priority: 2, title: "Agro Don Bosco", detail: "Lote 2 · 22 km de tierra · 900 t trigo", cut: { status: "cortado" as const, label: "Corta mié" }, date: "2026-12-01", from: "14:00", to: "20:00", trucks: 4 },
  { priority: 3, title: "Coop. Bigand", detail: "Acopio · 12 km de tierra · 1.100 t", cut: { status: "riesgo" as const, label: "Corta jue" }, date: "2026-12-02", from: "07:00", to: "13:00", trucks: 5, movedByNino: true },
];

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-2.5 font-mono text-[12px] text-on-dark/68">{children}</p>;
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="min-w-0 rounded-panel glass-dark p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-h`} className="text-[22px] font-bold tracking-title">{title}</h2>
        {note && <p className="font-mono text-[12px] text-on-dark/68">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export default function DesignPage() {
  return (
    <div className="relative min-h-screen w-full text-on-dark">
      <div className="fixed inset-0 -z-10 bg-[url(/design/satelite.jpg)] bg-cover bg-center" aria-hidden />
      <div className="fixed inset-0 -z-10 bg-gradient-to-b from-ink-900/35 via-ink-900/55 to-ink-900/80" aria-hidden />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Logo className="text-[40px]" />
            <p className="mt-3 max-w-xl text-[15px] text-on-dark/80">
              Design system del Dark HUD (Figma: Componentes UI · Liquid Glass). Importá desde <code className="font-mono text-on-dark">@/components/ui</code>.
            </p>
          </div>
          <ElNinoChip oni={2.46} />
        </header>

        {/* ───────── Componentes UI (mismo orden que el frame de Figma) ───────── */}
        <Section id="componentes" title="Componentes UI" note="src/components/ui">
          <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
            <div className="min-w-0 space-y-7">
              <div>
                <Label>Button · primary · secondary · glass</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Button icon={ArrowRight}>Programar retiro</Button>
                  <Button variant="secondary" icon={ArrowRight}>Programar retiro</Button>
                  <Button variant="glass" icon={ArrowRight}>Programar retiro</Button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button size="sm" icon={Plus}>Nuevo retiro</Button>
                  <Button size="sm" variant="glass" icon={Sparkles}>Reprogramar con IA</Button>
                  <Button size="sm" disabled>Deshabilitado</Button>
                </div>
              </div>
              <div>
                <Label>Status/Camino · siempre ícono + texto</Label>
                <div className="flex flex-wrap gap-2">
                  {STATUSES.map((s) => <StatusPill key={s} status={s} />)}
                  <StatusPill status="riesgo" label="Corta jue" />
                </div>
              </div>
              <div>
                <Label>Nav/Item · inactivo · activo</Label>
                <div className="grid max-w-md gap-2 sm:grid-cols-2">
                  <NavItem href="/" icon={MapIcon} label="Panel del día" />
                  <NavItem href="/" icon={MapIcon} label="Panel del día" active />
                </div>
              </div>
              <div>
                <Label>Segmented · IconButton (top bar)</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <SegmentedDemo />
                  <IconButton icon={Search} label="Buscar cliente o lote" />
                  <IconButton icon={Bell} label="Notificaciones" badge={3} />
                  <IconButton icon={Layers} label="Capas del mapa" />
                </div>
              </div>
              <div>
                <Label>Pronóstico/Día · ok · riesgo · cortado · anegado</Label>
                <div className="flex flex-wrap gap-2">
                  {STATUSES.map((s) => <DayCell key={s} date="2026-12-02" rainMm={42} status={s} />)}
                </div>
              </div>
            </div>

            <div className="min-w-0 space-y-7">
              <div>
                <Label>Card/Retiro</Label>
                <PickupCard {...CARDS[0]} date="2026-12-02" from="08:00" to="12:00" trucks={4} detail="Lote 4 · Casilda · 38 km de tierra · 120 t trigo" />
              </div>
              <div>
                <Label>KPI</Label>
                <KPI label="Toneladas en riesgo" value="3.840 t" hint="en 14 clientes" className="max-w-[220px]" />
              </div>
              <div>
                <Label>Chip/ElNiño</Label>
                <div className="flex flex-wrap gap-2">
                  <ElNinoChip oni={2.46} />
                  <ElNinoChip oni={-0.61} />
                  <ElNinoChip oni={0.12} />
                </div>
              </div>
            </div>
          </div>
        </Section>

        {/* ───────── En contexto: Panel del día (Figma 7-3) ───────── */}
        <section aria-labelledby="contexto-h" className="space-y-3">
          <h2 id="contexto-h" className="px-1 text-[22px] font-bold tracking-title">En contexto · Panel del día</h2>
          <div className="grid gap-4 lg:grid-cols-[240px_1fr_380px]">
            <nav aria-label="Ejemplo de navegación" className="flex flex-col rounded-panel glass-dark p-3">
              <Logo className="px-2 py-3" />
              <div className="mt-2 space-y-1">
                <NavItem href="/" icon={MapIcon} label="Panel del día" active />
                <NavItem href="/agenda" icon={CalendarDays} label="Agenda de retiros" />
                <NavItem href="/rutas" icon={Route} label="Rutas" />
                <NavItem href="/clientes" icon={Users} label="Clientes y lotes" />
                <NavItem href="/3d" icon={Box} label="Simulación 3D" />
                <NavItem href="/plan" icon={Sparkles} label="Plan IA" />
              </div>
              <div className="mt-6 rounded-card bg-white/6 p-3.5 lg:mt-auto">
                <p className="text-[17px] font-bold">Transportes Pampa</p>
                <p className="text-[13px] text-on-dark/68">18 camiones · 42 clientes</p>
              </div>
            </nav>

            <div className="flex min-w-0 flex-col justify-end gap-4 lg:min-h-[640px]">
              <DayStripDemo />
            </div>

            <aside className="flex min-w-0 flex-col rounded-panel glass-dark p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-grass-500">Retiros recomendados · semana</p>
              <h3 className="mt-2 text-[30px] font-bold leading-[1.1] tracking-title">Sacá 3.840 t antes del jueves</h3>
              <p className="mt-2 text-[14px] leading-snug text-on-dark/80">
                Se esperan 78 mm el jue 03 (+70% por El Niño). 3 caminos de tierra a tus clientes quedan cortados hasta el domingo.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <KPI label="Ton. en riesgo" value="3.840 t" hint="4 clientes" />
                <KPI label="USD en juego" value="$1,3M" hint="grano + fletes" />
              </div>
              <div className="mt-3 space-y-2.5">
                {CARDS.map((c) => <PickupCard key={c.priority} {...c} />)}
              </div>
              <div className="mt-5 flex gap-2.5">
                <Button variant="glass" icon={Sparkles}>Plan IA</Button>
                <Button icon={ArrowRight} className="flex-1">Confirmar plan</Button>
              </div>
            </aside>
          </div>
        </section>

        {/* ───────── Tokens ───────── */}
        <Section id="iconos" title="Iconos" note="lucide-react">
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-10">
            {ICONS.map(([name, Icon]) => (
              <li key={name} className="flex flex-col items-center gap-2 rounded-chip p-3 text-center">
                <Icon size={24} strokeWidth={1.9} aria-hidden />
                <span className="font-mono text-[11px] text-on-dark/68">{name}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="colores" title="Colores" note="@theme · globals.css">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {COLORS.map((c) => (
              <li key={c.token} className="overflow-hidden rounded-card ring-1 ring-white/12">
                <div className={`h-14 ${c.cls}`} />
                <div className="bg-ink-900/70 p-3">
                  <p className="font-mono text-[13px] font-bold">{c.token}</p>
                  <p className="font-mono text-[12px] text-on-dark/68">{c.hex}</p>
                  <p className="mt-1 text-[12px] text-on-dark/68">{c.use}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section id="tipografia" title="Tipografía" note="Helvetica Neue · Geist Mono">
            <div className="space-y-3">
              <p className="text-[30px] font-bold leading-[1.1] tracking-title">Sacá 3.840 t antes del jueves</p>
              <p className="text-[17px] font-bold tracking-title">Camino a La Esperanza</p>
              <p className="text-[14px] text-on-dark/80">Cuerpo · on-dark/80: 78 mm previstos (+70% por El Niño).</p>
              <p className="text-[13px] text-on-dark/68">Secundario · on-dark/68</p>
              <p className="flex items-center gap-2 text-[13px] text-on-dark/68">
                <span className="h-3 w-3 rounded-full bg-on-dark/46" aria-hidden /> on-dark/46: sólo íconos y bordes (como texto no llega a AA, 4,4:1).
              </p>
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-on-dark/80">Label · 11 px · tracking 8%</p>
              <p className="font-mono text-[30px] font-bold tracking-[-0.02em]">3.840 t · $1,3M</p>
            </div>
          </Section>

          <Section id="radios" title="Radios y vidrio" note="glass-dark · glass-clear">
            <div className="flex flex-wrap items-end gap-3">
              {RADII.map((r) => (
                <div key={r.token} className="text-center">
                  <div className={`h-14 w-14 bg-white/12 ring-1 ring-white/20 ${r.token}`} />
                  <p className="mt-1 font-mono text-[11px] text-on-dark/68">{r.px}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-panel glass-dark p-4">
                <p className="text-[17px] font-bold">Dark HUD</p>
                <p className="text-[13px] text-on-dark/80">glass-dark · paneles</p>
              </div>
              <div className="rounded-panel glass-clear p-4">
                <p className="text-[17px] font-bold">Clear</p>
                <p className="text-[13px] text-on-dark/80">glass-clear · controles</p>
              </div>
            </div>
          </Section>
        </div>
      </main>
    </div>
  );
}
