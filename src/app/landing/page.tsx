"use client";
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import "./landing.css";

/**
 * Landing Surco: el scroll es el pronóstico. Un mismo camino de tierra pasa de seco → tormenta → anegado → seco,
 * y el camión avanza o se queda varado según el estado real del camino cada día (réplica El Niño abril 2024).
 * El fondo es un video IA (public/landing/road.mp4, scripts/fal_road_video.py) que se recorre con el scroll.
 */

type Status = "ok" | "riesgo" | "cortado" | "anegado";
type Day = { date: string; status: Status; rainMm: number };
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const fmtDay = (iso: string) => { const d = new Date(iso + "T12:00:00-03:00"); return { dow: DIAS[d.getDay()], dd: String(d.getDate()).padStart(2, "0") }; };
const blocked = (s: Status) => s === "cortado" || s === "anegado";

// video del camino (Kling O3, 4 clips encadenados): seco → nublado → tormenta → anegado → amanecer.
// Cada keyframe cae en estas fracciones del video; el scroll se remapea por tramos para que la inundación coincida con los días cortados.
const KEY_T = { nublado: 0.25, tormenta: 0.5, anegado: 0.75, bajando: 0.8 } as const;
// respaldo sin movimiento (prefers-reduced-motion): las fotos fijas con el camión
const STILLS = ["bg-1-seco", "bg-2-nublado", "bg-3-tormenta", "bg-4-anegado", "bg-5-amanecer"];
const STILL_T = [0, KEY_T.nublado, KEY_T.tormenta, KEY_T.anegado, 1];

/** tramos lineales [x, y] → y(x) */
function piecewise(pts: [number, number][], x: number) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (x <= x1) return x1 === x0 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return pts[pts.length - 1][1];
}

const FALLBACK: Day[] = ([
  ["2026-11-28", "ok", 0], ["2026-11-29", "ok", 0], ["2026-11-30", "ok", 2], ["2026-12-01", "ok", 0], ["2026-12-02", "ok", 9],
  ["2026-12-03", "cortado", 6], ["2026-12-04", "cortado", 47], ["2026-12-05", "anegado", 50], ["2026-12-06", "cortado", 0],
  ["2026-12-07", "cortado", 0], ["2026-12-08", "cortado", 0], ["2026-12-09", "cortado", 0], ["2026-12-10", "cortado", 0],
  ["2026-12-11", "cortado", 8], ["2026-12-12", "riesgo", 1], ["2026-12-13", "ok", 0],
] as const).map(([date, status, rainMm]) => ({ date, status, rainMm }));

export default function Landing() {
  const [p, setP] = useState(0);
  const [reduce, setReduce] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [videoOn, setVideoOn] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const curveRef = useRef<{ curve: [number, number][]; n: number }>({ curve: [[0, 0], [1, 1]], n: 1 });
  const [days, setDays] = useState<Day[]>(FALLBACK);
  const [oni, setOni] = useState<{ oni: number; season: string; history: { season: string; oni: number }[] } | null>(null);
  const [sum, setSum] = useState<{ cutRoadsKm: number; tonnesAtStake: number; movedPickups: number } | null>(null);

  useEffect(() => {
    const on = () => setP(Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
    on();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, []);
  useEffect(() => {
    fetch("/api/sim/demo?scenario=nino").then((r) => r.json()).then((d) => d.days?.length && setDays(d.days)).catch(() => {});
    fetch("/api/enso").then((r) => r.json()).then(setOni).catch(() => {});
    fetch("/api/schedule").then((r) => r.json()).then((d) => d.summary && setSum(d.summary)).catch(() => {});
  }, []);

  // día "actual" del scroll (continuo) y clima derivado
  const dayF = p * (days.length - 0.001);
  const cut = days.findIndex((d) => blocked(d.status));
  const reopen = days.findIndex((d, k) => k > cut && !blocked(d.status));
  // día (continuo) → fracción del video. Nubes antes del corte, tormenta el primer día fuerte,
  // inundación en el pico de lluvia, el agua baja apenas mientras sigue cortado y el amanecer llega cuando reabre.
  const curve = useMemo<[number, number][]>(() => {
    const n = days.length, c = cut >= 0 ? cut : Math.round(n * 0.35);
    let peak = c;
    for (let i = c; i < n && blocked(days[i].status); i++) if (days[i].rainMm > days[peak].rainMm) peak = i;
    const r = reopen > c ? reopen : Math.min(n - 1, peak + 4);
    const xs = [0, Math.max(0.5, c - 1), c + 0.6, Math.max(c + 1.2, peak + 1), Math.max(peak + 1.5, r), n];
    for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + 0.2); // estrictamente creciente
    return [[xs[0], 0], [xs[1], KEY_T.nublado], [xs[2], KEY_T.tormenta], [xs[3], KEY_T.anegado], [xs[4], KEY_T.bajando], [xs[5], 1]];
  }, [days, cut, reopen]);
  const vt = piecewise(curve, dayF);
  useEffect(() => { curveRef.current = { curve, n: days.length }; }, [curve, days.length]);

  // qué video cargar: HD en escritorio, 960 en celular; con reduced-motion, fotos fijas
  useEffect(() => {
    const rm = matchMedia("(prefers-reduced-motion: reduce)"), mobile = matchMedia("(max-width: 900px)");
    const pick = () => { setReduce(rm.matches); setSrc(rm.matches ? null : mobile.matches ? "/landing/road-960.mp4" : "/landing/road.mp4"); };
    pick();
    rm.addEventListener("change", pick); mobile.addEventListener("change", pick);
    return () => { rm.removeEventListener("change", pick); mobile.removeEventListener("change", pick); };
  }, []);

  // scrub: el scroll fija la fracción objetivo; un rAF acerca currentTime con lerp y solo busca cuando cambia más de ~medio frame.
  // Si el rAF está frenado (pestaña en segundo plano), el evento de scroll busca directo.
  useEffect(() => {
    const v = video.current;
    if (!v || !src) return;
    let cur = -1, raf = 0, lastFrame = 0;
    const wanted = () => {
      const { curve: c, n } = curveRef.current;
      const prog = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
      return piecewise(c, prog * (n - 0.001));
    };
    const seek = (f: number) => {
      if (!v.duration || v.seeking) return;
      const t = f * (v.duration - 0.05);
      if (Math.abs(v.currentTime - t) > 1 / 48) v.currentTime = t;
    };
    const tick = (now: number) => {
      lastFrame = now;
      const t = wanted();
      cur = cur < 0 ? t : Math.abs(t - cur) < 0.0004 ? t : cur + (t - cur) * 0.14;
      seek(cur);
      raf = requestAnimationFrame(tick);
    };
    const onScroll = () => { if (performance.now() - lastFrame > 150) { cur = wanted(); seek(cur); } };
    // React no escribe el atributo `muted` en el HTML y Safari/iOS no pintan ni dejan reproducir un video "con sonido":
    // lo forzamos a mano antes de cargar. Además Safari no pinta frames de un <video> que nunca se reprodujo: play+pause una vez.
    v.muted = true; v.defaultMuted = true; v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
    const shown = () => setVideoOn(true);
    const prime = () => {
      v.play().then(() => { v.pause(); seek(cur < 0 ? wanted() : cur); shown(); }).catch(() => { seek(cur < 0 ? wanted() : cur); });
    };
    v.addEventListener("loadeddata", prime, { once: true });
    v.addEventListener("seeked", shown, { once: true });
    if (v.readyState >= 2) prime(); else v.load();
    v.addEventListener("seeked", onScroll);
    addEventListener("scroll", onScroll, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", onScroll); v.removeEventListener("seeked", onScroll); v.removeEventListener("seeked", shown); v.removeEventListener("loadeddata", prime); };
  }, [src]);

  const lbl = (i: number) => (i >= 0 ? `${fmtDay(days[i].date).dow.toLowerCase()} ${fmtDay(days[i].date).dd}` : "—");

  return (
    <div className="landing">
      <div className="backdrop" aria-hidden="true">
        {/* fotos fijas siempre debajo: se ven con reduced-motion, mientras carga el video o si el navegador no lo pinta */}
        {STILLS.map((b, i) => {
          const prev = STILL_T[i - 1] ?? -1, next = STILL_T[i + 1] ?? 2;
          const op = vt <= STILL_T[i] ? (vt - prev) / (STILL_T[i] - prev) : (next - vt) / (next - STILL_T[i]);
          return <img key={b} src={`/landing/${b}.webp`} alt="" style={{ opacity: Math.max(0, Math.min(1, op)) }} />;
        })}
        {!reduce && (
          <video ref={video} className="road" src={src ?? undefined} poster="/landing/road-poster.webp" muted playsInline preload="auto" disableRemotePlayback tabIndex={-1}
            style={{ opacity: videoOn ? 1 : 0, transition: "opacity 400ms" }} />
        )}
        <div className="veil" />
      </div>

      <header className="top">
        <div className="top-row">
          <Link href="/" className="logo"><img src="/brand/isotipo.svg" alt="" width={30} height={30} />surco</Link>
          <nav className="links"><a href="#problema">Qué resuelve</a><a href="#como">Cómo funciona</a></nav>
          <Link href="/app" className="btn btn-primary btn-sm">Entrar a la app <ArrowRight size={15} /></Link>
        </div>
      </header>

      <main>
        {/* 1 · portada */}
        <section className="hero">
          <div className="hero-copy">
            <h1 className="rise"><span>El Niño corta caminos.</span> <span className="green">Surco te dice cuáles</span> <span className="green">y cuándo.</span></h1>
            <p className="lead rise">Sabé con 16 días qué caminos de tierra se cortan, sacá el grano antes y evitá la cola en el puerto.</p>
            <div className="ctas rise">
              <Link href="/app" className="btn btn-primary">Probar la demo <ArrowRight size={16} /></Link>
              <a href="#como" className="btn btn-glass">Cómo funciona</a>
            </div>
          </div>
          <Forecast days={days} cut={cut} reopen={reopen} lbl={lbl} />
          <p className="scroll-hint">Bajá y mirá qué le pasa al camión cuando llueve ↓</p>
        </section>

        {/* 2 · problemas (plantilla Puna: hoy → con Surco → resultado) */}
        <section id="problema" className="problems">
          <div className="center reveal">
            <p className="eyebrow">Para transportistas y acopios</p>
            <h2>Lo que la lluvia le hace a la cosecha, y cómo lo resuelve Surco</h2>
            <p className="lead">El 80 % del grano viaja en camión. Con 30 mm en un día un camino de tierra se corta, y cuando reabre se arma la cola en el puerto.</p>
          </div>
          <ol className="cards">
            <Card n={1} title="El camino se corta" today="Hoy te enterás cuando el chofer llama desde el barro, y cada día de camión parado cuesta unos $216.000."
              fix="16 días" fixTxt="de aviso para cada camino de tierra." />
            <Card n={2} title="El grano queda adentro" today="Se retira por orden de pedido, y los lotes más lejos del asfalto quedan aislados."
              fix={`${sum?.movedPickups ?? 17} retiros`} fixTxt="adelantados antes de que se corte el camino." />
            <Card n={3} title="Todos salen juntos al puerto" today="Cuando reabren los caminos sale todo el grano retenido a la vez: colas en la ruta y cupos recortados."
              fix="~4.600" fixTxt="camiones por día en la ola, el doble de lo normal. Surco te dice qué día ir." />
          </ol>
        </section>

        {/* 3 · El Niño, simple */}
        <section className="nino">
          <div className="nino-copy reveal">
            <p className="eyebrow">Por qué ahora</p>
            <h2>Este verano va a llover más</h2>
            <p className="lead">El Niño está en su nivel más alto en diez años, y la cosecha de trigo viene atrasada.</p>
            <ul className="chips">
              <li><b>+90 %</b> de lluvia esperada en diciembre</li>
              <li><b>10 %</b> de trigo cosechado (el año pasado, 40 %)</li>
            </ul>
            <p className="source">Fuentes: NOAA y Bolsa de Comercio de Rosario.</p>
          </div>
          <figure className="oni glass reveal" aria-label={`El Niño hoy: ${oni?.oni ?? 2.46}`}>
            <figcaption><span>Qué tan fuerte es El Niño</span><b>Muy fuerte</b></figcaption>
            <div className="oni-bars">
              {(oni?.history ?? []).map((h) => (
                <div key={h.season} className="oni-col">
                  <span style={{ height: `${Math.max(3, h.oni * 46)}px`, background: h.oni >= 1.5 ? "#FF6B1A" : h.oni >= 0.5 ? "#E89B00" : "rgba(255,255,255,.28)" }} />
                </div>
              ))}
            </div>
            <div className="oni-axis"><span>Hace un año: normal</span><span>Hoy: +{(oni?.oni ?? 2.46).toFixed(1)}</span></div>
          </figure>
        </section>

        {/* 4 · cómo funciona */}
        <section id="como" className="how">
          <div className="center reveal">
            <p className="eyebrow">Cómo funciona</p>
            <h2>De la lluvia al camión, en tres pasos</h2>
          </div>
          {[
            { n: 1, t: "Marcás tus clientes", d: "Dibujás el lote en el mapa satelital, o se lo pedís al productor por WhatsApp.", fact: "El cultivo y las toneladas se calculan solos", img: "app-nuevo-cliente", obj: "obj-pin-parcela" },
            { n: 2, t: "Surco mira cada camino", d: "Cruza los caminos de tierra con el pronóstico de lluvia y la humedad del suelo, y te dice qué día se corta cada uno.", fact: "718 caminos, 16 días hacia adelante", img: "app-panel", obj: "obj-nube-camino" },
            { n: 3, t: "Te dice cuándo ir", d: "Arma la agenda de retiros con día y hora, te marca qué días evitar el puerto y escribe el plan para choferes y productores.", fact: "Un mensaje en vez de decenas de llamadas", img: "app-plan-ia", obj: "obj-camion-calendario" },
          ].map((s, i) => (
            <div key={s.n} className={`step ${i % 2 ? "rev" : ""}`}>
              <div className="step-copy reveal">
                <span className="num">0{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
                <p className="fact"><Check size={16} strokeWidth={2.6} />{s.fact}</p>
              </div>
              <div className="step-shot reveal">
                <img src={`/landing/${s.img}.webp`} alt={`Pantalla: ${s.t}`} className="shot" loading="lazy" />
                <img src={`/landing/${s.obj}.webp`} alt="" className="float-obj" loading="lazy" style={i % 2 ? { left: -60, bottom: -50, width: 170 } : { right: -60, bottom: -50, width: 170 }} />
              </div>
            </div>
          ))}
        </section>

        {/* 6 · para quién */}
        <section className="who">
          <div className="center reveal">
            <p className="eyebrow">Para quién es</p>
            <h2>Para el que mueve el grano, y los que esperan</h2>
          </div>
          <div className="who-grid">
            {[
              { t: "Transportistas", d: "No mandás camiones a caminos que mañana no van a existir, ni a la cola del puerto el día de la ola.", o: "obj-camion" },
              { t: "Acopios y cooperativas", d: "Sabés cuánto grano te llega y cuándo, antes de la lluvia.", o: "obj-silo" },
              { t: "Productores", d: "Te avisa al celular el día y la hora del retiro, y si conviene embolsar.", o: "obj-celular" },
            ].map((c) => (
              <article key={c.t} className="who-card glass reveal">
                <img src={`/landing/${c.o}.webp`} alt="" loading="lazy" />
                <h3>{c.t}</h3>
                <p>{c.d}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 7 · cierre */}
        <section className="close">
          <h2 className="reveal">Sacá la cosecha <span className="green">antes que el agua</span></h2>
          <div className="ctas reveal">
            <Link href="/app" className="btn btn-primary">Probar la demo <ArrowRight size={16} /></Link>
            <Link href="/3d" className="btn btn-glass">Ver el camino en 3D</Link>
            <a href="https://wa.me/?text=Hola%2C%20quiero%20probar%20Surco%20con%20mis%20caminos" className="btn btn-glass">Hablemos por WhatsApp</a>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span><img src="/brand/isotipo.svg" alt="" width={14} height={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />surco · Hecho en Rosario · Aleph Hackathon 2026</span>
        <span>Datos: OpenStreetMap · Open-Meteo (ERA5) · NOAA · BCR · INA · MAGyP · Esri · Google</span>
      </footer>
      <Reveal />
    </div>
  );
}

/**
 * Gráfico del hero: los 16 días de un camino de tierra. Lluvia arriba, estado del camino abajo,
 * y los tres momentos que Surco te marca: cuándo retirar, cuándo se corta y cuándo llega la ola al puerto.
 */
const ROAD: Record<Status, string> = { ok: "#3ccb4e", riesgo: "#e8b84a", cortado: "#ff5f57", anegado: "#4aa3ff" };
function Forecast({ days, cut, reopen, lbl }: { days: Day[]; cut: number; reopen: number; lbl: (i: number) => string }) {
  const n = days.length;
  const pick = cut > 0 ? Math.max(0, cut - 3) : -1;
  const max = Math.max(30, ...days.map((d) => d.rainMm));
  const marks = [
    { i: pick, cls: "m-pick", top: "Retirá", sub: lbl(pick) },
    { i: cut, cls: "m-cut", top: "Se corta", sub: lbl(cut) },
    { i: reopen, cls: "m-wave", top: "Ola en el puerto", sub: lbl(reopen) },
  ].filter((m) => m.i >= 0);
  const x = (i: number) => `${((i + 0.5) / n) * 100}%`;
  return (
    <figure className="forecast glass rise"
      aria-label={`Camino a La Esperanza, próximos 16 días: retirá el ${lbl(pick)}, se corta el ${lbl(cut)} y reabre el ${lbl(reopen)}, cuando llega la ola de camiones al puerto.`}>
      <figcaption>
        <span className="eyebrow">Camino a La Esperanza</span>
        <span className="fc-live"><i />Próximos 16 días</span>
      </figcaption>
      <div className="fc-plot" aria-hidden="true">
        {cut >= 0 && <div className="fc-band" style={{ left: `${(cut / n) * 100}%`, width: `${(((reopen > cut ? reopen : n) - cut) / n) * 100}%` }} />}
        {marks.map((m) => (
          <div key={m.cls} className={`fc-mark ${m.cls}`} style={{ left: x(m.i) }}>
            <span className="fc-tag"><b>{m.top}</b>{m.sub}</span>
            <span className="fc-line" />
          </div>
        ))}
        <div className="fc-bars">
          {days.map((d, i) => (
            <div key={d.date} className="fc-col">
              {d.rainMm >= 5 && <span className="fc-mm">{Math.round(d.rainMm)}</span>}
              <span className="fc-bar" style={{ height: `${Math.max(2, (d.rainMm / max) * 100)}%`, opacity: d.rainMm >= 20 ? 1 : 0.5, animationDelay: `${400 + i * 35}ms` }} />
            </div>
          ))}
        </div>
        <div className="fc-road">
          {days.map((d, i) => <span key={d.date} style={{ background: ROAD[d.status], animationDelay: `${700 + i * 35}ms` }} />)}
        </div>
        <div className="fc-days">
          {days.map((d, i) => <span key={d.date} className={i === pick || i === cut || i === reopen ? "on" : ""}>{fmtDay(d.date).dd}</span>)}
        </div>
      </div>
      <div className="fc-legend" aria-hidden="true">
        <span><i style={{ background: ROAD.anegado }} />Lluvia (mm)</span>
        <span><i style={{ background: ROAD.ok }} />Transitable</span>
        <span><i style={{ background: ROAD.cortado }} />Cortado</span>
      </div>
    </figure>
  );
}

function Card({ n, title, today, fix, fixTxt }: { n: number; title: string; today: string; fix: string; fixTxt: string }) {
  return (
    <li className="card glass reveal" style={{ transitionDelay: `${n * 80}ms` }}>
      <div><p className="num">0{n}</p><h3>{title}</h3></div>
      <p className="muted">{today}</p>
      <div className="fix">
        <p className="fix-n"><Check size={18} strokeWidth={2.6} />{fix}</p>
        <p className="muted">{fixTxt}</p>
      </div>
    </li>
  );
}

function Reveal() {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.12 });
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}
