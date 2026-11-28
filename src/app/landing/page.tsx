"use client";
import { ArrowRight, Check, CloudRain, Hourglass, ListOrdered, MessageCircle, Phone, Route, Truck as TruckIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Weather from "./Weather";
import "./landing.css";

/**
 * Landing Surco: el scroll es el pronóstico. Un mismo camino de tierra pasa de seco → tormenta → anegado → seco,
 * y el camión avanza según el estado real del camino cada día (réplica El Niño abril 2024).
 */

type Status = "ok" | "riesgo" | "cortado" | "anegado";
type Day = { date: string; status: Status; rainMm: number };
const COLOR: Record<Status, string> = { ok: "#3CCB4E", riesgo: "#E89B00", cortado: "#E0433F", anegado: "#4F8FC0" };
const LABEL: Record<Status, string> = { ok: "transitable", riesgo: "en riesgo", cortado: "cortado", anegado: "bajo agua" };
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const fmtDay = (iso: string) => { const d = new Date(iso + "T12:00:00-03:00"); return { dow: DIAS[d.getDay()], dd: String(d.getDate()).padStart(2, "0") }; };
const blocked = (s: Status) => s === "cortado" || s === "anegado";

// fondos (sin camión: el camión es un sprite que se mueve) y el progreso de scroll en el que cada uno está al 100 %
const BGS = ["bg-1-seco-vacio", "bg-2-nublado-vacio", "bg-3-tormenta-vacio", "bg-4-anegado-vacio", "bg-5-amanecer-vacio"];
const BG_STOPS = [0, 0.2, 0.38, 0.58, 0.86];
const IMG = { w: 2400, h: 1340 };
// eje del camino en coordenadas normalizadas de la imagen: horizonte → primer plano
const ROAD = { far: [0.835, 0.27], near: [0.305, 1.02] } as const;

const FALLBACK: Day[] = ([
  ["2026-11-28", "ok", 0], ["2026-11-29", "ok", 0], ["2026-11-30", "ok", 2], ["2026-12-01", "ok", 0], ["2026-12-02", "ok", 9],
  ["2026-12-03", "cortado", 6], ["2026-12-04", "cortado", 47], ["2026-12-05", "anegado", 50], ["2026-12-06", "cortado", 0],
  ["2026-12-07", "cortado", 0], ["2026-12-08", "cortado", 0], ["2026-12-09", "cortado", 0], ["2026-12-10", "cortado", 0],
  ["2026-12-11", "cortado", 8], ["2026-12-12", "riesgo", 1], ["2026-12-13", "ok", 0],
] as const).map(([date, status, rainMm]) => ({ date, status, rainMm }));

export default function Landing() {
  const [p, setP] = useState(0);
  const [vw, setVw] = useState({ w: 1440, h: 900 });
  const [days, setDays] = useState<Day[]>(FALLBACK);
  const [oni, setOni] = useState<{ oni: number; season: string; history: { season: string; oni: number }[] } | null>(null);
  const [sum, setSum] = useState<{ cutRoadsKm: number; tonnesAtStake: number; movedPickups: number } | null>(null);

  useEffect(() => {
    const on = () => { setP(Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))); setVw({ w: innerWidth, h: innerHeight }); };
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
  const day = Math.floor(dayF);
  const today = days[day];
  const rain = Math.min(1, (today?.rainMm ?? 0) / 35 + (blocked(today?.status ?? "ok") ? 0.25 : 0) * (p < 0.7 ? 1 : 0));
  const storm = Math.max(0, 1 - Math.abs(p - 0.4) / 0.14);

  // el camión avanza según el estado del camino: ok 1 · riesgo 0.4 · cortado/anegado 0
  const truckT = useMemo(() => {
    const speed = (s: Status) => (s === "ok" ? 1 : s === "riesgo" ? 0.4 : 0);
    const total = days.reduce((a, d) => a + speed(d.status), 0) || 1;
    let acc = 0;
    for (let i = 0; i < days.length; i++) {
      const frac = Math.max(0, Math.min(1, dayF - i));
      acc += speed(days[i].status) * frac;
    }
    // avanza hasta ~0.62 con el camino seco, queda varado mientras está cortado y con el sol final sale de cuadro
    return 0.3 + (acc / total) * 0.42 + Math.max(0, (p - 0.9) / 0.1) * 0.6;
  }, [days, dayF, p]);

  // object-fit: cover → posición del camino en pantalla
  const scale = Math.max(vw.w / IMG.w, vw.h / IMG.h);
  const dw = IMG.w * scale, dh = IMG.h * scale, ox = (vw.w - dw) / 2, oy = (vw.h - dh) / 2;
  const nx = ROAD.far[0] + (ROAD.near[0] - ROAD.far[0]) * truckT, ny = ROAD.far[1] + (ROAD.near[1] - ROAD.far[1]) * truckT;
  const truckW = Math.max(0.02, 0.27 * (ny - 0.235)) * dw; // perspectiva: más lejos, más chico
  const moving = today && !blocked(today.status) && truckT < 1.1;
  const light = p < 0.15 ? "brightness(1.02) saturate(1.05)" : p < 0.62 ? `brightness(${1 - storm * 0.3}) saturate(${1 - storm * 0.25})` : "brightness(1) saturate(1)";

  const cut = days.findIndex((d) => blocked(d.status));
  const reopen = days.findIndex((d, k) => k > cut && !blocked(d.status));
  const lbl = (i: number) => (i >= 0 ? `${fmtDay(days[i].date).dow.toLowerCase()} ${fmtDay(days[i].date).dd}` : "—");

  return (
    <div className="landing">
      <div className="backdrop" aria-hidden="true">
        {BGS.map((b, i) => {
          const next = BG_STOPS[i + 1] ?? 2, prev = BG_STOPS[i - 1] ?? -1;
          const op = p <= BG_STOPS[i] ? (p - prev) / (BG_STOPS[i] - prev) : (next - p) / (next - BG_STOPS[i]);
          return <img key={b} src={`/landing/${b}.webp`} alt="" style={{ opacity: Math.max(0, Math.min(1, i === 0 && p < 0.01 ? 1 : op)) }} />;
        })}
        <img src="/landing/sprite-camion.webp" alt="" className={`truck ${moving ? "moving" : ""}`}
          style={{ left: ox + nx * dw, top: oy + ny * dh, width: truckW, filter: light, opacity: truckT > 1.12 ? 0 : 1 }} />
        <Weather rain={rain} storm={storm} />
        <div className="veil" />
      </div>

      <header className="top">
        <div className="top-row">
          <Link href="/landing" className="logo"><img src="/brand/isotipo.svg" alt="" width={30} height={30} />surco</Link>
          <nav className="links"><a href="#problema">Problemas</a><a href="#como">Cómo funciona</a><a href="#demo">Demo</a></nav>
          <Link href="/3d" className="btn btn-primary btn-sm">Entrar a la demo <ArrowRight size={15} /></Link>
        </div>
        <div className="daystrip">
          <p className="day-now">
            <span className="chip" style={{ background: COLOR[today?.status ?? "ok"] }} />
            <b>{today ? `${fmtDay(today.date).dow} ${fmtDay(today.date).dd}` : ""}</b>
            <span>{today ? `${today.rainMm.toFixed(0)} mm · camino ${LABEL[today.status]}` : ""}</span>
          </p>
          <ol className="daybar" aria-label="Estado del camino día por día si se repite la tormenta de abril 2024">
            {days.map((d, i) => (
              <li key={d.date} className={i === day ? "on" : ""} title={`${fmtDay(d.date).dow} ${fmtDay(d.date).dd}: ${d.rainMm.toFixed(0)} mm, ${LABEL[d.status]}`}>
                <span className="dd">{fmtDay(d.date).dd}</span><span className="bar" style={{ background: COLOR[d.status] }} />
              </li>
            ))}
          </ol>
        </div>
      </header>

      <main>
        {/* 1 · portada */}
        <section className="hero">
          <div className="hero-copy">
            <p className="pill rise"><span className="pulse" />Caminos rurales · zona núcleo</p>
            <h1 className="rise">El Niño corta caminos. <span className="green">Surco te dice cuáles y cuándo.</span></h1>
            <p className="lead rise">Te avisa con hasta 16 días qué caminos de tierra se van a cortar por la lluvia, y arma los retiros para que los camiones salgan antes.</p>
            <div className="ctas rise">
              <Link href="/3d" className="btn btn-primary">Ver la demo <ArrowRight size={16} /></Link>
              <a href="#como" className="btn btn-glass">Cómo funciona</a>
            </div>
          </div>
          <aside className="hero-card glass rise" aria-label="Ejemplo de aviso">
            <p className="eyebrow">Aviso · Camino a La Esperanza</p>
            <p className="big">Se corta el {lbl(cut)}</p>
            <p className="muted">Vuelve a estar transitable el {lbl(reopen)}.</p>
            <div className="ok-row"><Check size={18} strokeWidth={2.6} />Retirá el lun 30, de 6 a 14 h</div>
          </aside>
          <p className="scroll-hint">Bajá y mirá qué le pasa al camión cuando llueve ↓</p>
        </section>

        {/* 2 · problemas (plantilla Puna: hoy → con Surco → resultado) */}
        <section id="problema" className="problems">
          <div className="center reveal">
            <p className="eyebrow">Para transportistas y acopios</p>
            <h2>Cuatro problemas de la cosecha con lluvia que Surco resuelve</h2>
            <p className="lead">El 80 % del grano viaja en camión, y con 30 mm en un día un camino de tierra se corta.</p>
          </div>
          <ol className="cards">
            <Card n={1} title="Saber antes que se corte" today="Hoy te enterás cuando el chofer llama desde el barro."
              before={{ icon: Phone, label: "Te enterás tarde" }} after={{ icon: CloudRain, label: "Aviso anticipado" }}
              fix="16 días" fixTxt="de aviso para cada camino de tierra." />
            <Card n={2} title="No mandar camiones al barro" today="Un camión parado cuesta unos $216.000 por día de estadía."
              before={{ icon: TruckIcon, label: "Camión parado" }} after={{ icon: Route, label: "Por asfalto" }}
              fix="$4,3 M" fixTxt="de estadía evitada en una semana de lluvia." />
            <Card n={3} title="Sacar primero lo que se aísla" today="Se retira por orden de pedido y lo más lejos del asfalto queda adentro."
              before={{ icon: Hourglass, label: "Orden de pedido" }} after={{ icon: ListOrdered, label: "Orden por riesgo" }}
              fix={`${sum?.movedPickups ?? 17} retiros`} fixTxt="adelantados antes de que se corte el camino." />
            <Card n={4} title="Avisar a todos a tiempo" today="Son decenas de llamadas a choferes, productores y puerto."
              before={{ icon: Phone, label: "Uno por uno" }} after={{ icon: MessageCircle, label: "Un mensaje" }}
              fix="1 plan" fixTxt="con los mensajes listos para choferes y productores." />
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
            { n: 3, t: "Te dice cuándo ir", d: "Arma la agenda de retiros con día y hora, y escribe el plan de la semana para choferes y productores.", fact: "El plan lo escribe Claude", img: "app-plan-ia", obj: "obj-camion-calendario" },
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

        {/* 5 · demo */}
        <section id="demo" className="demo">
          <div className="center reveal">
            <p className="eyebrow">Demo con datos reales</p>
            <h2>Probalo con la tormenta de abril 2024</h2>
            <p className="lead">Repetimos la lluvia real de esa semana sobre los caminos de hoy. Mirá qué se corta, cuándo, y qué hacer.</p>
          </div>
          <Link href="/3d" className="demo-frame reveal" aria-label="Abrir la simulación 3D">
            <img src="/landing/app-sim3d.webp" alt="Simulación 3D del camino bajo agua" loading="lazy" />
            <span className="play">Abrir la simulación 3D <ArrowRight size={17} /></span>
          </Link>
          <ul className="chips center-chips reveal">
            <li><b>{(sum?.cutRoadsKm ?? 1184).toLocaleString("es-AR")} km</b> de caminos cortados el peor día</li>
            <li><b>{(sum?.tonnesAtStake ?? 7610).toLocaleString("es-AR")} t</b> de grano esperando para salir</li>
          </ul>
        </section>

        {/* 6 · para quién */}
        <section className="who">
          <div className="center reveal">
            <p className="eyebrow">Para quién</p>
            <h2>Uno pronostica, tres se organizan</h2>
          </div>
          <div className="who-grid">
            {[
              { t: "Transportistas", d: "No mandás camiones a caminos que mañana no van a existir.", o: "obj-camion" },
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
            <Link href="/3d" className="btn btn-primary">Ver la demo <ArrowRight size={16} /></Link>
            <a href="https://wa.me/?text=Hola%2C%20quiero%20probar%20Surco%20con%20mis%20caminos" className="btn btn-glass">Hablemos por WhatsApp</a>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span><img src="/brand/isotipo.svg" alt="" width={14} height={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />surco · Hecho en Rosario · Aleph Hackathon 2026</span>
        <span>Datos: OpenStreetMap · Open-Meteo (ERA5) · NOAA · BCR · Esri · Google</span>
      </footer>
      <Reveal />
    </div>
  );
}

type Side = { icon: LucideIcon; label: string };
function Card({ n, title, today, before, after, fix, fixTxt }: { n: number; title: string; today: string; before: Side; after: Side; fix: string; fixTxt: string }) {
  const B = before.icon, A = after.icon;
  return (
    <li className="card glass reveal" style={{ transitionDelay: `${n * 80}ms` }}>
      <div><p className="num">0{n}</p><h3>{title}</h3></div>
      <p className="muted">{today}</p>
      <div className="ba" role="img" aria-label={`Hoy: ${before.label}. Con Surco: ${after.label}.`}>
        <span className="tile bad"><B size={20} />✕ {before.label}</span>
        <ArrowRight size={14} className="arrow" />
        <span className="tile good"><A size={20} />✓ {after.label}</span>
      </div>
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
