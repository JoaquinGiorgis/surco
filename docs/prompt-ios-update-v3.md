# Surco Productor iOS · actualización v1.2.0 (build 6): puerto y río

Actualizá la app **Surco Productor** que ya está en TestFlight (v1.1.0, build 5) con estos cambios y subí un build nuevo. No toques nada más.

## Qué cambia
En la tab **Mi lote**, abajo de la tarjeta del retiro, aparece una tarjeta nueva **"Después del lote · puerto"**:
- **"El sáb 12 se viene la ola":**
  - Explica que ese día se reabren los caminos después de 8 días cortados y sale todo el grano de la zona junto.
  - Cuántos camiones por día van al Gran Rosario (~4.600, el doble de lo normal) y hasta cuándo dura la ola.
  - Cuántos viajes son las toneladas del productor.
  - **Cuándo conviene ir:** hasta el jue 03 conviene salir ya; del sáb 12 al dom 20, solo con cupo y de noche; desde el lun 21 vuelve a lo normal.
- **Tu grano va a Timbúes:** toneladas en buques anunciados en esa terminal (line-up MAGyP) y el grano principal.
- **Paraná en Rosario:** altura actual, cuánto subió en 30 días y el pico del pronóstico del INA (avisa si pasa el nivel de alerta).

## Contrato del backend (ya está en producción)
`GET https://surco-silk.vercel.app/api/producer/{token}/trip` ahora trae un campo nuevo `port` (opcional: si no viene, la tarjeta no se muestra):

```json
"port": {
  "terminal": { "name": "Timbúes", "announcedTonnes": 777730, "mainGrain": { "name": "Trigo", "tonnes": 320000 }, "lineupDate": "2026-11-16" },
  "river": { "station": "Rosario", "m": 4.98, "date": "2026-11-28", "alert": 5, "change30d": 1.13, "peak": { "date": "2026-12-01", "m": 5.04 }, "live": true },
  "wave": {
    "date": "2026-12-12", "firstCut": "2026-12-04", "days": 8,
    "trucksPerDay": 4600, "normalTrucksPerDay": 2300,
    "lastOpen": "2026-12-03", "until": "2026-12-20", "normalFrom": "2026-12-21"
  }
}
```
`terminal`, `peak` y `wave` pueden venir en `null`; los campos nuevos de `wave` son opcionales.

## Pasos
1. **`SurcoProductor/Model/Trip.swift`**:
   - Agregá la propiedad `var port: Port?` debajo de `var days: [Day]`.
   - Pegá el struct `Port` (código abajo) dentro de `struct Trip`, antes de `struct Segment`.
2. Creá **`SurcoProductor/Features/Today/PortCard.swift`** con el código de abajo.
3. **`SurcoProductor/Features/Today/BottomPanel.swift`**, en `TodayPanelContent`: justo después de `PickupCard(pickup: store.snapshot.pickup, carrier: store.snapshot.carrier.name)`, agregá:
   ```swift
   if let trip = store.trip, let port = trip.port { PortCard(port: port, lotTonnes: trip.lot.tonnes) }
   ```
4. **`SurcoProductor/Resources/trip.json`** (la copia offline de La Celina): reemplazalo con la respuesta actual del backend:
   ```bash
   curl -s https://surco-silk.vercel.app/api/producer/celina/trip > SurcoProductor/Resources/trip.json
   ```
   Comprobá que tenga `"port"` y `"trucksPerDay"` adentro.
5. Si el proyecto usa XcodeGen, corré `xcodegen generate` para que entre el archivo nuevo. Si no, agregá `PortCard.swift` al target `SurcoProductor`.
6. Subí la versión a **1.2.0** y el build a **6** (en `project.yml` o en el target).
7. Compilá contra un simulador iOS 26 y probá:
   - Abrí la app (token `celina`), expandí el panel de abajo y bajá hasta el final. Tiene que verse la tarjeta "Después del lote · puerto" con:
     - "El sáb 12 se viene la ola", con los ~4.600 camiones por día y la lista "Cuándo conviene ir".
     - Timbúes.
     - El Paraná en 4,98 m.
   - En modo avión tiene que verse igual, con los datos de `trip.json`.
8. Archivá y subí a TestFlight. En "What to Test" poné:
   > Nueva tarjeta "Después del lote · puerto": cuándo llega la ola de camiones al reabrirse los caminos, cuántos camiones por día y cuándo conviene ir; buques anunciados en tu terminal y altura del Paraná en Rosario.

## Código

### `Trip.Port` (dentro de `struct Trip` en `Model/Trip.swift`)
```swift
    struct Port: Codable, Sendable, Equatable {
        struct Grain: Codable, Sendable, Equatable { var name: String; var tonnes: Double }
        struct Terminal: Codable, Sendable, Equatable {
            var name: String
            /// toneladas en buques anunciados en esa terminal (line-up MAGyP)
            var announcedTonnes: Double?
            var mainGrain: Grain?
            var lineupDate: String
        }
        struct Level: Codable, Sendable, Equatable { var date: String; var m: Double }
        struct River: Codable, Sendable, Equatable {
            var station: String
            var m: Double
            var date: String
            var alert: Double
            var change30d: Double
            /// pico del pronóstico del INA
            var peak: Level?
            var live: Bool
        }
        /// Día en que se reabren los caminos de la zona y sale todo el grano retenido junto.
        struct Wave: Codable, Sendable, Equatable {
            var date: String
            var firstCut: String
            var days: Int
            /// camiones por día estimados yendo al Gran Rosario durante la ola (normal: `normalTrucksPerDay`)
            var trucksPerDay: Int?
            var normalTrucksPerDay: Int?
            /// último día para salir antes del corte
            var lastOpen: String?
            /// hasta cuándo dura la ola
            var until: String?
            /// desde cuándo vuelve a lo normal
            var normalFrom: String?
        }

        var terminal: Terminal?
        var river: River
        var wave: Wave?
    }
```

### `Features/Today/PortCard.swift`
```swift
import SwiftUI

/// Después del lote: a qué terminal va tu grano, cuántos buques esperan ahí, el Paraná y la ola de camiones
/// cuando se reabren los caminos de la zona.
struct PortCard: View {
    var port: Trip.Port
    var lotTonnes: Double = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Después del lote · puerto").overline()

            if let wave = port.wave, let day = SurcoDate.parse(wave.date) {
                WaveBlock(wave: wave, day: day, lotTonnes: lotTonnes)
            }

            if let t = port.terminal {
                row(symbol: "ferry.fill", tint: .grass, title: "Tu grano va a \(t.name)",
                    detail: terminalDetail(t))
            }

            let r = port.river
            row(symbol: "water.waves", tint: .surcoWater,
                title: "Paraná en \(r.station): \(Fmt.dec(r.m, digits: 2)) m",
                detail: riverDetail(r))
        }
        .padding(16)
        .background(Color.onDark.opacity(0.06), in: .rect(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color.onDark.opacity(0.12)))
    }

    private func terminalDetail(_ t: Trip.Port.Terminal) -> String {
        var parts: [String] = []
        if let tn = t.announcedTonnes { parts.append("\(tonnes(tn)) en buques anunciados") }
        if let g = t.mainGrain { parts.append("\(g.name.lowercased()) \(tonnes(g.tonnes))") }
        if let d = SurcoDate.parse(t.lineupDate) { parts.append("line-up al \(SurcoDate.short(d))") }
        return parts.joined(separator: " · ")
    }

    private func riverDetail(_ r: Trip.Port.River) -> String {
        var s = "\(r.change30d >= 0 ? "Subió" : "Bajó") \(Fmt.dec(abs(r.change30d), digits: 2)) m en 30 días."
        if let p = r.peak, let d = SurcoDate.parse(p.date) {
            s += " El INA pronostica \(Fmt.dec(p.m, digits: 2)) m el \(SurcoDate.short(d))\(p.m >= r.alert ? ", sobre el nivel de alerta" : "")."
        }
        return s + " Con el río alto los buques cargan completos y piden más camiones."
    }

    private func tonnes(_ t: Double) -> String {
        t >= 1_000_000 ? "\(Fmt.dec(t / 1_000_000, digits: 2)) Mt" : "\(Fmt.int(t / 1000)) mil t"
    }

    private func row(symbol: String, tint: Color, title: String, detail: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: symbol).font(.system(size: 14, weight: .semibold)).foregroundStyle(tint).frame(width: 20)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.bodyMedium(15, relativeTo: .subheadline)).foregroundStyle(Color.onDark)
                Text(detail).font(.bodyText(13, relativeTo: .footnote)).foregroundStyle(Color.onDark2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// La ola de camiones contada en criollo: cuántos camiones, hasta cuándo y cuándo conviene ir.
private struct WaveBlock: View {
    var wave: Trip.Port.Wave
    var day: Date
    var lotTonnes: Double

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Ola de camiones").overline(.nino)
            Text("El \(SurcoDate.short(day)) se viene la ola")
                .font(.heading(18, relativeTo: .headline)).foregroundStyle(Color.onDark)
            Text(summary)
                .font(.bodyText(14, relativeTo: .subheadline)).foregroundStyle(Color.onDark.opacity(0.85))
                .fixedSize(horizontal: false, vertical: true)

            Text("Cuándo conviene ir").overline().padding(.top, 6)
            VStack(alignment: .leading, spacing: 8) {
                if let d = date(wave.lastOpen) {
                    tip("checkmark.circle.fill", .grass, "Hasta el \(d), mejor ya.", "Caminos transitables y terminales normales: adelantá todo lo que puedas.")
                } else if let d = date(wave.firstCut) {
                    tip("checkmark.circle.fill", .grass, "Antes del \(d), mejor ya.", "Después se corta el camino.")
                }
                tip("moon.fill", .nino, "Del \(SurcoDate.short(day))\(date(wave.until).map { " al \($0)" } ?? ""), solo con cupo.",
                    "Con turno STOP confirmado y llegando de noche (22 a 6 h), cuando la fila es más corta.")
                if let d = date(wave.normalFrom) {
                    tip("checkmark.circle", .onDark2, "Desde el \(d)", "vuelve a lo normal.")
                }
            }
            if let n = wave.normalTrucksPerDay {
                Text("Estimado con el ingreso normal de la BCR (~\(Fmt.int(n)) camiones por día) y el pronóstico de caminos de Surco. 30 t por viaje.")
                    .font(.bodyText(11, relativeTo: .caption2)).foregroundStyle(Color.onDark3)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 4)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.nino.opacity(0.12), in: .rect(cornerRadius: Radius.card - 4))
        .overlay(RoundedRectangle(cornerRadius: Radius.card - 4).strokeBorder(Color.nino.opacity(0.4)))
    }

    private var summary: String {
        var s = "Ese día se reabren los caminos después de \(wave.days) días cortados y sale todo el grano que quedó adentro."
        if let t = wave.trucksPerDay {
            s += " Calculamos unos \(Fmt.int(t)) camiones por día yendo al Gran Rosario, el doble de lo normal"
            s += date(wave.until).map { ", hasta el \($0)." } ?? "."
        }
        if lotTonnes > 0 { s += " Tus \(Fmt.int(lotTonnes)) t son unos \(Fmt.int((lotTonnes / 30).rounded())) viajes." }
        return s
    }

    private func date(_ iso: String?) -> String? { iso.flatMap(SurcoDate.parse).map(SurcoDate.short) }

    private func tip(_ symbol: String, _ tint: Color, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: symbol).font(.system(size: 13, weight: .semibold)).foregroundStyle(tint)
            (Text(title + " ").font(.bodyMedium(13, relativeTo: .footnote)).foregroundStyle(Color.onDark)
             + Text(detail).font(.bodyText(13, relativeTo: .footnote)).foregroundStyle(Color.onDark2))
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}
```

## Qué no tocar
- No cambies `TripMap.swift`, `TodayView.swift` ni el resto de las tarjetas.
- La tarjeta usa helpers que ya existen en la app: `Fmt.dec`, `Fmt.int`, `SurcoDate.parse`, `SurcoDate.short`, `.overline()`, `.heading()`, `.bodyText()`, `.bodyMedium()`, `Radius.card` y los colores `.nino`, `.grass`, `.surcoWater`, `.onDark`, `.onDark2`, `.onDark3`. Si alguno no compila, avisame en lugar de reescribirlo.
