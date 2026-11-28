# Surco iOS · v1.3.0 (build 8): modo chofer

Sumá a la app **Surco Productor** un **modo chofer**: el chofer de un camión ve a dónde tiene que ir, sus próximos pasos con acciones, la ruta en el mapa y los reportes de la comunidad sobre los caminos, y puede cargar reportes nuevos con foto. Aplicalo sobre la v1.2.1 (build 7, prompt v4); si ese no está aplicado, aplicalo primero. No toques el modo productor salvo lo que dicen los puntos 1, 1.1 y 1.2.

Base de la API: `Config.apiBaseURL` (`https://surco-silk.vercel.app`). Todo es JSON sin autenticación (demo).

## 1. Elegir el modo

- En `OnboardingView`, el paso del código acepta también un **código de camión** (`t01` … `t18`, o el link `https://surco-silk.vercel.app/chofer/t01`). Si el texto matchea `^t\d{2}$` (o el link termina en eso), guardá `driverTruckId` en `UserDefaults` y entrá en modo chofer; si no, sigue el flujo de productor de hoy. Cambiá el subtítulo de ese paso a: **"Te lo manda por WhatsApp. Si sos chofer, poné el código de tu camión (ej.: t01)."**
- Deep link: `surco://chofer/t01` entra directo en modo chofer con ese camión (sumalo a `DeepLink`).
- En `RootView`: si hay `driverTruckId`, mostrá `DriverRootView` en lugar del `TabView` del productor.
- En la pestaña "Viaje" del chofer, un menú (`ellipsis.circle` arriba a la derecha) con "Cambiar camión" y "Salir del modo chofer" (borra `driverTruckId` y vuelve al onboarding).

## 1.1 Cambiar de cuenta en un toque (para la demo)

Sin desloguearse ni volver al onboarding: la app recuerda varias cuentas y se cambia entre ellas al instante.

- **Modelo** `Account` (`Codable`, `Identifiable`): `id` (UUID), `kind` (`.productor` | `.chofer`), `code` (token del productor o id del camión), `name` (ej. "Martín Ruiz" o "Carlos Medina"), `subtitle` (ej. "Est. La Esperanza · productor" o "Camión t01 · AB 507 FZ"). Guardá la lista y la cuenta activa en `UserDefaults` (`accounts.v1`, `activeAccountId`). `driverTruckId` y el token del productor pasan a derivarse de la cuenta activa.
- **Cuentas de demo precargadas** la primera vez que se abre la app (además de la que entre por onboarding, sin duplicar):
  - Productor · **Martín Ruiz** · Est. La Esperanza · código `demo`.
  - Chofer · **Carlos Medina** · Camión t01.
  - Chofer · **Jorge Sosa** · Camión t02.
  Los nombres de los choferes salen de `GET /api/driver/{id}` (`truck.driver`, `truck.plate`); si no hay red, usá estos.
- **Switcher**: un avatar redondo arriba a la derecha en **todas** las pantallas raíz (productor y chofer), con las iniciales y un puntito de color por tipo (verde productor, amarillo chofer). Tocarlo abre un sheet `.medium` "Cambiar de cuenta" con la lista de cuentas (ícono `person.fill` o `truck.box.fill`, nombre, subtítulo y tilde en la activa) y abajo "Agregar cuenta" (abre el paso del código del onboarding en un sheet y suma la cuenta sin borrar las otras).
- **Atajo rápido**: mantener apretado el avatar (`contextMenu`) muestra directo las cuentas para cambiar sin abrir el sheet.
- **Al cambiar**: transición suave (`.spring`, cross-fade de la raíz), háptico `.selection`, la raíz pasa a `DriverRootView` o al `TabView` del productor según `kind`, y se refrescan los datos de esa cuenta. Cada cuenta mantiene su propio caché, así el cambio es instantáneo aunque no haya red. La pestaña elegida en cada cuenta se recuerda.
- Un banner corto al cambiar: "Ahora sos Carlos Medina · Camión t01" (reusá `BannerView`).
- Las notificaciones y el widget del productor siguen usando la cuenta productor guardada aunque la activa sea un chofer.
- Deep link `surco://cuenta/{code}` activa esa cuenta si existe (para saltar desde un QR durante el pitch).

## 1.2 Datos reales en el modo productor

La web ahora usa el **pronóstico real** (Open-Meteo) por defecto, sin escenario El Niño.
- `Services/SurcoStore.swift`: `var scenario: ScenarioKind = .base` (hoy arranca en `.nino`). Si hay un selector de escenario en la UI, sacalo: siempre pronóstico real.
- El fallback sin red al bundle (`demo.json`, que es la réplica de El Niño) se mantiene, pero mostralo como "Datos guardados" en vez de cambiar el escenario.
- Texto de la píldora "Reprogramado por El Niño" (`TodayCards.swift` y `PickupView.swift`) → **"Reprogramado por lluvia"**.

## 2. Contratos

### 2.1 `GET /api/driver/{truckId}` (opcional `?pickup={pickupId}` para abrir otro viaje de la agenda)

```json
{
  "truck": { "id": "t01", "plate": "AB 507 FZ", "driver": "Carlos Medina", "capacityT": 30 },
  "carrier": { "name": "Transportes Pampa", "phone": "+54 9 3464 40-0000" },
  "trip": {
    "pickupId": "r-1", "date": "2026-11-28", "window": { "from": "06:00", "to": "14:00" },
    "farm": "La Celina", "producer": "Roberto Cagnoli",
    "lot": { "name": "Lote 5", "crop": "maiz", "lngLat": [-61.12, -32.98] },
    "tonnes": 30, "trucksOnPickup": 8,
    "base": { "name": "Base Transportes Pampa · Casilda", "lngLat": [-61.159, -33.0468] },
    "junction": [-61.115, -32.975],
    "destination": { "name": "Timbúes", "lngLat": [-60.71, -32.67] },
    "times": { "leave": "05:25", "load": "06:00", "loaded": "07:20", "junction": "07:24", "arrive": "08:49" },
    "route": { "km": 79, "durationMin": 85, "dirtKm": 1.7,
      "segments": [ { "kind": "base", "coordinates": [[-61.15, -33.04], ...] },
                    { "kind": "access", "coordinates": [...] },
                    { "kind": "route", "coordinates": [...] } ] },
    "status": "ok",
    "warnings": [ { "tone": "ok", "text": "Reportado pasable: \"Ya se secó, se pasa normal\" (La Celina, hace 1 h)." } ],
    "reports": [ { "id": 5, "status": "pasable", "title": "Ya se secó, se pasa normal", "author": "La Celina", "createdAt": "2026-11-28T18:10:00.000Z", "confirms": 1 } ],
    "steps": [
      { "id": "leave", "time": "05:25", "title": "Salí de la base", "detail": "...", "action": { "kind": "navigate", "label": "Navegar al lote", "url": "https://www.google.com/maps/dir/?api=1&destination=..." } },
      { "id": "load", "time": "06:00", "title": "Cargá en La Celina", "detail": "Lote 5 · 30 t de maiz · ~1 h 20 de carga", "action": { "kind": "call", "label": "Llamar a la base", "url": "tel:+5493464400000" } },
      { "id": "junction", "time": "07:24", "title": "Salí al asfalto", "detail": "1,7 km de tierra · 1 reporte", "action": { "kind": "report", "label": "Reportar este camino", "url": null } },
      { "id": "unload", "time": "08:49", "title": "Descargá en Timbúes", "detail": "Turno STOP 08:00–10:00", "action": { "kind": "navigate", "label": "Navegar a Timbúes", "url": "https://www.google.com/maps/dir/?api=1&..." } }
    ]
  },
  "agenda": [ { "pickupId": "r-2", "date": "2026-11-29", "from": "06:00", "to": "14:00", "farm": "La Celina", "lot": "Lote 5", "destination": "San Lorenzo", "tonnes": 30 } ]
}
```

- `trip` puede ser `null` (sin viajes): mostrá un estado vacío "No tenés viajes programados" con el botón "Llamar a la base".
- `trip.status`: `"ok"` | `"con_cuidado"` | `"no_salir"`.
- `warnings[].tone`: `"cut"` (rojo) | `"warn"` (amarillo) | `"ok"` (verde). Vienen ordenados del más grave al menos.
- `steps[].action` puede ser `null`. `kind`: `"navigate"` | `"call"` | `"report"`.
- `segments[].kind`: `"base"` (base → lote), `"access"` (tierra del lote al asfalto), `"route"` (asfalto al puerto). Coordenadas `[lng, lat]`.
- Los valores del JSON de arriba son de ejemplo; los datos salen del **pronóstico real** (Open-Meteo) y la agenda puede cambiar cuando se recalcula.
- Para la demo, `t01?pickup=r-6` es un viaje a Est. La Esperanza con el acceso **reportado intransitable** (`status: "no_salir"`). Si el id cambió, buscá en `agenda` el ítem con `farm == "Est. La Esperanza"`.

### 2.2 Reportes de la comunidad

- `GET /api/reports` → `{ "reports": [Report] }` (activos, últimos 7 días).
- `POST /api/reports` con `{ "lngLat": [lng, lat], "status": "pasable"|"complicado"|"intransitable", "title": "3 a 80 caracteres", "description": "hasta 500", "photo": "data:image/jpeg;base64,..." | null, "author": "hasta 40" }` → `201 { "report": Report }`. Error: `400 { "error": "..." }`.
- `POST /api/reports/{id}/vote` con `{ "kind": "confirm" | "gone" }` → `{ "report": Report }`.

```json
Report = { "id": 3, "lngLat": [-60.94, -33.07], "roadId": 762567072, "roadName": null,
  "status": "intransitable", "title": "Se anegó el bajo antes de La Esperanza", "description": "Unos 300 m con agua...",
  "photo": "/reports/intransitable.jpg", "author": "Chofer de Transportes Pampa",
  "createdAt": "2026-11-28T17:10:00.000Z", "confirms": 4, "gone": 0 }
```

- `photo` puede ser `null`, una ruta relativa (`/reports/x.jpg` → anteponé `Config.apiBaseURL`) o un data URL (`data:image/jpeg;base64,...` → decodificalo a `UIImage`). Hacé un `ReportPhoto` view que resuelva los tres casos.

Modelos nuevos en `Model/Driver.swift` (`DriverView`, `DriverTrip`, `Step`, `StepAction`, `Warning`, `RouteSegment`, `AgendaItem`) y `Model/RoadReport.swift` (`RoadReport`, `ReportStatus` con `label`, `color` y `hint`: Pasable/`.grass`/"Se pasa normal", Complicado/`.surcoWarn`/"Barro o huellas: con cuidado", Intransitable/`.surcoCut`/"No pasa un camión"). Endpoints en `APIClient`: `driver(truckId:pickupId:)`, `reports()`, `createReport(_:)`, `vote(reportId:kind:)`. Guardá en caché la última respuesta del chofer en disco para que abra sin señal (los caminos rurales no tienen).

## 3. `DriverRootView`: tres pestañas

`TabView` con el mismo estilo que el productor (`tabBarMinimizeBehavior(.onScrollDown)`):

### 3.1 "Viaje" (`car.side.fill`) — `DriverTripView`

Arriba, mapa a pantalla completa (MapKit, estilo satelital como `TripMap`) con un panel inferior que se expande (reusá `BottomPanel` y sus detents):

**Mapa**
- Polilíneas de `route.segments`: `base` en blanco punteado, `access` en marrón tierra (`#C08A4A`), `route` en verde `.grass` con glow. Si `trip.status == "no_salir"` el tramo `access` va en `.surcoCut`.
- Pines: Base (blanco), Lote (verde, con el nombre del campo), Asfalto (amarillo), Destino (azul `.surcoWater`).
- Pines de **todos** los reportes de `GET /api/reports` con el color del semáforo (círculo con borde blanco y halo); los que están en `trip.reports` un poco más grandes. Tocar un pin abre `ReportDetailSheet` (3.4).
- Encuadre inicial: toda la ruta con padding para el panel.

**Panel (de arriba a abajo)**
1. **Estado del viaje** (siempre visible, también colapsado): una línea grande según `status`.
   - `ok`: "Hoy vas a **La Celina** · salí 05:25" en verde.
   - `con_cuidado`: "Ojo con el camino · salí 05:25" en amarillo.
   - `no_salir`: "**No salgas todavía**: el acceso está reportado intransitable" en rojo, con botón "Llamar a la base".
   Debajo, en chico: `farm · lot.name · tonnes t · trucksOnPickup camiones en el retiro`.
2. **Avisos**: una tarjeta por `warnings[]` con el color del `tone` (ícono `exclamationmark.triangle.fill` para cut/warn, `megaphone.fill` para ok).
3. **Próximos pasos**: lista vertical tipo timeline con `steps[]`: hora en mono a la izquierda, título en negrita, detalle en gris, y si hay `action` un botón a la derecha:
   - `navigate` → abre la URL (Google Maps si está instalado; si no, convertí el destino a `maps://?daddr=lat,lng`).
   - `call` → abre `tel:`.
   - `report` → abre `NewReportSheet` (3.5) con la ubicación precargada en `trip.junction`.
   El primer paso cuya hora todavía no pasó va resaltado ("Ahora"); los anteriores con tilde.
4. **Ruta**: `route.km` km · duración (`durationMin` como "1 h 25") · `dirtKm` km de tierra.
5. Botones al pie: "Reportar un problema" (primario, abre `NewReportSheet` con la ubicación actual del GPS, o `trip.junction` si no hay permiso) y "Llamar a la base".

Pull to refresh y refresco automático cada 60 s. Mientras carga: esqueleto, no spinner.

### 3.2 "Agenda" (`calendar`) — `DriverAgendaView`

Lista de `agenda[]` agrupada por día ("Hoy", "Mañana", "Lun 30"): campo · lote, ventana horaria, destino, toneladas. Tocar un ítem recarga "Viaje" con `?pickup=` y cambia a esa pestaña.

### 3.3 "Reportes" (`megaphone.fill`) — `ReportsView`

- Arriba, un contador por color como en la web ("● 1 ● 1 ● 1 de la comunidad").
- Segmento: "Cerca de mi ruta" (los de `trip.reports`) / "Todos".
- Lista de tarjetas: foto (16:9, esquinas `Radius.card`), píldora del semáforo, título, descripción en 2 líneas, "autor · hace 2 h". Tocar abre `ReportDetailSheet`.
- Botón flotante "Reportar" que abre `NewReportSheet`.

### 3.4 `ReportDetailSheet`

Sheet `.medium/.large`: foto grande, píldora, título, descripción completa, autor y "hace X", nombre del camino si viene, mini mapa con el pin. Dos botones: **"Sigue así · N"** (`confirm`) y **"Ya no está"** (`gone`); después de votar se deshabilitan (guardá los ids votados en `UserDefaults`) y se actualiza el número. Si se votó "Ya no está", cerrá el sheet y sacalo de la lista.

### 3.5 `NewReportSheet`

Formulario en sheet `.large`:
1. **Semáforo**: tres botones grandes en fila (Pasable / Complicado / Intransitable) con círculo de color, título y `hint`. Obligatorio.
2. **Foto**: botón grande "Sacá o subí una foto" que ofrece cámara (`UIImagePickerController` envuelto, `.camera`) o galería (`PhotosPicker`). Mostrá la vista previa. Antes de mandar, achicala a **960 px** de lado mayor, JPEG calidad **0.75**, y mandala como `data:image/jpeg;base64,...` (tiene que quedar debajo de ~600 KB).
3. **Ubicación**: mini mapa con un pin arrastrable, arranca en la ubicación que se pasó (GPS o empalme). Texto: "Mové el pin hasta el lugar exacto".
4. **Título** (placeholder "Ej.: Se anegó el bajo antes de la tranquera") y **Descripción** (placeholder "Qué viste, desde dónde y hasta dónde, si pasa una 4x4…").
5. **Autor** precargado con `"\(truck.driver) · Camión \(truck.id)"`, editable.
6. Botón "Publicar reporte" → `POST /api/reports`. Éxito: háptico `.success`, cerrá, agregalo arriba en la lista y como pin, y recargá `GET /api/driver/...` (la ruta y los avisos cambian si el reporte cae en el recorrido). Error: mostrá el `error` debajo del botón.

Permisos en `project.yml` (Info.plist): `NSCameraUsageDescription` "Para sacar la foto del camino que reportás.", `NSLocationWhenInUseUsageDescription` "Para marcar dónde está el problema del camino.", `NSPhotoLibraryUsageDescription` "Para subir una foto del camino.".

## 4. Estilo

Mismo sistema que el resto de la app: fondo `Color.ink`, tarjetas con `glassEffect(.regular.tint(Color.ink.opacity(0.45)), in: .rect(cornerRadius: Radius.card))`, títulos con `.heading(...)`, etiquetas con `.overline()`, números con `.font(.data(...))`, colores `.grass`, `.surcoWarn`, `.surcoCut`, `.surcoWater`, `.onDark`, `.onDark2`. Botones primarios con `PrimaryButton`. Todo en español rioplatense ("salí", "cargá", "reportá"). Accesibilidad: cada pin y botón con `accessibilityLabel`; los colores del semáforo siempre acompañados del texto.

## 5. Versión y prueba

- `project.yml`: `MARKETING_VERSION` **1.3.0**, `CURRENT_PROJECT_VERSION` **8**. Regenerá con XcodeGen.
- Probá en el simulador de iPhone 17 Pro:
  1. Onboarding con `t01` → pestaña Viaje con su próximo retiro (hoy Est. Los Aromos), estado verde.
  2. Agenda → tocar el viaje a Est. La Esperanza (`r-6`) → estado rojo "No salgas todavía" y el aviso del reporte intransitable.
  3. Reportes → abrir el de La Esperanza, votar "Sigue así" (sube el número).
  4. Reportar uno nuevo con foto de la galería en el empalme → aparece el pin en el mapa y en la lista.
  5. Avatar → cambiar a "Martín Ruiz · productor" → aparece "Mi lote" al instante, sin onboarding; volver a "Carlos Medina" y la pestaña Viaje sigue donde estaba. Probalo también en modo avión.
  6. Salir del modo chofer → vuelve al onboarding; con el código de productor `demo` sigue funcionando como antes.
- Compilá sin warnings nuevos y subí el build a TestFlight.

## Qué no tocar

- Las pantallas, el modelo y los contratos del modo productor (`/api/producer/...`), salvo lo de los puntos 1, 1.1 y 1.2.
- Widgets y Live Activity del productor.
- El diseño visual base (colores, tipografías, glass).
