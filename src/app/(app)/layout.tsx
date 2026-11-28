import { AppShell } from "@/components/shell/AppShell";

// Shell de la app (#10): el mapa y la navegación persisten entre /, /agenda, /rutas, /clientes y /plan.
// /3d queda afuera (full-screen con su propio HUD) y /landing también.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
