# Onboarding · Valentino (UI)

Todo lo que necesitás para arrancar sin pedir nada a nadie.

## Links
- **Producción:** https://surco-silk.vercel.app (se deploya solo con cada push a `main`)
- **Simulación 3D ya hecha:** https://surco-silk.vercel.app/3d
- **Figma:** https://www.figma.com/design/e2r8b4Gh00plK60mB0RISG
  - `01 · Componentes`: tokens, iconos y componentes.
  - `02 · App desktop`: las 7 pantallas.
  - `03 · Mobile productor`: el flujo del productor.
- **Tus issues:** #9 a #16. Orden: #9 design system → #10 shell → #11 panel → #12 agenda → #13 modales → #14 ruta → #15 mobile → #16 pulido.
- Research y pitch: [pitch-y-research.md](pitch-y-research.md)

## Correr local (2 comandos, sin secretos)
```bash
pnpm install   # copia los assets de Cesium y el worker de MapLibre a /public
pnpm dev
```
Si no tenés `DATABASE_URL`, **las rutas `/api/*` se redirigen solas a producción** (`next.config.ts`). Tenés datos reales desde el primer minuto. Sin token de Cesium, `/3d` usa la imagen satelital de Esri en lugar de Google 3D, y para trabajar la UI no cambia nada.

## Endpoints (todos GET salvo aclaración)
| Endpoint | Para qué pantalla | Qué devuelve |
|---|---|---|
| `/api/fleet` | Shell, Panel, Clientes | empresa, 18 camiones, 8 clientes con `lots[].ring` (polígono), lugares (pueblos, acopios, puertos, base) |
| `/api/roads?scenario=nino&date=YYYY-MM-DD` | Panel (mapa) | GeoJSON de 718 caminos con `properties.status` (`ok`/`riesgo`/`cortado`/`anegado`). Sin `date`, trae los 16 días en `properties.days` |
| `/api/schedule` | Panel (lista), Agenda | `summary` (tonnesAtRisk, usdAtStake, movedPickups, criticalDate, cutRoadsKm, scenario.label, dates) + `pickups[]` |
| `/api/plan` | Plan IA (drawer) | último plan de Opus 5.5: resumen, nivelRiesgo, acciones[{cuando, accion, porque, evitaArs}], mensajeChoferes, mensajeProductores, captions |
| `POST /api/plan` | Botón "Reprogramar con IA" | genera un plan nuevo (~45 s, mostrá un loading lindo) |
| `/api/producer/demo` | Modal cliente, Mobile | todo lo de un cliente: lote, tramos de acceso con fecha de corte y reapertura, 16 días, retiro, alertas, acciones |
| `/api/sim/demo?scenario=` | 3D | ya lo usa `/3d` |
| `/api/enso` | Chip El Niño | ONI de NOAA (+2.46) |

Los tipos están en `src/lib/logistics.ts`. Usalos en lugar de redefinirlos.

**Escenarios:** `nino` (default) = **"Réplica El Niño · abril 2024"**: la lluvia real de ese evento, re-fechada desde hoy. `base` = **"Pronóstico real"** (hoy está seco, todo verde). El chip del top bar tiene que dejar cambiar entre los dos, y en el texto siempre "Réplica El Niño · abr 2024", nunca "pronóstico El Niño".

## Diseño en código
- **Look Dark HUD:** vidrio oscuro sobre el mapa satelital.
  - Hay una clase provisoria `.hud` + `.hud-label` al final de `src/app/globals.css` (la usa `/3d`). Reemplazala por tu `.glass-dark` del #9 y actualizá `Sim3D.tsx`.
- **Colores:**
  - `grass #3CCB4E` (botón primario, **texto negro**), `ink #0A0D0A`, `on-dark #F4F7F2` (100/68/46 %)
  - `ok #1F9D47`, `warn #E89B00`, `cut #E0433F`, `water #2F7DF6`, `nino #FF6B1A`
- **Tipografía:** Helvetica Neue (en Figma está con Inter de sustituto). Números en mono.
- **Estados:** siempre ícono + texto. Íconos con `lucide-react`: `check`, `triangle-alert`, `x`, `droplet`.

## Trampas conocidas
- **MapLibre:** llamá `maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs")` antes de crear el mapa (ya está en `FieldMap.tsx`). Si no, Turbopack rompe con "Worker failed to load".
- **Imagen satelital del mapa 2D:** `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` (ver `FieldMap.tsx`).
- **`/3d` es full-screen y trae su propio HUD:** linkealo desde la nav, pero no lo metas dentro del layout con mapa de fondo.
- **Next 16 tiene cambios grandes:** antes de usar una API de Next, mirá `node_modules/next/dist/docs/` (lo dice `AGENTS.md`). Los `params` de rutas dinámicas son `Promise`.
- **Página vieja de productor:** `src/app/page.tsx` es la página vieja. Movela a `/productor-legacy` cuando armes el panel (#10).
- **Antes de cada push:** `pnpm typecheck && pnpm lint`.

## Lo que ya está hecho (no lo rehagas)
- Base de datos Neon/PostGIS con datos reales: 718 caminos de OSM, acopios reales, puertos y 8 lotes.
- Motor de transitabilidad, agenda de retiros y Plan IA con Opus 5.5.
- Simulación 3D en `/3d` con Google Photorealistic 3D Tiles.
- Deploy en Vercel con un cron diario que refresca clima y agenda.
