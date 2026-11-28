"use client";
import type { ReactNode } from "react";
import { MapBackground } from "./MapBackground";
import { ShellProvider } from "./ShellContext";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

/**
 * Layout fijo 100vh (Figma 7-3): mapa full-bleed + sidebar + top bar.
 * Las pantallas se dibujan en `children` sobre el mapa; usan <SidePanel> para el panel lateral.
 * El área de contenido deja pasar el mouse al mapa (pointer-events-none) salvo en los paneles.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ShellProvider>
      <div className="fixed inset-0 overflow-hidden bg-ink-900 text-on-dark">
        <MapBackground />
        <Sidebar />
        <div className="pointer-events-none absolute inset-4 z-10 lg:left-[272px]">
          <div className="xl:pr-[356px] 2xl:pr-[396px]">
            <TopBar />
          </div>
          <main id="contenido" className="pointer-events-none absolute inset-0 top-14">
            {children}
          </main>
        </div>
      </div>
    </ShellProvider>
  );
}
