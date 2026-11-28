# Prompt para Grok: actualizar "Surco Productor" (iOS) a la v2 y subir a TestFlight

> Pegá este prompt entero. Es autocontenido: trae el código final de cada archivo que cambia.

## Contexto

Ya subiste la **v1** de *Surco Productor* (SwiftUI, iOS 26, bundle `com.joaquingiorgis.surcoproductor`, team `B4JY6XAL6V`) a TestFlight.
Esta **v2** redefine lo que ve el productor: **datos limpios** y el **recorrido real del camión**, sincronizada con el cliente demo **La Celina** (Roberto Cagnoli · Lote 5 · maíz · 159 ha), el mismo que se muestra en el panel web <https://surco-silk.vercel.app>.

La demo es **hoy a las 19:00**. Prioridad: que compile, que se vea bien y que funcione sin red.

## Qué cambia (resumen)

1. **Token por defecto `celina`** (antes `demo`). Si el usuario tenía guardado `demo`, se reemplaza por `celina`.
2. **Endpoint nuevo** (ya está en producción): `GET https://surco-silk.vercel.app/api/producer/celina/trip` → recorrido del camión base → asfalto → camino de tierra → lote, con estado por día, km donde se corta y clima.
3. **Solo 2 pestañas**: **Mi lote** y **Retiro**. Se van *Camino* y *Avisos* de la tab bar (los archivos pueden quedar; las notificaciones y banners siguen andando).
4. **Mi lote** = mapa satelital 3D con el **recorrido del camión** coloreado según el estado del día elegido + panel con solo 5 bloques: estado del camino · 16 días · *El recorrido del camión* (horarios y km) · clima del día (lluvia, viento, humedad) · retiro · botón "Confirmar que está listo".
5. **"Ver recorrido"**: el camión anda la ruta con la cámara siguiéndolo (≈20 s). Si ese día el camino está cortado, frena antes del corte y muestra *"No entra: X cm de agua en el camino"*; si no, llega al lote. Después vuelve sola a la vista general.
6. Se eliminan de la pantalla principal: chip de escenario, chip El Niño, recomendación IA, "Qué podés hacer", resumen del lote.
7. **Fallback sin red**: `Resources/demo.json` y `Resources/trip.json` pasan a ser los de La Celina.

## Contrato del endpoint `/api/producer/{token}/trip`

```json
{
  "lot": { "id": "lote-7", "name": "Lote 5", "crop": "maiz", "hectares": 158.9, "tonnes": 1620, "ring": [[lng,lat],...], "center": [lng,lat] },
  "base": { "name": "Base Transportes Pampa · Casilda", "lngLat": [lng,lat] },
  "junction": [lng,lat],
  "destination": { "name": "Timbúes" },
  "km": 14.2, "asphaltKm": 12.5, "dirtKm": 1.7,
  "toLotMin": 23,
  "legs": [ { "name": "Camino rural s/n", "surface": "tierra", "km": 2.8 } ],
  "path": [[lng,lat], ...],          // recorrido completo base → lote
  "pathLeg": [-1, -1, ..., 0, 0],    // tramo de tierra de cada punto (-1 = asfalto)
  "dirtFrom": 69,                    // índice del primer punto de tierra
  "days": [ {
    "date": "2026-12-04", "status": "cortado", "rainMm": 40.8,
    "windKmh": 10.9, "gustKmh": 19.4, "humidity": 96, "tMax": 23.1, "tMin": 19.1,
    "waterCm": 4, "cutAtKm": 12.5,   // null si el camión llega al lote
    "legStatus": ["cortado"]         // estado de cada tramo de `legs` ese día
  } ]
}
```

## Pasos

1. **Archivos de datos** (reemplazar los del bundle):
   ```bash
   curl -sf https://surco-silk.vercel.app/api/producer/celina/trip -o SurcoProductor/Resources/trip.json
   curl -sf "https://surco-silk.vercel.app/api/producer/celina?scenario=nino" -o SurcoProductor/Resources/demo.json
   ```
   (`trip.json` es nuevo: entra solo al target de la app porque `project.yml` ya incluye toda la carpeta `SurcoProductor`.)
2. **Reemplazar/crear** los archivos de la sección *Código final* con el contenido exacto.
3. **Editar `SurcoProductor/Services/SurcoStore.swift`** según la sección *Cambios en SurcoStore*.
4. **`SurcoProductor/Features/Road/RoadView.swift`**: borrar la línea `ScenarioChip()` (ese componente ya no existe).
5. `xcodegen generate` y compilar para el simulador. Sin errores.
6. **Chequeo en el simulador** (pestaña *Mi lote*):
   - Arriba: "La Celina · Lote 5 · Maiz · 159 ha".
   - Mapa: línea blanca (asfalto) desde *Base · Casilda* hasta *Lote 5*, y el camino de tierra en color.
   - "Tu camino: en riesgo · Se corta el vie 04 · en 6 días".
   - Tocar **vie 04** → camino de tierra en rojo + etiqueta "Corte · 4 cm de agua"; *Ver recorrido* → el camión frena antes del corte.
   - Tocar **sáb 28** → *Ver recorrido* → el camión llega al lote.
   - Atajo para probar: argumentos de lanzamiento `-onboarded YES -demoDay 2026-12-04 -demoPlay YES`.
7. **Versión**: `MARKETING_VERSION` **1.1.0**; build **mayor al último subido** (el último fue 4 → usar **5**, o el siguiente libre).
8. **Subir a TestFlight**: `./archive.sh 5` (archiva en Release y exporta con `ExportOptions.plist` → `app-store-connect` + `upload`). Confirmar `ARCHIVE EXIT 0` y `EXPORT EXIT 0` en `archive.log` / `export.log`.
9. Notas de la build para TestFlight: *"v1.1 · Recorrido del camión en el mapa y datos limpios. Cliente demo: La Celina."*

## Cambios en `SurcoStore.swift`

```swift
// 1) Propiedad nueva, debajo de `snapshot`:
private(set) var trip: Trip? = MockData.trip

// 2) En init(), reemplazar la lectura del token por:
let saved = UserDefaults.standard.string(forKey: "producerToken")
token = (saved == nil || saved == "demo") ? Config.defaultProducerToken : saved!
// …y el día seleccionado inicial:
selectedRoadDay = snapshot.today?.date

// 3) En refresh(silent:), pedir el recorrido en paralelo:
async let tripReq = api.trip()
let (next, source) = await api.producer(scenario: scenario)
let nextTrip = await tripReq
// dentro del withAnimation, después de `snapshot = next`:
if let nextTrip { trip = nextTrip }
// y el día por defecto pasa a ser hoy:
selectedRoadDay = next.today?.date
```

Referencia: así queda el archivo completo.

```swift
import Observation
import SwiftUI
import UIKit
import WidgetKit

/// Estado de la app. Toda la UI lee de acá.
@MainActor
@Observable
final class SurcoStore {
    static let shared = SurcoStore()

    struct Banner: Identifiable, Equatable {
        let id = UUID()
        var title: String
        var body: String
        var status: RoadStatus
        var link: DeepLink?
    }

    // Datos
    private(set) var snapshot: ProducerSnapshot = MockData.snapshot
    private(set) var trip: Trip? = MockData.trip
    private(set) var source: APIClient.Source = .bundled
    private(set) var lastUpdated: Date = .now
    private(set) var isRefreshing = false
    var scenario: ScenarioKind = .nino

    // Navegación
    var tab: AppTab = .hoy
    var selectedRoadDay: String?
    var showLotDetail = false

    // Acciones del productor
    private(set) var readyConfirmed = false
    private(set) var earlierRequested = false
    var harvestDateOverride: Date?
    /// Avisos que llegaron con la app abierta o se generaron por cambios.
    private(set) var localAlerts: [Alert] = []
    var banner: Banner?
    /// Sube cada vez que llega un aviso: dispara el háptico de advertencia.
    private(set) var warningTick = 0

    // Simulación del día del retiro
    private(set) var pickupStage: PickupStage = .programado
    private(set) var simulating = false
    private(set) var trucksLoaded = 0
    private(set) var tonnesLoaded: Double = 0

    @ObservationIgnored private var token: String = Config.defaultProducerToken
    @ObservationIgnored private var poller: Poller?
    @ObservationIgnored private var activityID: String?
    @ObservationIgnored private var backgroundTask: UIBackgroundTaskIdentifier = .invalid
    @ObservationIgnored private var simulationTask: Task<Void, Never>?
    @ObservationIgnored private var didScheduleDemo = false
    @ObservationIgnored private var bannerTask: Task<Void, Never>?

    private var api: APIClient { APIClient(token: token) }

    private init() {
        // la demo queda sincronizada con La Celina: el viejo "demo" guardado se reemplaza
        let saved = UserDefaults.standard.string(forKey: "producerToken")
        token = (saved == nil || saved == "demo") ? Config.defaultProducerToken : saved!
        selectedRoadDay = snapshot.today?.date
        poller = Poller { [weak self] in await self?.refresh(silent: true) }
        // El App Group y WidgetKit se tocan después del primer frame, nunca durante el arranque.
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(2))
            self?.publishWidget()
        }
    }

    // MARK: - Derivados

    var lot: Lot? { snapshot.lot }
    var feed: [Alert] { (localAlerts + snapshot.alerts).sorted { $0.date > $1.date } }
    var harvestDate: Date { harvestDateOverride ?? SurcoDate.parse(lot?.harvestReady ?? "") ?? .now }

    // MARK: - Datos

    func setToken(_ value: String) {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        // Acepta el código o el link completo del transportista.
        let code = trimmed.split(separator: "/").last.map(String.init) ?? trimmed
        token = code.isEmpty ? Config.defaultProducerToken : code
        UserDefaults.standard.set(token, forKey: "producerToken")
    }

    func refresh(silent: Bool = false) async {
        guard !isRefreshing else { return }
        isRefreshing = true
        defer { isRefreshing = false }
        let previous = snapshot
        async let tripReq = api.trip()
        let (next, source) = await api.producer(scenario: scenario)
        let nextTrip = await tripReq
        // Sin red, el bundle solo trae la réplica de El Niño: se vuelve a ese escenario sin mostrar error.
        if source == .bundled && scenario == .base { scenario = .nino }
        withAnimation(.spring(duration: 0.45)) {
            snapshot = next
            if let nextTrip { trip = nextTrip }
            self.source = source
            lastUpdated = .now
            if selectedRoadDay == nil || next.forecastDay(selectedRoadDay) == nil || !silent {
                selectedRoadDay = next.today?.date
            }
        }
        publishWidget()
        if silent { detectChanges(from: previous, to: next) }
    }

    func setScenario(_ kind: ScenarioKind) async {
        guard kind != scenario else { return }
        scenario = kind
        await refresh()
    }

    private func detectChanges(from old: ProducerSnapshot, to new: ProducerSnapshot) {
        if old.todayStatus != new.todayStatus || old.firstCutDay?.date != new.firstCutDay?.date {
            let title = new.firstCutDay.map { "⚠️ Tu camino se corta el \(SurcoDate.short($0.day))" }
                ?? "Tu camino: \(new.todayStatus.phrase)"
            let body = "Cambió el estado de tu camino. Hoy: \(new.todayStatus.phrase)."
            notify(title: title, body: body, status: new.headlineStatus, link: .road(day: new.firstCutDay?.date), critical: true)
        }
        let a = old.pickup, b = new.pickup
        if a.date != b.date || a.from != b.from || a.to != b.to || a.truckCount != b.truckCount || a.status != b.status {
            let body = "Ahora es el \(SurcoDate.long(b.day)), \(b.windowLabel), con \(b.truckCount) camiones."
            notify(title: "Cambió tu retiro", body: body, status: .riesgo, link: .tab(.retiro), critical: false)
        }
    }

    private func notify(title: String, body: String, status: RoadStatus, link: DeepLink, critical: Bool) {
        NotificationService.notifyChange(title: title, body: body, link: link, critical: critical)
        showBanner(.init(title: title, body: body, status: status, link: link))
        addLocalAlert(title: title, body: body, level: status.rawValue)
    }

    // MARK: - Ciclo de vida

    func appBecameActive() async {
        await refresh(silent: true)
        poller?.start()
        if !didScheduleDemo, UserDefaults.standard.bool(forKey: "onboarded") {
            didScheduleDemo = true
            NotificationService.scheduleDemo(for: snapshot)
        }
    }

    func appResignedActive() {
        poller?.stop()
    }

    func onboardingFinished() {
        guard !didScheduleDemo else { return }
        didScheduleDemo = true
        NotificationService.scheduleDemo(for: snapshot)
    }

    private func publishWidget() {
        snapshot.widgetSnapshot.save()
        WidgetCenter.shared.reloadAllTimelines()
    }

    // MARK: - Acciones

    func confirmReady() async {
        guard !readyConfirmed else { return }
        withAnimation(.spring(duration: 0.4)) { readyConfirmed = true }
        let lotId = lot?.id ?? "lote-4"
        let date = SurcoDate.isoDay(harvestDate)
        async let ready = api.markReady(lotId: lotId, date: date)
        async let pickup = api.pickup(action: "confirm")
        _ = await ready
        if let updated = await pickup { applyPickup(updated) }
    }

    func requestEarlier() async {
        withAnimation(.spring(duration: 0.4)) { earlierRequested = true }
        tab = .retiro
        if let updated = await api.pickup(action: "request-earlier") { applyPickup(updated) }
        showBanner(.init(title: "Pedido enviado", body: "\(snapshot.carrier.name) va a intentar adelantar tu retiro.",
                         status: .ok, link: .tab(.retiro)))
    }

    func saveHarvestDate(_ date: Date) async {
        harvestDateOverride = date
        _ = await api.markReady(lotId: lot?.id ?? "lote-4", date: SurcoDate.isoDay(date))
    }

    private func applyPickup(_ pickup: Pickup) {
        guard pickup.date.count >= 10 else { return }
        withAnimation(.spring(duration: 0.4)) { snapshot.pickup = pickup }
    }

    func callCarrier() {
        let digits = (snapshot.carrier.phone ?? "").filter { $0.isNumber || $0 == "+" }
        guard !digits.isEmpty, let url = URL(string: "tel:\(digits)") else { return }
        UIApplication.shared.open(url)
    }

    // MARK: - Avisos

    func showBanner(_ banner: Banner) {
        bannerTask?.cancel()
        withAnimation(.spring(duration: 0.45, bounce: 0.25)) { self.banner = banner }
        if banner.status != .ok { warningTick += 1 }
        bannerTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(5))
            guard !Task.isCancelled else { return }
            withAnimation(.spring(duration: 0.4)) { self?.banner = nil }
        }
    }

    func addLocalAlert(title: String, body: String, level: String) {
        let iso = Date.now.formatted(Date.ISO8601FormatStyle())
        let alert = Alert(id: UUID().uuidString, level: level, title: title, body: body, at: iso)
        withAnimation(.spring(duration: 0.4)) { localAlerts.insert(alert, at: 0) }
    }

    /// Una notificación llegó con la app abierta.
    func notificationPresented(title: String, body: String, level: String, link: String?) {
        let status = RoadStatus(loose: level)
        addLocalAlert(title: title, body: body, level: level)
        showBanner(.init(title: title, body: body, status: status == .ok ? .ok : .cortado, link: DeepLink(string: link)))
    }

    /// El productor tocó una notificación o una de sus acciones.
    func handleNotification(action: String, link: String?) async {
        switch action {
        case NotificationService.Action.adelantar:
            await requestEarlier()
        case NotificationService.Action.confirmar:
            await confirmReady()
            tab = .retiro
        default:
            if let deeplink = DeepLink(string: link) { open(deeplink) }
        }
    }

    func open(_ link: DeepLink) {
        switch link {
        case .tab(let tab):
            self.tab = tab
        case .road(let day):
            tab = .camino
            if let day, snapshot.forecastDay(day) != nil { selectedRoadDay = day }
        case .lot:
            tab = .hoy
            showLotDetail = true
        }
    }

    // MARK: - Simulación "día del retiro"

    func startSimulation() {
        simulationTask?.cancel()
        let p = snapshot.pickup
        let trucks = max(p.truckCount, 1)
        let attributes = PickupActivityAttributes(
            pickupId: p.id, lotName: lot?.name ?? "Lote", destination: p.destinationLabel,
            totalTrucks: trucks, totalTonnes: p.tonnes, window: p.windowLabel)
        let access = snapshot.todayStatus.rawValue
        let tonnes = p.tonnes
        // Etapas: llegan los camiones, cargan, salen a puerto y descargan.
        let steps: [(PickupStage, Int, Double, Int, String?)] = [
            (.programado, 0, 0, 40, nil),
            (.enCamino, 0, 0, 18, "Salieron \(trucks) camiones de la base."),
            (.cargando, min(3, trucks), tonnes * Double(min(3, trucks)) / Double(trucks), 12, "Ya cargaron \(min(3, trucks)) de \(trucks) camiones."),
            (.rumboPuerto, trucks, tonnes, 75, "Todos cargados. Van rumbo a \(p.destinationLabel)."),
            (.descargado, trucks, tonnes, 0, "Descargado en \(p.destinationLabel)."),
        ]
        simulating = true
        // Que la simulación siga avanzando aunque el productor salga a la pantalla de inicio para ver la Dynamic Island.
        endBackgroundTask()
        backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "simulacion-retiro") { [weak self] in
            self?.endBackgroundTask()
        }
        simulationTask = Task { [weak self] in
            for (index, step) in steps.enumerated() {
                guard let self, !Task.isCancelled else { return }
                let state = PickupActivityAttributes.ContentState(
                    stage: step.0.rawValue, trucksLoaded: step.1, tonnesLoaded: step.2,
                    etaMinutes: step.3, accessStatus: access)
                withAnimation(.spring(duration: 0.5)) {
                    self.pickupStage = step.0
                    self.trucksLoaded = step.1
                    self.tonnesLoaded = step.2
                }
                if index == 0 {
                    self.activityID = await LiveActivityService.start(attributes: attributes, state: state)
                } else if step.0 == .descargado {
                    await LiveActivityService.end(id: self.activityID, state: state)
                } else {
                    await LiveActivityService.update(id: self.activityID, state: state, alert: step.4)
                }
                if index < steps.count - 1 { try? await Task.sleep(for: Config.simulationStep) }
            }
            self?.simulating = false
            self?.endBackgroundTask()
        }
    }

    private func endBackgroundTask() {
        guard backgroundTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(backgroundTask)
        backgroundTask = .invalid
    }

    func resetSimulation() {
        simulationTask?.cancel()
        simulating = false
        endBackgroundTask()
        withAnimation { pickupStage = .programado; trucksLoaded = 0; tonnesLoaded = 0 }
        activityID = nil
        Task { await LiveActivityService.endAll() }
    }

    // MARK: - Automatización de la demo (argumentos de lanzamiento, para capturas)

    func applyLaunchArguments() {
        let defaults = UserDefaults.standard
        if let raw = defaults.string(forKey: "demoTab"), let tab = AppTab(rawValue: raw) { self.tab = tab }
        if let day = defaults.string(forKey: "demoDay") { selectedRoadDay = day }
        if defaults.bool(forKey: "demoLot") { showLotDetail = true }
        if defaults.bool(forKey: "demoReady") { readyConfirmed = true }
        if defaults.bool(forKey: "demoSimulate") { startSimulation() }
        if defaults.bool(forKey: "demoBanner"), let alert = snapshot.alerts.first {
            showBanner(.init(title: alert.title, body: alert.body, status: alert.status, link: .road(day: snapshot.firstCutDay?.date)))
        }
    }
}

```

## Código final

### `SurcoProductor/Model/Trip.swift`

```swift
import CoreLocation
import Foundation

/// Recorrido del camión: GET /api/producer/{token}/trip.
/// Base → asfalto → camino de tierra → lote, con el estado de cada tramo y el clima por día.
struct Trip: Codable, Sendable, Equatable {
    struct Place: Codable, Sendable, Equatable {
        var name: String
        var lngLat: [Double]
        var coordinate: CLLocationCoordinate2D? { lngLat.coordinate }
    }

    struct LotInfo: Codable, Sendable, Equatable {
        var id: String
        var name: String
        var crop: String
        var hectares: Double
        var tonnes: Double
        var ring: [[Double]]
        var center: [Double]
    }

    struct Leg: Codable, Sendable, Equatable {
        var name: String
        var surface: String
        var km: Double
    }

    struct Destination: Codable, Sendable, Equatable { var name: String? }

    struct Day: Codable, Sendable, Equatable, Identifiable {
        var date: String
        var status: RoadStatus
        var rainMm: Double
        var windKmh: Double?
        var gustKmh: Double?
        var humidity: Double?
        var tMax: Double?
        var tMin: Double?
        var waterCm: Double
        /// km desde la base donde el camino se corta ese día (nil = llega al lote).
        var cutAtKm: Double?
        /// Estado de cada tramo de tierra (mismo orden que `legs`).
        var legStatus: [RoadStatus]

        var id: String { date }
        var day: Date { SurcoDate.parse(date) ?? .now }
        var blocked: Bool { cutAtKm != nil }
    }

    var lot: LotInfo
    var base: Place
    var junction: [Double]?
    var destination: Destination
    var km: Double
    var asphaltKm: Double
    var dirtKm: Double
    /// Minutos de la base al lote.
    var toLotMin: Int
    var legs: [Leg]
    var path: [[Double]]
    /// Tramo de tierra de cada punto del recorrido (-1 = asfalto).
    var pathLeg: [Int]
    var dirtFrom: Int
    var days: [Day]

    func day(_ date: String?) -> Day? { days.first { $0.date == date } ?? days.first }

    var coordinates: [CLLocationCoordinate2D] { path.compactMap(\.coordinate) }

    /// Distancia acumulada (m) en cada punto del recorrido.
    var cumulative: [Double] {
        var out: [Double] = [0]
        let c = coordinates
        for i in 1..<max(1, c.count) {
            out.append(out[i - 1] + CLLocation(latitude: c[i - 1].latitude, longitude: c[i - 1].longitude)
                .distance(from: CLLocation(latitude: c[i].latitude, longitude: c[i].longitude)))
        }
        return out
    }

    /// Tramos para dibujar: asfalto + cada tramo de tierra con su estado ese día.
    func segments(on day: Day?) -> [Segment] {
        let c = coordinates
        guard c.count > 1 else { return [] }
        var out: [Segment] = []
        var start = 0
        func status(_ i: Int) -> RoadStatus? {
            let li = pathLeg[safe: i] ?? -1
            guard li >= 0 else { return nil }
            return day?.legStatus[safe: li] ?? .ok
        }
        for i in 1..<c.count {
            let changes = status(i) != status(start) || (pathLeg[safe: i] ?? -1) != (pathLeg[safe: start] ?? -1)
            if changes || i == c.count - 1 {
                out.append(Segment(id: out.count, coordinates: Array(c[start...i]), status: status(start)))
                start = i
            }
        }
        return out
    }

    struct Segment: Identifiable {
        var id: Int
        var coordinates: [CLLocationCoordinate2D]
        /// nil = asfalto
        var status: RoadStatus?
    }
}
```

### `SurcoProductor/Features/Today/TripMap.swift`

```swift
import MapKit
import SwiftUI

/// Mapa satelital 3D con el recorrido real del camión: base → asfalto → camino de tierra → lote.
/// Cada tramo de tierra se colorea con el estado del día elegido. "Ver recorrido" anima el camión con la cámara
/// siguiéndolo; si ese día el camino se corta, frena antes del corte.
struct TripMap: View {
    var trip: Trip
    var day: Trip.Day?
    @Binding var playing: Bool
    /// Cuánto tapa el panel inferior (para encuadrar arriba de él).
    var bottomInset: CGFloat = 320

    @State private var position: MapCameraPosition = .automatic
    @State private var cameraVersion = 0
    @State private var truck: CLLocationCoordinate2D?
    @State private var truckHeading: Double = 0
    @State private var finished: Outcome?

    enum Outcome: Equatable { case arrived, stopped(km: Double, waterCm: Double) }

    var body: some View {
        MapReader { proxy in
            Map(position: $position, interactionModes: playing ? [] : .all) {
                MapPolygon(coordinates: trip.lot.ring.compactMap(\.coordinate))
                    .foregroundStyle(Color.grass.opacity(0.22))
                    .stroke(Color.grass, lineWidth: 3)
                ForEach(trip.segments(on: day)) { seg in
                    MapPolyline(coordinates: seg.coordinates)
                        .stroke(Color.black.opacity(0.55), style: StrokeStyle(lineWidth: seg.status == nil ? 7 : 10, lineCap: .round, lineJoin: .round))
                    MapPolyline(coordinates: seg.coordinates)
                        .stroke(seg.status?.color ?? Color.onDark.opacity(0.85),
                                style: StrokeStyle(lineWidth: seg.status == nil ? 3.5 : 6, lineCap: .round, lineJoin: .round))
                }
            }
            .mapStyle(.imagery(elevation: .realistic))
            .mapControls { MapCompass().mapControlVisibility(.hidden) }
            .onMapCameraChange(frequency: .continuous) { _ in cameraVersion &+= 1 }
            // Etiquetas en SwiftUI: con relieve realista las Annotation pueden quedar tapadas por el terreno.
            .overlay { labels(proxy) }
        }
        .onAppear { position = .camera(overview) }
        .onChange(of: day?.date) { _, _ in
            guard !playing else { return }
            truck = nil
            finished = nil
            withAnimation(.easeInOut(duration: 0.6)) { position = .camera(overview) }
        }
        .task(id: playing) {
            if playing { await drive() } else if finished != nil || truck != nil {
                finished = nil
                truck = nil
                withAnimation(.easeInOut(duration: 0.8)) { position = .camera(overview) }
            }
        }
    }

    // MARK: - Recorrido animado

    private func drive() async {
        let c = trip.coordinates, s = trip.cumulative
        guard c.count > 1, let total = s.last else { playing = false; return }
        finished = nil
        let limit = day?.cutAtKm.map { max(0, $0 * 1000 - 70) } ?? total
        let dirtStart = s[safe: trip.dirtFrom] ?? total
        var pos = 0.0
        var heading = bearing(c[0], c[min(4, c.count - 1)])
        truck = c[0]
        truckHeading = heading
        let dt = 0.05
        while pos < limit, !Task.isCancelled {
            let onDirt = pos >= dirtStart
            // timelapse: el asfalto pasa rápido, la tierra despacio para ver el camino
            let speed = onDirt ? 160.0 : 1400.0
            let ease = min(1, max(0.15, (limit - pos) / (onDirt ? 150 : 900)))
            pos = min(limit, pos + speed * ease * dt)
            let (here, i) = point(at: pos, c, s)
            let ahead = point(at: min(total, pos + (onDirt ? 40 : 250)), c, s).0
            let target = bearing(here, ahead)
            var dh = target - heading
            dh = atan2(sin(dh * .pi / 180), cos(dh * .pi / 180)) * 180 / .pi
            heading += dh * 0.15
            _ = i
            truck = here
            truckHeading = heading
            withAnimation(.linear(duration: dt)) {
                position = .camera(MapCamera(centerCoordinate: here, distance: onDirt ? 650 : 2600, heading: heading, pitch: onDirt ? 68 : 55))
            }
            try? await Task.sleep(for: .milliseconds(Int(dt * 1000)))
        }
        guard !Task.isCancelled else { return }
        if let d = day, let km = d.cutAtKm {
            finished = .stopped(km: km, waterCm: d.waterCm)
            // muestra el tramo cortado adelante
            let (cutPt, _) = point(at: min(total, km * 1000 + 40), c, s)
            withAnimation(.easeInOut(duration: 1.2)) {
                position = .camera(MapCamera(centerCoordinate: cutPt, distance: 520, heading: truckHeading, pitch: 62))
            }
        } else {
            finished = .arrived
            if let lotCenter = trip.lot.center.coordinate {
                withAnimation(.easeInOut(duration: 1.2)) {
                    position = .camera(MapCamera(centerCoordinate: lotCenter, distance: 1600, heading: truckHeading, pitch: 55))
                }
            }
        }
        try? await Task.sleep(for: .seconds(3.5))
        guard !Task.isCancelled else { return }
        playing = false
        finished = nil
        truck = nil
        withAnimation(.easeInOut(duration: 1.0)) { position = .camera(overview) }
    }

    private func point(at m: Double, _ c: [CLLocationCoordinate2D], _ s: [Double]) -> (CLLocationCoordinate2D, Int) {
        var lo = 0, hi = s.count - 1
        while hi - lo > 1 { let mid = (lo + hi) / 2; if s[mid] <= m { lo = mid } else { hi = mid } }
        let span = s[hi] - s[lo]
        let t = span > 0 ? (m - s[lo]) / span : 0
        return (CLLocationCoordinate2D(latitude: c[lo].latitude + (c[hi].latitude - c[lo].latitude) * t,
                                       longitude: c[lo].longitude + (c[hi].longitude - c[lo].longitude) * t), lo)
    }

    private func bearing(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D) -> Double {
        let dx = (b.longitude - a.longitude) * cos(a.latitude * .pi / 180)
        let dy = b.latitude - a.latitude
        return atan2(dx, dy) * 180 / .pi
    }

    // MARK: - Etiquetas

    @ViewBuilder
    private func labels(_ proxy: MapProxy) -> some View {
        let _ = cameraVersion
        ZStack(alignment: .topLeading) {
            Color.clear
            if let base = trip.base.coordinate, let p = proxy.convert(base, to: .local) {
                Tag(text: "Base · \(trip.base.name.replacingOccurrences(of: "Base ", with: "").components(separatedBy: " · ").last ?? "")",
                    symbol: "building.2.fill", fill: Color.onDark, ink: .black)
                    .position(p)
            }
            if let center = trip.lot.center.coordinate, let p = proxy.convert(center, to: .local) {
                Tag(text: "\(trip.lot.name) · \(Fmt.int(trip.lot.hectares)) ha", symbol: "leaf.fill", fill: Color.grass, ink: .black)
                    .position(p)
            }
            if let d = day, let km = d.cutAtKm, let cut = cutCoordinate(km), let p = proxy.convert(cut, to: .local) {
                Tag(text: d.waterCm >= 1 ? "Corte · \(Fmt.dec(d.waterCm)) cm de agua" : "Camino cortado",
                    symbol: "xmark.octagon.fill", fill: Color.surcoCut, ink: .white)
                    .position(x: p.x, y: p.y - 22)
            }
            if let truck, let p = proxy.convert(truck, to: .local) {
                TruckMarker(heading: truckHeading)
                    .position(p)
                    .accessibilityLabel("Camión")
            }
        }
        .allowsHitTesting(false)
        .overlay(alignment: .top) {
            if let finished {
                OutcomeBanner(outcome: finished, lot: trip.lot.name)
                    .padding(.top, 150)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.spring(duration: 0.4), value: finished)
    }

    private func cutCoordinate(_ km: Double) -> CLLocationCoordinate2D? {
        let c = trip.coordinates, s = trip.cumulative
        guard c.count > 1 else { return nil }
        return point(at: km * 1000, c, s).0
    }

    /// Todo el recorrido encuadrado arriba del panel inferior.
    private var overview: MapCamera {
        var coords = trip.coordinates
        coords += trip.lot.ring.compactMap(\.coordinate)
        guard !coords.isEmpty else {
            return MapCamera(centerCoordinate: CLLocationCoordinate2D(latitude: -33.07, longitude: -60.95), distance: 15000)
        }
        let lats = coords.map(\.latitude), lngs = coords.map(\.longitude)
        let latSpan = lats.max()! - lats.min()!, lngSpan = lngs.max()! - lngs.min()!
        let spanMeters = max(latSpan * 111_000, lngSpan * 93_000)
        let center = CLLocationCoordinate2D(latitude: (lats.max()! + lats.min()!) / 2 - latSpan * 0.32,
                                            longitude: (lngs.max()! + lngs.min()!) / 2)
        return MapCamera(centerCoordinate: center, distance: max(spanMeters * 3.6, 5000), heading: 0, pitch: 35)
    }
}

/// Píldora con ícono sobre el mapa.
private struct Tag: View {
    var text: String
    var symbol: String
    var fill: Color
    var ink: Color

    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: symbol).font(.system(size: 11, weight: .bold))
            Text(text).font(.heading(12, relativeTo: .caption))
        }
        .foregroundStyle(ink)
        .padding(.horizontal, 9).padding(.vertical, 5)
        .background(fill, in: Capsule())
        .shadow(color: .black.opacity(0.35), radius: 6, y: 2)
        .fixedSize()
    }
}

/// Camión visto desde arriba, girado según el rumbo.
private struct TruckMarker: View {
    var heading: Double

    var body: some View {
        ZStack {
            Circle().fill(Color.grass.opacity(0.25)).frame(width: 46, height: 46)
            Circle().fill(Color.grass).frame(width: 30, height: 30)
                .overlay(Circle().strokeBorder(.white, lineWidth: 2))
            Image(systemName: "truck.box.fill")
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(.black)
        }
        .shadow(color: .black.opacity(0.4), radius: 8, y: 3)
    }
}

private struct OutcomeBanner: View {
    var outcome: TripMap.Outcome
    var lot: String

    var body: some View {
        HStack(spacing: 10) {
            switch outcome {
            case .arrived:
                Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.grass)
                Text("El camión llega a \(lot)").font(.heading(15, relativeTo: .headline))
            case .stopped(let km, let water):
                Image(systemName: "xmark.octagon.fill").foregroundStyle(Color.surcoCut)
                Text(water >= 1 ? "No entra: \(Fmt.dec(water)) cm de agua en el camino" : "No entra: el camino está cortado")
                    .font(.heading(15, relativeTo: .headline))
                let _ = km
            }
        }
        .foregroundStyle(Color.onDark)
        .padding(.horizontal, 16).padding(.vertical, 10)
        .glassEffect(.regular.tint(Color.ink.opacity(0.55)), in: Capsule())
    }
}
```

### `SurcoProductor/Features/Today/TodayView.swift`

```swift
import SwiftUI

/// Tab "Mi lote": mapa satelital con el recorrido real del camión + panel con lo justo:
/// estado del camino, los días, el recorrido de ese día, el retiro, el clima y "cosecha lista".
struct TodayView: View {
    @Environment(SurcoStore.self) private var store
    @State private var detent: PanelDetent = .medium
    @State private var playing = false

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .top) {
                if let trip = store.trip {
                    TripMap(trip: trip, day: trip.day(store.selectedRoadDay), playing: $playing)
                        .ignoresSafeArea()
                } else {
                    LotMap(snapshot: store.snapshot, onLotTap: { store.showLotDetail = true })
                        .ignoresSafeArea()
                }
                HUDGradient().ignoresSafeArea().allowsHitTesting(false)

                TodayHeader()
                    .padding(.horizontal, 12)
                    .padding(.top, 4)

                BottomPanel(detent: $detent, containerHeight: geo.size.height) {
                    TodayPanelContent(detent: $detent, onPlay: play)
                }
                .opacity(playing ? 0 : 1)
                .allowsHitTesting(!playing)
            }
        }
        .overlay(alignment: .bottom) {
            if playing {
                Button { playing = false } label: {
                    Label("Detener recorrido", systemImage: "stop.fill").font(.heading(15, relativeTo: .headline))
                }
                .buttonStyle(.glass)
                .padding(.bottom, 24)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(duration: 0.4), value: playing)
        .task {
            if let raw = UserDefaults.standard.string(forKey: "demoPanel"), let d = PanelDetent(rawValue: raw) { detent = d }
            if UserDefaults.standard.bool(forKey: "demoPlay") { play() }
        }
    }

    private func play() {
        guard store.trip != nil else { return }
        playing = true
    }
}

/// Tarjeta superior: quién sos y qué lote, nada más.
struct TodayHeader: View {
    @Environment(SurcoStore.self) private var store

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(store.snapshot.producer.farm).heading(19, relativeTo: .headline)
                if let lot = store.lot {
                    Text("\(lot.name) · \(lot.cropName) · \(Fmt.int(lot.hectares)) ha")
                        .font(.bodyText(13, relativeTo: .footnote))
                        .foregroundStyle(Color.onDark2)
                }
            }
            Spacer(minLength: 8)
            UpdatedLabel(date: store.lastUpdated, live: store.source == .live)
        }
        .padding(14)
        .glassEffect(.regular.tint(Color.ink.opacity(0.45)), in: .rect(cornerRadius: Radius.card))
    }
}

struct UpdatedLabel: View {
    var date: Date
    var live: Bool

    var body: some View {
        TimelineView(.periodic(from: .now, by: 20)) { context in
            let minutes = max(0, Int(context.date.timeIntervalSince(date) / 60))
            HStack(spacing: 5) {
                Circle().fill(live ? Color.grass : Color.onDark3).frame(width: 6, height: 6)
                Text(minutes < 1 ? "En vivo" : "Hace \(minutes) min")
                    .font(.bodyText(12, relativeTo: .caption))
                    .foregroundStyle(Color.onDark2)
                    .contentTransition(.numericText())
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel(minutes < 1 ? "Actualizado recién" : "Actualizado hace \(minutes) minutos")
        }
    }
}

#Preview("Mi lote") {
    TodayView().environment(SurcoStore.shared).preferredColorScheme(.dark)
}
```

### `SurcoProductor/Features/Today/BottomPanel.swift`

```swift
import SwiftUI

enum PanelDetent: String, CaseIterable {
    case collapsed, medium, large

    func height(in container: CGFloat) -> CGFloat {
        switch self {
        case .collapsed: 190
        case .medium: max(container * 0.62, 470)
        case .large: container - 130
        }
    }
}

/// Panel inferior de Liquid Glass con 3 alturas (colapsado, medio, grande), con resortes y arrastre.
struct BottomPanel<Content: View>: View {
    @Binding var detent: PanelDetent
    var containerHeight: CGFloat
    @ViewBuilder var content: Content

    @GestureState private var drag: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let base = detent.height(in: containerHeight)
        let height = min(max(base - drag, 150), containerHeight * 0.94)
        VStack(spacing: 0) {
            Spacer(minLength: 0)
            VStack(spacing: 0) {
                grabber
                ScrollView {
                    content
                        .padding(.horizontal, 18)
                        .padding(.bottom, 24)
                }
                .scrollDisabled(detent != .large)
                .scrollIndicators(.hidden)
                .refreshable { await SurcoStore.shared.refresh() }
            }
            .frame(height: height, alignment: .top)
            .frame(maxWidth: .infinity)
            .glassEffect(.regular.tint(Color.ink.opacity(0.55)), in: .rect(cornerRadius: Radius.panel))
            .padding(.horizontal, 6)
            .padding(.bottom, 2)
        }
        .animation(reduceMotion ? .easeInOut(duration: 0.2) : .spring(duration: 0.45, bounce: 0.18), value: detent)
    }

    private var grabber: some View {
        Capsule()
            .fill(Color.onDark.opacity(0.5))
            .frame(width: 40, height: 5)
            .padding(.top, 10)
            .padding(.bottom, 12)
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 4)
                    .updating($drag) { value, state, _ in state = value.translation.height }
                    .onEnded { value in
                        let projected = detent.height(in: containerHeight) - value.predictedEndTranslation.height
                        detent = PanelDetent.allCases.min {
                            abs($0.height(in: containerHeight) - projected) < abs($1.height(in: containerHeight) - projected)
                        } ?? .medium
                    }
            )
            .onTapGesture { cycle() }
            .accessibilityElement()
            .accessibilityLabel("Panel del día")
            .accessibilityValue(detentName)
            .accessibilityHint("Deslizá hacia arriba o abajo para cambiar el tamaño")
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: detent = detent == .collapsed ? .medium : .large
                case .decrement: detent = detent == .large ? .medium : .collapsed
                @unknown default: break
                }
            }
    }

    private var detentName: String {
        switch detent {
        case .collapsed: "colapsado"
        case .medium: "medio"
        case .large: "completo"
        }
    }

    private func cycle() {
        switch detent {
        case .collapsed: detent = .medium
        case .medium: detent = .large
        case .large: detent = .collapsed
        }
    }
}

/// Lo que va adentro del panel: solo datos limpios, de lo más urgente a lo más detallado.
struct TodayPanelContent: View {
    @Environment(SurcoStore.self) private var store
    @Binding var detent: PanelDetent
    var onPlay: () -> Void = {}

    var body: some View {
        @Bindable var store = store
        let day = store.trip?.day(store.selectedRoadDay)
        VStack(alignment: .leading, spacing: 18) {
            AccessStatusHeader(snapshot: store.snapshot)
                .onTapGesture { if detent == .collapsed { detent = .medium } }
            DayStrip(days: Array(store.snapshot.forecast.prefix(16)), selection: $store.selectedRoadDay)
            if let trip = store.trip, let day {
                TripCard(trip: trip, day: day, pickup: store.snapshot.pickup, onPlay: onPlay)
                WeatherCard(day: day)
            }
            PickupCard(pickup: store.snapshot.pickup, carrier: store.snapshot.carrier.name)
            ConfirmReadyButton()
        }
    }
}

/// El recorrido del camión el día elegido: horarios, km de asfalto y de tierra, y si entra o no.
struct TripCard: View {
    var trip: Trip
    var day: Trip.Day
    var pickup: Pickup
    var onPlay: () -> Void

    /// Llega al lote al abrir la ventana del retiro (o 06:00) y sale de la base antes.
    private var times: (leave: String, arrive: String) {
        let start = (pickup.date == day.date && pickup.hasWindow) ? minutes(pickup.from) : 6 * 60
        let leave = ((start - trip.toLotMin - 10) / 5) * 5
        return (hhmm(leave), hhmm(start))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("El recorrido del camión").overline()
                Spacer()
                Text(SurcoDate.shortCap(day.day)).font(.data(.caption, weight: .bold)).foregroundStyle(Color.onDark2)
            }
            VStack(alignment: .leading, spacing: 12) {
                Stop(color: .onDark, time: times.leave, title: "Sale de la base", detail: trip.base.name.replacingOccurrences(of: "Base ", with: ""))
                Stop(color: .onDark3, time: nil, title: "Asfalto", detail: Fmt.km(trip.asphaltKm))
                Stop(color: day.blocked ? .surcoCut : (day.status == .riesgo ? .surcoWarn : .surcoOK), time: nil,
                     title: "Camino de tierra", detail: dirtDetail)
                if day.blocked {
                    Stop(color: .surcoCut, time: nil, title: "No llega al lote",
                         detail: day.waterCm >= 1 ? "\(Fmt.dec(day.waterCm)) cm de agua en el camino" : "El camino está cortado")
                } else {
                    Stop(color: .grass, time: times.arrive, title: "Llega a \(trip.lot.name)", detail: "\(Fmt.km(trip.km)) · \(trip.toLotMin) min desde la base")
                }
            }
            Button(action: onPlay) {
                Label("Ver recorrido", systemImage: "play.fill")
                    .font(.heading(16, relativeTo: .headline))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 4)
            }
            .buttonStyle(.glassProminent)
            .tint(Color.grass)
            .foregroundStyle(.black)
            .accessibilityHint("Muestra en el mapa el camino que hace el camión ese día")
        }
        .padding(16)
        .background(Color.onDark.opacity(0.06), in: .rect(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.onDark.opacity(0.12)))
    }

    private var dirtDetail: String {
        let names = trip.legs.map(\.name).filter { $0 != "Camino rural s/n" }
        let via = names.isEmpty ? "" : " · \(names.joined(separator: ", "))"
        return "\(Fmt.km(trip.dirtKm)) · \(day.blocked ? "cortado" : day.status.phrase)\(via)"
    }

    private func minutes(_ s: String) -> Int { (Int(s.prefix(2)) ?? 6) * 60 + (Int(s.dropFirst(3).prefix(2)) ?? 0) }
    private func hhmm(_ m: Int) -> String { String(format: "%02d:%02d", ((m % 1440) + 1440) % 1440 / 60, ((m % 60) + 60) % 60) }

    private struct Stop: View {
        var color: Color
        var time: String?
        var title: String
        var detail: String

        var body: some View {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Circle().fill(color).frame(width: 10, height: 10).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 1 }
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 8) {
                        if let time { Text(time).font(.data(.subheadline, weight: .bold)).foregroundStyle(Color.onDark) }
                        Text(title).font(.bodyMedium(15, relativeTo: .subheadline)).foregroundStyle(Color.onDark)
                    }
                    Text(detail).font(.bodyText(13, relativeTo: .footnote)).foregroundStyle(Color.onDark2)
                }
            }
            .accessibilityElement(children: .combine)
        }
    }
}

/// Clima del día en el lote: lluvia, viento, humedad.
struct WeatherCard: View {
    var day: Trip.Day

    var body: some View {
        HStack(spacing: 0) {
            cell("Lluvia", Fmt.mm(day.rainMm), "cloud.rain.fill", day.rainMm >= 20 ? .surcoWater : .onDark)
            divider
            cell("Viento", day.windKmh.map { "\(Fmt.int($0)) km/h" } ?? "—", "wind", .onDark)
            divider
            cell("Humedad", day.humidity.map { "\(Fmt.int($0)) %" } ?? "—", "humidity.fill", (day.humidity ?? 0) >= 85 ? .surcoWarn : .onDark)
        }
        .padding(.vertical, 14)
        .background(Color.onDark.opacity(0.06), in: .rect(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.onDark.opacity(0.12)))
        .accessibilityElement(children: .combine)
    }

    private var divider: some View { Rectangle().fill(Color.onDark.opacity(0.12)).frame(width: 1, height: 34) }

    private func cell(_ label: String, _ value: String, _ symbol: String, _ tint: Color) -> some View {
        VStack(spacing: 4) {
            Label(label, systemImage: symbol).font(.bodyText(12, relativeTo: .caption)).foregroundStyle(Color.onDark2)
            Text(value).font(.data(.headline, weight: .bold)).foregroundStyle(tint)
        }
        .frame(maxWidth: .infinity)
    }
}

/// "Tu camino: en riesgo · se corta el jue 03"
struct AccessStatusHeader: View {
    var snapshot: ProducerSnapshot

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Tu camino").overline()
                Spacer()
                StatusPill(status: snapshot.headlineStatus)
            }
            Text("Tu camino: \(Text(snapshot.headlineStatus.phrase).foregroundStyle(snapshot.headlineStatus.color))")
                .heading(30, relativeTo: .largeTitle)
                .fixedSize(horizontal: false, vertical: true)
            if let cut = snapshot.cutPhrase {
                HStack(spacing: 8) {
                    Image(systemName: "xmark.octagon.fill").foregroundStyle(Color.surcoCut)
                    Text(cut.capitalizedFirst)
                        .font(.bodyMedium(17, relativeTo: .headline))
                        .foregroundStyle(Color.onDark)
                    if let n = snapshot.daysUntilCut, n > 0 {
                        Text("· \(SurcoDate.relative(daysAhead: n))")
                            .font(.data(.subheadline, weight: .bold))
                            .foregroundStyle(Color.surcoWarn)
                            .contentTransition(.numericText(value: Double(n)))
                    }
                }
            } else {
                Label("Sin cortes previstos en 16 días", systemImage: "checkmark.circle.fill")
                    .font(.bodyMedium(16)).foregroundStyle(Color.onDark2)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview("Panel") {
    @Previewable @State var detent: PanelDetent = .large
    GeometryReader { geo in
        ZStack {
            SatelliteBackground()
            BottomPanel(detent: $detent, containerHeight: geo.size.height) {
                TodayPanelContent(detent: $detent)
            }
        }
    }
    .environment(SurcoStore.shared)
}
```

### `SurcoProductor/App/RootView.swift`

```swift
import SwiftUI

struct RootView: View {
    @Environment(SurcoStore.self) private var store

    var body: some View {
        @Bindable var store = store
        // Dos pestañas, datos limpios: el lote con el recorrido del camión, y el retiro.
        TabView(selection: Binding(get: { store.tab == .retiro ? AppTab.retiro : AppTab.hoy }, set: { store.tab = $0 })) {
            Tab("Mi lote", systemImage: "map.fill", value: AppTab.hoy) { TodayView() }
            Tab("Retiro", systemImage: "truck.box.fill", value: AppTab.retiro) { PickupView() }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .overlay(alignment: .top) {
            if let banner = store.banner {
                BannerView(banner: banner) {
                    if let link = banner.link { store.open(link) }
                    withAnimation(.spring) { store.banner = nil }
                }
                .padding(.horizontal, 12)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .sensoryFeedback(.warning, trigger: store.warningTick)
        .sensoryFeedback(.success, trigger: store.readyConfirmed) { _, new in new }
        .sheet(isPresented: $store.showLotDetail) {
            LotDetailView()
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
    }
}

/// Banner animado cuando cambia algo o llega un aviso con la app abierta.
struct BannerView: View {
    var banner: SurcoStore.Banner
    var onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: banner.status.symbol)
                    .font(.system(size: 15, weight: .heavy))
                    .foregroundStyle(banner.status.color)
                    .frame(width: 34, height: 34)
                    .background(banner.status.color.opacity(0.2), in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text(banner.title).font(.heading(15, relativeTo: .headline)).foregroundStyle(Color.onDark)
                    Text(banner.body).font(.bodyText(13, relativeTo: .footnote)).foregroundStyle(Color.onDark2)
                        .lineLimit(3)
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.tint(Color.ink.opacity(0.5)).interactive(), in: .rect(cornerRadius: Radius.card))
        .accessibilityElement(children: .combine)
        .accessibilityHint("Abre el detalle")
    }
}

#Preview("Root") {
    RootView().environment(SurcoStore.shared).preferredColorScheme(.dark)
}

#Preview("Banner") {
    BannerView(banner: .init(title: "⚠️ Tu camino se corta el jue 03", body: "Retirá antes del miércoles.", status: .cortado, link: nil)) {}
        .padding()
        .background(Color.ink)
}
```

### `SurcoProductor/App/Config.swift`

```swift
import Foundation

enum Config {
    /// Backend de Surco. Vacío = solo el mock del bundle (demo.json).
    static let apiBaseURL = "https://surco-silk.vercel.app"
    /// Código del productor que manda el transportista. En la demo, La Celina (Roberto Cagnoli · Lote 5),
    /// el mismo cliente que se muestra en el panel web.
    static let defaultProducerToken = "celina"
    /// "Tiempo real": cada cuánto se vuelve a pedir el estado con la app abierta.
    static let pollInterval: Duration = .seconds(60)
    /// Si la red tarda más que esto, se usa el mock sin mostrar error.
    static let requestTimeout: TimeInterval = 6
    /// Cada cuánto avanza "Simular día del retiro".
    static let simulationStep: Duration = .seconds(8)
}
```

### `SurcoProductor/Services/APIClient.swift`

```swift
import Foundation

/// Cliente del backend. Nunca tira error hacia la UI: si algo falla, devuelve el mock.
struct APIClient: Sendable {
    enum Source: Sendable, Equatable { case live, bundled }

    var baseURL: String = Config.apiBaseURL
    var token: String

    private var session: URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = Config.requestTimeout
        config.timeoutIntervalForResource = Config.requestTimeout * 2
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }

    private func url(_ path: String, query: [URLQueryItem] = []) -> URL? {
        let trimmed = baseURL.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty, var comps = URLComponents(string: trimmed) else { return nil }
        let safeToken = token.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? "demo"
        comps.path = "/api/producer/\(safeToken)" + path
        comps.queryItems = query.isEmpty ? nil : query
        return comps.url
    }

    /// GET /api/producer/{token}?scenario=nino|base
    func producer(scenario: ScenarioKind) async -> (ProducerSnapshot, Source) {
        guard let url = url("", query: [URLQueryItem(name: "scenario", value: scenario.rawValue)]) else {
            return (MockData.snapshot, .bundled)
        }
        do {
            let (data, response) = try await session.data(from: url)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return (MockData.snapshot, .bundled) }
            let snapshot = try JSONDecoder().decode(ProducerSnapshot.self, from: data)
            return (snapshot, .live)
        } catch {
            return (MockData.snapshot, .bundled)
        }
    }

    /// GET /api/producer/{token}/trip → recorrido del camión. Sin red, el del bundle.
    func trip() async -> Trip? {
        guard let url = url("/trip") else { return MockData.trip }
        do {
            let (data, response) = try await session.data(from: url)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return MockData.trip }
            return try JSONDecoder().decode(Trip.self, from: data)
        } catch {
            return MockData.trip
        }
    }

    /// POST /api/producer/{token}/ready
    @discardableResult
    func markReady(lotId: String, date: String) async -> Bool {
        await post("/ready", body: ["lotId": lotId, "date": date]) != nil
    }

    /// POST /api/producer/{token}/pickup → devuelve el retiro actualizado si el backend lo manda.
    func pickup(action: String) async -> Pickup? {
        guard let data = await post("/pickup", body: ["action": action]) else { return nil }
        if let pickup = try? JSONDecoder().decode(Pickup.self, from: data) { return pickup }
        struct Wrapped: Decodable { var pickup: Pickup }
        return (try? JSONDecoder().decode(Wrapped.self, from: data))?.pickup
    }

    /// POST /api/producer/{token}/device
    func registerDevice(apnsToken: String) async {
        _ = await post("/device", body: ["apnsToken": apnsToken])
    }

    private func post(_ path: String, body: [String: String]) async -> Data? {
        guard let url = url(path) else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(body)
        do {
            let (data, response) = try await session.data(for: request)
            guard let code = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(code) else { return nil }
            return data
        } catch {
            return nil
        }
    }
}
```

### `SurcoProductor/Services/MockData.swift`

```swift
import Foundation

/// El escenario guardado en el bundle: copia exacta de docs/demo-producer.json.
/// Es la red de seguridad de la demo: si no hay red o la URL está vacía, se usa esto sin mostrar error.
enum MockData {
    /// Último recurso si demo.json no se puede leer: la app igual abre.
    static let fallback = ProducerSnapshot(
        producer: Producer(name: "Martín Ruiz", farm: "Est. La Esperanza", phone: nil),
        carrier: Carrier(name: "Transportes Pampa", phone: nil, base: [-61.159, -33.0468]),
        lots: [Lot(id: "lote-1", name: "Lote 4", hectares: 186, crop: "trigo", cropSource: "satellite", cropConfidence: 0.88,
                   tonnes: 1210, harvestReady: "2026-11-30",
                   ring: [[-60.92295, -33.066803], [-60.909377, -33.059528], [-60.90225, -33.068997], [-60.915823, -33.076272]])],
        access: Access(legs: []),
        forecast: [ForecastDay(date: "2026-11-28", rainMm: 0, rainNinoMm: 0, roadStatus: .ok)],
        enso: Enso(oni: 2.46, season: "ASO 2026", phase: "nino", strength: "muy fuerte"),
        scenario: nil, pickups: nil,
        pickup: Pickup(id: "r-4", lotId: "lote-1", truckIds: nil, date: "2026-11-30", from: "06:00", to: "14:00", tonnes: 240,
                       destinationId: nil, destinationName: "Timbúes", destination: "Timbúes", status: "programado",
                       movedByNino: true, reason: nil, trucks: 8),
        alerts: [], actions: [], aiSummary: "", updatedAt: nil)

    static let snapshot: ProducerSnapshot = load()

    /// Recorrido del camión de La Celina guardado en el bundle (trip.json).
    static let trip: Trip? = {
        guard let url = Bundle.main.url(forResource: "trip", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Trip.self, from: data)
    }()

    static func load(bundle: Bundle = .main) -> ProducerSnapshot {
        guard let url = bundle.url(forResource: "demo", withExtension: "json"),
              let data = try? Data(contentsOf: url) else {
            return fallback
        }
        do {
            return try JSONDecoder().decode(ProducerSnapshot.self, from: data)
        } catch {
            _ = error
            return fallback
        }
    }
}
```
