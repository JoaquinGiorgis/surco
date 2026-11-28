# Surco Productor iOS · v1.2.1 (build 7): textos nuevos y menos cosas en pantalla

Actualizá la app **Surco Productor** (hoy v1.2.0, build 6 en TestFlight) y subí un build nuevo. Hay dos partes: textos nuevos y una limpieza para que la pantalla principal muestre solo lo importante. No cambies el modelo de datos, la API ni el diseño visual (colores, tipografías, glass).

## Idea guía

El productor abre la app para responder tres preguntas, en este orden:
1. **¿Se corta mi camino y cuándo?**
2. **¿Cuándo vienen los camiones?**
3. **¿Qué tengo que hacer yo?** (confirmar que la cosecha está lista)

Después, como contexto: qué pasa en el puerto. Todo lo que no ayude a contestar eso sale o queda detrás de un toque.

## Parte 1 · Textos

1. `Model/Lot.swift`, `cropName`: hoy capitaliza el id y "maiz" queda "Maiz". Usá un mapa: `trigo → Trigo`, `soja → Soja`, `maiz → Maíz`, `girasol → Girasol`, con fallback al capitalizado actual.
2. `Model/Producer.swift`, `ScenarioKind.title`: `.nino` pasa a **"Escenario El Niño · lluvias de abril 2024"**. `.base` queda "Pronóstico real".
3. `Shared/WidgetSnapshot.swift`, `headline`: **"Se corta mañana"** y **"Se corta en \(n) días"**. "Cortado hoy" y "Sin cortes a 16 días" quedan igual.
4. `Features/Onboarding/OnboardingView.swift`, subtítulo de la primera pantalla (línea ~58): **"Te avisamos con 16 días si tu camino de tierra se corta. Tu transportista saca el grano antes, y te decimos qué días evitar la cola en el puerto."**

## Parte 2 · Menos cosas en pantalla

### 2.1 Borrar código que no se usa
Estas vistas no se instancian desde ninguna pantalla, solo desde sus propios `#Preview`. Confirmalo con un grep antes de borrar, y borrá también sus previews:
- `WhatYouCanDo`, `ActionRow`, `RecommendationCard`, `LotSummaryRow`, `SiloBagSheet` (en `Features/Today/TodayCards.swift`)
- `RoadView` (`Features/Road/RoadView.swift`) y `AlertsView` (`Features/Alerts/AlertsView.swift`): si no hay ninguna navegación que llegue a ellas, borrá los archivos.
- `ConfettiBurst` y `Metric`: borrá solo si después de lo anterior ya nadie los usa (`ConfirmReadyButton` puede usar el confetti; en ese caso queda).

### 2.2 Pantalla "Mi lote" (`TodayPanelContent` en `Features/Today/BottomPanel.swift`)
Hoy apila 7 bloques. Dejalo así, en este orden:

1. `AccessStatusHeader`: igual.
2. `DayStrip`: igual.
3. `PickupCard`: sube, justo debajo de la tira de días.
4. `ConfirmReadyButton`: sube, debajo del retiro. Es la única acción del productor y no puede quedar al fondo.
5. `TripCard`: queda, pero **sin `WeatherCard` aparte**. Sumá a `TripCard` una sola línea con la lluvia del día (`Fmt.mm(day.rainMm)`, en `.surcoWater` si es ≥ 20 mm). Viento y humedad no los mira el productor: borrá `WeatherCard`.
6. **Puerto: un acceso que abre un modal**, igual que en la web. En el panel ya no va la `PortCard` entera, va una fila compacta (`PortAccessRow`) al final:
   - Ícono `ferry.fill` en un círculo tintado, título **"Ola de camiones el sáb 12"** (fecha de `wave.date`), subtítulo **"~4.600 por día, el doble · Paraná 4,98 m"**, y a la derecha `chevron.right`.
   - Si no hay `wave`: título "Puerto y río", subtítulo "Paraná \(m) m · \(terminal)".
   - Fondo glass como las otras tarjetas, alto ~64 pt, toda la fila es un `Button` con `accessibilityLabel` "Ver puerto y río".
   - Al tocarla abre un `.sheet` con `presentationDetents([.medium, .large])` y `presentationDragIndicator(.visible)`. Adentro va la `PortCard` actual completa (ola con `WaveBlock`, río y terminal), con título "Después del lote · Puerto" y un botón "Listo" para cerrar. No dupliques lógica: el sheet reusa `PortCard(port:lotTonnes:)` tal cual.

Con el panel colapsado se tiene que ver solo el header (estado del camino). En el detent medio: header, tira de días, retiro y botón de confirmar.

### 2.3 Pestaña "Retiro" (`Features/Pickup/PickupView.swift`)
- Si "Ruta del retiro" repite lo mismo que `TripCard` (base → lote, km, caminos), sacala de esta pestaña.
- El bloque "Demo" de Live Activity queda (lo usamos en el pitch), pero al final de la pantalla.

## Parte 3 · Versión
- `project.yml`: `MARKETING_VERSION` **1.2.1** y `CURRENT_PROJECT_VERSION` **7**. Regenerá con XcodeGen.
- Compilá sin warnings nuevos, probá en el simulador de iPhone 17 Pro que "Mi lote" muestre los bloques en el orden de arriba y que tocar la fila del puerto abra el sheet con la info, y subí el build a TestFlight.

## Qué no tocar
- El contrato de `/api/producer/[token]/trip` y `Trip.Port` / `Trip.Wave`.
- `TripMap.swift` (mapa y animación del camión).
- Widgets y Live Activity, salvo el `headline` del punto 1.3.
- Deep links, notificaciones y onboarding, salvo el texto del punto 1.4.
