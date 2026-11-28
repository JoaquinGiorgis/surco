# Surco

**El Niño corta caminos. Surco te dice cuáles y cuándo, para que el grano salga antes.**

Herramienta para **empresas de transporte de granos y acopios** de la zona núcleo (Rosario, sur de Santa Fe). Pronostica con 16 días de anticipación qué caminos rurales de tierra se vuelven intransitables por lluvia, con la lluvia amplificada por El Niño, y arma la **agenda de retiros (día y hora por cliente)** y las **rutas** para sacar la carga antes del corte.

Aleph Hackathon Rosario · 28/11/2026 · Track **Logística**. Entrega 18:00 en Hacki, pitch 19:00.

## El problema (datos en [docs/pitch-y-research.md](docs/pitch-y-research.md))
- 80% del grano viaja en camión, y cada viaje arranca por un camino de tierra que se corta con +30 mm de lluvia.
- El Niño está activo con ONI +2.46. La BCR proyecta lluvias +70% en noviembre y +90% en diciembre en la región núcleo.
- La cosecha de trigo va en 10% contra 40% del año pasado.
- Un camión parado cuesta ~$216.000 por día, más el turno STOP perdido en puerto.
- Nadie **pronostica** la transitabilidad: hoy se enteran cuando el camino ya se cortó.

## Diseño
- Figma: https://www.figma.com/design/e2r8b4Gh00plK60mB0RISG
- Look **Dark HUD**: vidrio oscuro sobre mapa satelital, verde pasto `#3CCB4E` con texto negro en botones, Helvetica Neue Bold.
- Pantallas: Panel del día · Agenda · Ruta · Modal cliente · Simulación 3D · Plan IA · Nuevo cliente · Mobile productor (3).

## Stack
- Next.js 16 (App Router, Turbopack) + Tailwind 4
- MapLibre (mapa 2D satelital Esri) + CesiumJS (3D, Google Photorealistic 3D Tiles vía Cesium ion)
- Claude **Opus 5.5** (`@anthropic-ai/sdk`, structured outputs) como planificador logístico
- Datos:
  - Open-Meteo: pronóstico de 16 días y humedad de suelo. Sin key.
  - NOAA CPC ONI: estado de El Niño. Sin key.
  - OpenStreetMap / Overpass: caminos de tierra.
  - OSRM: ruteo.
  - dolarapi.com: dólar.
  - BCR: pizarra Rosario.
  - Copernicus Sentinel-2 + Mapa Nacional de Cultivos INTA: cultivo del lote.

## Correr local
```bash
pnpm install          # copia los assets de Cesium a public/cesium
cp .env.example .env.local   # completar keys
pnpm dev
```

## Estructura
```
src/app/api/weather   Open-Meteo 16 días + amplificador El Niño
src/app/api/enso      ONI de NOAA
src/app/api/market    dólar + precios
src/app/api/analyze   Claude Opus 5.5 (salida estructurada)
src/app/api/crop      cultivo del lote (mock → INTA/Sentinel)
src/lib/agro.ts       costos/rindes BCR 2026/27 + modelo de impacto
src/components        FieldMap (MapLibre) · Globe3D (Cesium)
docs/                 research, pitch y assets de diseño
```

## Equipo y tareas
Las tareas están en los [Issues](../../issues), con labels `owner:*` y prioridad `P0/P1/P2`. Los servicios externos los toma Joaquín.
