# Landing Surco · contenido y dirección (borrador para aprobar)

## Idea central: el scroll es el pronóstico
Puna es **cielo**: mira desde arriba, todo es claro y aéreo, con satélites y nubes.
Surco es **suelo**: el scroll avanza por los días del pronóstico sobre **un mismo camino de tierra**.
- Arriba está seco y dorado.
- Bajando, entra la tormenta, el camino se corta y el camión queda frenado.
- Al final vuelve el sol y el grano ya salió.

Una sola historia continua, contada con el fondo, como en Puna, pero con tierra, agua y trigo en vez de cielo.

**Lo que se mantiene de Puna (la vibe):**
- Helvetica Neue con títulos tight.
- Un fondo continuo que cambia por fundido.
- Objetos 3D "tipo arcilla" con fondo transparente.
- Vidrio.
- Parallax suave.
- `prefers-reduced-motion` respetado.

**Lo que cambia:**
- **Paleta tierra y agua:** verde pasto `#3CCB4E`, trigo `#D9B44A`, tormenta `#2B3338` y tinta `#0A0D0A`. Nada de celeste.
- Las tarjetas son **Dark HUD**, el mismo vidrio que la app.
- **Cifras grandes en mono**: datos, no ilustración.
- **Una barra de días fija arriba** (Sáb 28 → Dom 13). Marca en qué "día" del scroll estás y cambia de color con el estado del camino. Es el elemento firma.

---

## 0 · Header
- Logo "surco" (círculo verde + wordmark).
- Links: Problema · Cómo funciona · Demo · Para quién.
- CTA: **Ver la demo →** (lleva a `/3d`).
- Debajo, la **barra de días** fija con 16 pastillas.

## 1 · Hero (día Sáb 28: seco)
**Fondo:** vista aérea a la hora dorada de la pampa. Trigo listo, un camino de tierra recto que cruza en diagonal y un camión granelero entrando al lote. Arriba, en el horizonte, se insinúa una línea de tormenta.

- **Eyebrow (pill de vidrio con punto naranja pulsando):** El Niño activo · ONI +2.46 (NOAA)
- **H1:** El Niño corta caminos. **Surco te dice cuáles y cuándo.**
- **Bajada:** Pronóstico de transitabilidad de caminos rurales a 16 días para transportistas y acopios de la zona núcleo. Sacá la cosecha antes de que el agua cierre el acceso.
- **CTAs:** `Ver la demo en 3D` (verde, texto negro) · `Cómo funciona` (vidrio)
- **Cinta de datos en vivo** (de la API, con fuente chica):
  - `718 caminos monitoreados` · `1.101 km de tierra` · `16 días de pronóstico` · `actualizado hoy 09:00`
- **Objeto flotante a la derecha:** tarjeta HUD real del producto, por ejemplo "Camino a La Esperanza · **CORTA JUE 03** · 78 mm", que entra con un leve tilt 3D.

## 2 · El problema (días Dom 29 → Mar 01: se nubla)
**Fondo:** el mismo camino; el cielo se cierra y aparece la primera humedad.
**Formato:** no son 4 tarjetas. Es **una línea de camino vertical** que baja por la pantalla con 4 hitos. En cada hito una cifra gigante en mono y una oración. Mientras scrolleás, un **pluviómetro** a un costado se llena de 0 a 30 mm.

- **Eyebrow:** El problema
- **H2:** Cada viaje de grano empieza en un camino de tierra.
- **Hitos:**
  1. **80 %** del grano argentino viaja en camión. *(BCR)*
  2. **30 mm** en un día alcanzan para que un camino rural pampeano quede intransitable.
  3. **$216.000** por día cuesta cada camión parado, sin contar el turno de puerto perdido. *(estadía FeTrA)*
  4. **1.114** camiones entraron al Gran Rosario el lunes después de la tormenta del 13 y 14 de abril de 2024, cuando en un día normal de cosecha entran más de 10.000. *(BCR / Bichos de Campo)*
- **Cierre de sección (frase sola, grande):** Hoy te enterás de que el camino se cortó **cuando ya se cortó.**

## 3 · Este verano es distinto (días Mié 02 → Jue 03: llega la tormenta)
**Fondo:** frente de tormenta sobre el campo, lluvia.
**Formato:** split. A la izquierda el texto; a la derecha un **gráfico real del ONI** (NOAA, últimos 12 trimestres) que sube hasta +2.46, en vidrio oscuro.

- **Eyebrow:** El Niño 2026/27
- **H2:** El Niño más fuerte en una década, justo en la cosecha.
- **3 datos:**
  - Lluvias proyectadas **+90 %** en diciembre en la región núcleo *(GEA/BCR)*
  - Cosecha de trigo al **10 %**, contra 40 % hace un año *(GEA, 26/11)*
  - Rindes **+20 %**: hay más grano que nunca para sacar, y menos piso.
- **Objeto 3D:** un pluviómetro de arcilla rebalsando.

## 4 · Cómo funciona (días Jue 03 → Sáb 05: camino cortado)
**Fondo:** el camino anegado, con el agua cubriendo el tramo y el camión detenido antes del agua.
**Formato:** distinto del sticky de Puna. Son **3 pasos en zigzag**: a un lado la captura de la pantalla real (Figma o app) y al otro el texto, con un objeto de arcilla que flota entre los dos.

1. **Cargá tus clientes.** Marcás el lote en el mapa satelital o le mandás un link por WhatsApp al productor para que lo marque él. Surco detecta el cultivo y estima las toneladas.
   - *Objeto:* pin de mapa sobre una parcela.
   - *Captura:* modal "Nuevo cliente".
2. **Surco pronostica cada camino.** Cruza los caminos de tierra reales de OpenStreetMap con el pronóstico de Open-Meteo, la humedad del suelo y El Niño. Te dice qué tramo se corta, qué día y cuándo vuelve a estar transitable.
   - *Objeto:* nube con un tramo de camino partido.
   - *Captura:* Panel del día con los caminos de colores.
3. **Te arma la agenda y el plan.** Prioriza lo que se va a quedar aislado, asigna camiones y ventanas por día y hora, y evita los tramos cortados. Claude escribe el plan de la semana y los mensajes para choferes y productores.
   - *Objeto:* camión con un calendario tildado.
   - *Captura:* Agenda + Plan IA.

## 5 · Mirá la tormenta antes de que llegue (demo)
**Fondo:** se mantiene la tormenta, más oscuro.
**Formato:** bloque ancho con el **embed vivo de `/3d`** (o un video loop de respaldo) y el toggle **Réplica El Niño · abril 2024 / Pronóstico real**.

- **Eyebrow:** Demo con datos reales
- **H2:** Abril 2024, repetido sobre tus caminos.
- **Texto:** Tomamos la lluvia real de la tormenta de abril de 2024 y la proyectamos sobre los caminos de hoy: 1.184 km de tierra cortados el día crítico, 7.610 t esperando y 4.730 t que no salen sin un plan.
- **Badges de fuentes:** OpenStreetMap · Open-Meteo / ERA5 · NOAA · BCR · Claude Opus 5.5

## 6 · Para quién (días Dom 06 → Mar 08: para la lluvia, el camino se seca)
**Fondo:** cielo que se abre; charcos que reflejan el sol.
**Formato:** 3 tarjetas HUD horizontales, cada una con su objeto de arcilla.

- **Transportistas:** "Dejá de mandar camiones a caminos que mañana no existen."
  - *Objeto:* camión.
- **Acopios y cooperativas:** "Sabé cuánto grano te va a llegar y cuándo, antes de la lluvia."
  - *Objeto:* silo.
- **Productores:** "Te avisamos al celular el día y la hora del retiro, y si conviene embolsar."
  - *Objeto:* celular con notificación.
  - Es la app iOS.

## 7 · Cierre (días Mié 09 → Dom 13: sol, camino seco)
**Fondo:** amanecer limpio sobre el mismo camino, ya seco; el camión se va cargado.

- **H2:** Sacá la cosecha **antes que el agua.**
- **CTAs:** `Ver la demo en 3D` · `Hablemos por WhatsApp`
- **Footer:**
  - Fuentes de datos con links.
  - "Hecho en Rosario · Aleph Hackathon 2026".
  - Equipo.

---

## Assets para Nano Banana 2 (cuando aprobemos)
**Fondos** (16:9 y 2K, la misma composición en los cuatro para que el fundido se lea como el paso del tiempo):
- `bg-1-seco`: hora dorada, trigo, camino de tierra en diagonal, camión entrando.
- `bg-2-nublado`: misma escena, cielo cerrándose.
- `bg-3-tormenta`: lluvia fuerte, el camino oscuro de agua.
- `bg-4-anegado`: el tramo bajo agua y el camión detenido antes.
- `bg-5-amanecer`: camino seco, el camión yéndose cargado.

**Cómo los genero:** el primero desde cero; los otros con `/edit` usando el primero como referencia, para que la escena sea idéntica.

**Objetos de arcilla** (1:1 sobre fondo magenta sólido, que después recorto a transparencia, igual que en Puna):
- pluviómetro rebalsando
- pin sobre parcela
- nube con camino partido
- camión con calendario
- camión granelero
- silo
- celular con notificación

**Total:** unas 12 imágenes. Todos con el mismo estilo: arcilla mate, luz suave, paleta verde pasto, trigo y gris tormenta, sin texto ni logos.
