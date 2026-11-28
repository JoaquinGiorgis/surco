# Prompt: iOS app "Surco Productor" (SwiftUI, iOS 26)

> Paste this whole prompt into the agent. It's self-contained.

---

## Context

You're building the native iOS app **Surco Productor** for a hackathon demo (Aleph Hackathon Rosario, Argentina). The demo is **today at 19:00**: it has to run on the simulator and on an iPhone without depending on anything that might fail. Prioritize **visual polish and a smooth demo** over feature breadth.

**Surco** is a platform for grain transport companies in the zona núcleo (Rosario, Casilda, Bigand, south of Santa Fe). It forecasts 16 days ahead which **dirt rural roads** become impassable because of rain, made worse by the current **very strong El Niño** (NOAA ONI +2.46), and schedules truck pickups before the road is cut.

This app is for the **producer** (the farmer). Their transport company (e.g. "Transportes Pampa") picks up their grain. The producer needs to know **in real time**:
- whether their access road is passable today and over the coming days;
- when their pickup is (day, time window, how many trucks, tonnes);
- what's going on with the weather and El Niño on their plot;
- what **actions** they can take to avoid losses: confirm that the harvest is ready, move the pickup earlier, bag grain in a silo bag on high ground, call the transport company.

All copy is in **Rioplatense Spanish (voseo)**, plain, like an agronomist talking to a producer: "Retirá", "Tu camino", "Confirmá". No unnecessary jargon. Numbers with Argentine formatting (1.200 t, $216.000).

## Tech stack

- **SwiftUI**, iOS 26 minimum, Swift 6, Xcode 26. No external dependencies (no SPM packages).
- **Liquid Glass native to iOS 26**: `.glassEffect()`, `GlassEffectContainer`, `.buttonStyle(.glass)` / `.glassProminent`, glass `TabView` and toolbar. Use real glass, not imitations with `.ultraThinMaterial`.
- **MapKit** with `MapStyle.imagery(elevation: .realistic)` (satellite + 3D) for the plot and roads. Overlays with `MapPolygon` and `MapPolyline`.
- **Swift Charts** for rain and road passability.
- **UserNotifications** (local notifications scheduled for the demo) + **APNs**-ready (registration and `didRegisterForRemoteNotifications` implemented, even if the backend doesn't send yet).
- **ActivityKit**: a **Live Activity** for pickup day (truck on the way → loading → leaving for port), with Dynamic Island.
- **WidgetKit**: a small and medium widget "Tu camino hoy" (status + days until the cut).
- **Observation** (`@Observable`) for state; `async/await` for network calls.
- Data: **remote API with a bundled mock fallback** (see Contract). If the network fails or the base URL is empty, use the JSON from the bundle without showing an error. The demo can never be blank.

## Design system (consistent with the web app and the Figma)

The look is **"Dark HUD"**: dark glass over real satellite imagery of the pampa.

- **Background**: always the satellite map, or a satellite photo of the plot, darkened with a gradient (top 55% black → middle 5% → bottom 85%).
- **Colors**:
  - `grass` #3CCB4E (main action; **black text on top**)
  - `grassDeep` #14742B
  - `ink` #0A0D0A
  - `onDark` #F4F7F2 (at 100% / 68% / 46% for hierarchy)
  - `ok` #1F9D47, `warn` #E89B00, `cut` #E0433F, `water` #2F7DF6
  - `nino` #FF6B1A (only for El Niño)
- **Type**: Helvetica Neue (`.custom("HelveticaNeue-Bold", ...)` for headings, with tight tracking of -2% to -4%). Body in HelveticaNeue / HelveticaNeue-Medium. **Data and numbers in SF Mono**, tabular, weight medium or bold.
- **Radii**: 16 for cards, 28 for main panels, capsule for pills and buttons.
- **Road status, never by color alone**: always icon + text.
  - `checkmark` Transitable (ok)
  - `exclamationmark.triangle` Riesgo (warn)
  - `xmark` Cortado (cut)
  - `drop.fill` Anegado (water)
  - Pill format: tint at 20% + border at 55% + uppercase 11 pt label with +8% tracking.
- **Primary button**: grass-green capsule with black text and a leading SF Symbol. Secondary actions use `.glass`.
- Subtle motion: `.symbolEffect(.pulse)` on the El Niño dot, `contentTransition(.numericText())` for numbers, springs on sheets. Respect Reduce Motion.
- Haptics: `.sensoryFeedback(.success, ...)` when confirming, `.warning` when an alert arrives.
- Full accessibility: Dynamic Type up to XXL without breaking layout, VoiceOver labels on every map element and pill, AA contrast on glass.

## Demo data (real places, fictional producer)

**The bundled mock (`demo.json`) MUST be an exact copy of `docs/demo-producer.json` from the repo.** That file is a real snapshot of `GET /api/producer/demo`: roads from OpenStreetMap, rain from ERA5 / Open-Meteo, and the schedule computed by our engine. The values below are only a guide. If they differ, the JSON wins. The person and the company are fictional; the places and roads are real.

The scenario is called **"Réplica El Niño · abril 2024"**. It is the real rain from the El Niño event of 13–14 April 2024 (47 + 50 mm; that Monday only 1,114 trucks reached Gran Rosario), with the dates shifted to start today. Show it in the UI as a "Escenario" chip, with the option to switch to "Pronóstico real" (`?scenario=base`, the real 16-day forecast, which is dry today).

Use these values in the bundle's mock JSON. The places and roads are real; the person and the company are fictional.

- Producer: **Martín Ruiz**, establecimiento **"La Esperanza"**, near **Casilda, Santa Fe**.
- Plot 4: **186 ha** of **wheat**, estimated **1.200 t** (6,5 t/ha). Ready to harvest Monday 30/11.
  - Polygon: `[-60.9235,-33.0612], [-60.9038,-33.0598], [-60.9021,-33.0745], [-60.9219,-33.0761]` (lng, lat).
- Transport company: **Transportes Pampa**, base in Casilda (-33.0442, -61.1680).
- Access:
  - Ruta Nacional 33 (asphalt, 4 km) → **transitable**.
  - Dirt rural road "La Esperanza" (38 km) → **riesgo**, **cortado from Thursday 03/12 to Sunday 06/12** (78 mm forecast on Thursday, +70% because of El Niño).
- Pickup: **Tuesday 01/12, 06–14 h, 6 trucks**, destination **Puerto General San Martín, Terminal 6** (STOP slot 09:30–11:30).
- El Niño: **ONI +2.46, very strong** (NOAA CPC, ASO 2026).
- Daily rain (mm), starting Sat 28/11: `0, 2, 8, 14, 36, 78, 41, 6, 0, 3, 22, 5, 0, 12, 30, 4`.
  - Matching road status: `ok, ok, ok, riesgo, riesgo, cortado, cortado, cortado, cortado, riesgo, riesgo, ok, ok, ok, riesgo, ok`.
- Money at stake if the grain doesn't leave: about **USD 260.000** (1.200 t × USD 218/t wheat). Quality loss from moisture: 5–9% discount.

## API contract

Base URL configurable in `Config.swift` (`API_BASE_URL`, empty = mock only). The JSON uses camelCase. Dates are ISO `YYYY-MM-DD`.

```
GET  /api/producer/{token}?scenario=nino|base     (nino por defecto)
→ {   // forma exacta: ver docs/demo-producer.json
  "producer": { "name": "Martín Ruiz", "farm": "La Esperanza", "phone": "+54 9 341 ..." },
  "carrier":  { "name": "Transportes Pampa", "phone": "+54 9 3464 ...", "base": [-61.168, -33.0442] },
  "lots": [{ "id": "lote-4", "name": "Lote 4", "hectares": 186, "crop": "trigo",
             "cropSource": "satellite", "cropConfidence": 0.94, "tonnes": 1200,
             "harvestReady": "2026-11-30", "ring": [[lng,lat],...] }],
  "access": {
     "legs": [{ "name": "RN33", "surface": "asfalto", "km": 4, "status": "ok",
                "geometry": [[lng,lat],...] },
              { "name": "Camino rural La Esperanza", "surface": "tierra", "km": 38,
                "status": "riesgo", "cutFrom": "2026-12-03", "reopens": "2026-12-06",
                "geometry": [[lng,lat],...] }]
  },
  "forecast": [{ "date": "2026-11-28", "rainMm": 0, "rainNinoMm": 0, "roadStatus": "ok" }, ...16],
  "enso": { "oni": 2.46, "season": "ASO 2026", "phase": "nino", "strength": "muy fuerte" },
  "pickup": { "id": "p-1", "date": "2026-12-01", "from": "06:00", "to": "14:00", "trucks": 6,
              "tonnes": 1200, "destination": "Puerto General San Martín · Terminal 6",
              "status": "programado", "movedByNino": true,
              "reason": "Se adelantó del jueves al martes porque el camino se corta el jueves." },
  "alerts": [{ "id": "a1", "level": "cut", "title": "Tu camino se corta el jueves",
               "body": "78 mm previstos. Retirá antes del miércoles.", "at": "2026-11-28T10:42:00-03:00" }],
  "actions": [{ "id": "confirm-ready", "title": "Confirmá que la cosecha está lista",
                "kind": "primary", "usdAtStake": 260000 },
              { "id": "silobolsa", "title": "Embolsá en la loma si no llegás", "kind": "secondary" },
              { "id": "call-carrier", "title": "Llamar a Transportes Pampa", "kind": "secondary" }],
  "aiSummary": "Retirá el martes 01 entre 06 y 14 h. Desde el miércoles a la noche el camino acumula agua y no vuelve a ser transitable hasta el domingo."
}

POST /api/producer/{token}/ready     { "lotId": "lote-4", "date": "2026-11-30" }   → 200
POST /api/producer/{token}/pickup    { "action": "confirm" | "request-earlier" }    → 200 (returns the updated pickup)
POST /api/producer/{token}/device    { "apnsToken": "..." }                          → 200
```

"Real time": poll every 60 s when the app is in the foreground, plus pull-to-refresh. If the road status or the pickup changes between polls, fire a local notification and show an animated banner.

## Screens

1. **Onboarding (3 steps, only the first time)**
   1. A satellite hero with the headline "Tu camino, antes que la lluvia".
   2. Allow notifications. Explain the benefit first, then ask for permission.
   3. Enter the code or link from the transport company (in the demo, prefilled with `demo`).
2. **Hoy (home, tab 1)**
   - Full-screen satellite map of the plot in 3D. The plot is outlined in green; the access road is colored by today's status.
   - Floating glass card at the top: El Niño chip (+2.46 pulsing) plus "Actualizado hace 1 min".
   - Bottom sheet in Liquid Glass with 3 detents:
     - **Collapsed:** big access status, e.g. "Tu camino: en riesgo · se corta el jueves".
     - **Medium:** pickup card (day, window, trucks, tonnes, a "Reprogramado por El Niño" badge with the reason) plus the primary button **"Confirmar que está listo"**.
     - **Large:** "Qué podés hacer" with the actions from `actions[]` plus the AI summary ("Recomendación").
3. **Camino (tab 2)**
   - Timeline of the next 16 days. Swift Charts with rain bars (normal vs. El Niño, superimposed) and a strip of road statuses underneath.
   - Tapping a day recolors the road on a mini map and shows an explanation, e.g. "Jue 03 · 78 mm · cortado · reabre dom 06".
   - List of access legs with km, surface and status pill.
4. **Retiro (tab 3)**
   - Vertical tracking for the pickup: Programado → Camiones en camino → Cargando → Rumbo a puerto → Descargado.
   - Truck and port data, plus "Llamar al transportista" and "Ver ruta".
   - A **"Simular día del retiro"** button (demo only) that starts the Live Activity and advances the states every 8 s.
5. **Avisos (tab 4)**
   - Feed of alerts with level (icon + color), time and action.
   - **"Probar notificación"** button (demo) that fires the local notification "⚠️ Tu camino se corta el jueves" within 5 s, with actions on the notification itself ("Adelantar retiro", "Ver camino").
6. **Plot detail** (from the map): satellite thumbnail, hectares, crop with confidence ("Detectado por satélite 94%"), tonnes, harvest date with an editor.

## Notifications (key to the demo)

- Category `ROAD_ALERT` with actions `ADELANTAR` (foreground) and `VER_CAMINO`. Category `PICKUP` with `CONFIRMAR`.
- Local notifications pre-scheduled when you open the demo:
  - "Tu retiro es el martes 06–14 h. Van 6 camiones." (+10 s)
  - "⚠️ Con El Niño se esperan 78 mm el jueves. Tu camino de tierra se corta." (+25 s)
- Rich notification: attach a satellite thumbnail of the plot as `UNNotificationAttachment` (bundled image).
- Time-sensitive interruption level for the cut alert.
- Tapping a notification deep-links to the right tab and day.

## Live Activity and widget

- **Live Activity "Retiro en curso"**:
  - Compact: truck icon + "3/6".
  - Expanded: progress Base → Lote → Puerto with ETA, tonnes loaded, and the access status. Background glass with green tint.
- **"Tu camino" widget**:
  - Small: status pill + "Corta en 5 días".
  - Medium: plus a 7-day strip with colored dots and mm.

## Project structure

```
SurcoProductor/
  App/            SurcoProductorApp.swift, AppDelegate (APNs), Config.swift, DeepLink.swift
  Model/          Producer.swift, Lot.swift, AccessLeg.swift, ForecastDay.swift, Pickup.swift, Alert.swift, ProducerAction.swift
  Services/       APIClient.swift (async, fallback to mock), MockData.swift + demo.json, NotificationService.swift, LiveActivityService.swift, Poller.swift
  DesignSystem/   Colors.swift, Typography.swift, StatusPill.swift, PrimaryButton.swift, GlassCard.swift, NinoChip.swift, DayStrip.swift
  Features/       Onboarding/, Today/, Road/, Pickup/, Alerts/, LotDetail/
  Widgets/        SurcoWidgets (widget + Live Activity), shared models via App Group
  Resources/      demo.json, lot-satellite.jpg, Assets (AppIcon: green circle on black, wordmark "surco")
```

## Acceptance criteria (definition of done)

- [ ] Builds without warnings and runs on the iPhone 17 Pro simulator (iOS 26) with no network, using the mock.
- [ ] With network and `API_BASE_URL` set, it reads `/api/producer/demo` and the data changes live.
- [ ] Full demo flow in under 60 s:
  1. Open the app.
  2. Hoy: road in risk + Tuesday pickup.
  3. Tap "Confirmar que está listo" (haptic + confetti or subtle check).
  4. Camino tab: Thursday in red.
  5. "Probar notificación": push with actions.
  6. "Simular día del retiro": Live Activity in the Dynamic Island.
- [ ] Native Liquid Glass on the tab bar, sheet, cards and buttons.
- [ ] Satellite map in 3D, with the plot and the road colored.
- [ ] Every status shown with icon + text, and Dynamic Type works.
- [ ] Spanish copy with voseo, no typos, Argentine number formatting.
- [ ] Code organized as above, with SwiftUI previews for each component.

Start with the DesignSystem and the mock, then Hoy, then notifications, then Live Activity, then the rest. If time is short, cut the widget before the Live Activity.
