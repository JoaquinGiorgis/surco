"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "./landing.css";

/**
 * Landing Surco: el scroll es el pronóstico. Un mismo camino de tierra pasa de seco → tormenta → anegado → seco.
 * Fondos y objetos: Nano Banana 2 (public/landing). Datos en vivo: /api/enso, /api/sim/demo, /api/schedule.
 */

type Status = "ok" | "riesgo" | "cortado" | "anegado";
const COLOR: Record<Status, string> = { ok: "#3CCB4E", riesgo: "#E89B00", cortado: "#E0433F", anegado: "#4F8FC0" };
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const fmtDay = (iso: string) => { const d = new Date(iso + "T12:00:00-03:00"); return { dow: DIAS[d.getDay()], dd: String(d.getDate()).padStart(2, "0") }; };
const BGS = ["bg-1-seco", "bg-2-nublado", "bg-3-tormenta", "bg-4-anegado", "bg-5-amanecer"];
// tramos de scroll (0..1) en los que cada fondo está al 100 %
const BG_STOPS = [0, 0.16, 0.34, 0.56, 0.84];

const FALLBACK_DAYS: { date: string; status: Status; rainMm: number }[] = [
  ["2026-11-28", "ok", 0], ["2026-11-29", "ok", 0], ["2026-11-30", "ok", 2], ["2026-12-01", "ok", 0], ["2026-12-02", "ok", 9],
  ["2026-12-03", "cortado", 6], ["2026-12-04", "cortado", 47], ["2026-12-05", "anegado", 50], ["2026-12-06", "cortado", 0],
  ["2026-12-07", "cortado", 0], ["2026-12-08", "cortado", 0], ["2026-12-09", "cortado", 0], ["2026-12-10", "cortado", 0],
  ["2026-12-11", "cortado", 8], ["2026-12-12", "riesgo", 1], ["2026-12-13", "ok", 0],
].map(([date, status, rainMm]) => ({ date: date as string, status: status as Status, rainMm: rainMm as number }));

export default function Landing() {
  const [p, setP] = useState(0); // progreso de scroll 0..1
  const [days, setDays] = useState(FALLBACK_DAYS);
  const [enso, setEnso] = useState<{ oni: number; season: string; history: { season: string; oni: number }[] } | null>(null);
  const [sum, setSum] = useState<{ cutRoadsKm: number; tonnesAtStake: number; tonnesAtRisk: number; at: string } | null>(null);

  useEffect(() => {
    const on = () => setP(Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
    on();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, []);
  useEffect(() => {
    fetch("/api/sim/demo?scenario=nino").then((r) => r.json()).then((d) => d.days?.length && setDays(d.days)).catch(() => {});
    fetch("/api/enso").then((r) => r.json()).then(setEnso).catch(() => {});
    fetch("/api/schedule").then((r) => r.json()).then((d) => d.summary && setSum(d.summary)).catch(() => {});
  }, []);

  const day = Math.min(days.length - 1, Math.floor(p * days.length));
  const storm = Math.max(0, 1 - Math.abs(p - 0.42) / 0.2); // intensidad de lluvia alrededor de la tormenta

  return (
    <div className="landing">
      {/* fondo continuo: mismo camino, cinco momentos */}
      <div className="backdrop" aria-hidden="true">
        {BGS.map((b, i) => {
          const next = BG_STOPS[i + 1] ?? 2, prev = BG_STOPS[i - 1] ?? -1;
          const op = p <= BG_STOPS[i] ? Math.max(0, Math.min(1, (p - prev) / (BG_STOPS[i] - prev))) : Math.max(0, Math.min(1, (next - p) / (next - BG_STOPS[i])));
          return <img key={b} src={`/landing/${b}.webp`} alt="" style={{ opacity: i === 0 ? Math.max(op, p < 0.02 ? 1 : 0) : op, transform: `scale(${1.06 - p * 0.05})` }} />;
        })}
        <div className="rain" style={{ opacity: storm * 0.9 }} />
        <div className="veil" />
      </div>

      {/* header + barra de días (elemento firma) */}
      <header className="top">
        <div className="top-row">
          <Link href="/landing" className="logo"><span className="dot" />surco</Link>
          <nav className="links">
            <a href="#problema">Problema</a><a href="#como">Cómo funciona</a><a href="#demo">Demo</a><a href="#quien">Para quién</a>
          </nav>
          <Link href="/3d" className="btn btn-primary btn-sm">Ver la demo →</Link>
        </div>
        <ol className="daybar" aria-label="Pronóstico de transitabilidad, réplica El Niño abril 2024">
          {days.map((d, i) => {
            const f = fmtDay(d.date);
            return (
              <li key={d.date} className={i === day ? "on" : ""} title={`${f.dow} ${f.dd} · ${d.rainMm.toFixed(0)} mm · ${d.status}`}>
                <span className="dow">{f.dow}</span><span className="dd">{f.dd}</span><span className="bar" style={{ background: COLOR[d.status] }} />
              </li>
            );
          })}
        </ol>
      </header>

      <main>
        {/* 1 · HERO */}
        <section className="hero">
          <div className="hero-copy">
            <p className="pill"><span className="pulse" />El Niño activo · ONI +{(enso?.oni ?? 2.46).toFixed(2)} (NOAA)</p>
            <h1>El Niño corta caminos.<br /><span className="green">Surco te dice cuáles y cuándo.</span></h1>
            <p className="lead">Pronóstico de transitabilidad de caminos rurales a 16 días para transportistas y acopios de la zona núcleo. Sacá la cosecha antes de que el agua cierre el acceso.</p>
            <div className="ctas">
              <Link href="/3d" className="btn btn-primary">Ver la demo en 3D →</Link>
              <a href="#como" className="btn btn-glass">Cómo funciona</a>
            </div>
            <ul className="ticker">
              <li><b>718</b> caminos monitoreados</li>
              <li><b>1.101 km</b> de tierra</li>
              <li><b>16</b> días de pronóstico</li>
              <li className="src">OpenStreetMap · Open-Meteo · NOAA</li>
            </ul>
          </div>
          <div className="hero-card glass" style={{ transform: `perspective(900px) rotateY(-10deg) rotateX(4deg) translateY(${-p * 120}px)` }}>
            <p className="eyebrow">Camino a La Esperanza · RP 11-S</p>
            <p className="status cut">✕ Corta {cutLabel(days)}</p>
            <div className="mini-days">
              {days.slice(0, 10).map((d) => (
                <span key={d.date} style={{ height: 6 + d.rainMm * 0.9, background: d.rainMm >= 30 ? "#6FB7FF" : "rgba(255,255,255,.35)" }} />
              ))}
            </div>
            <p className="small">{Math.round(days.reduce((a, d) => a + d.rainMm, 0))} mm en 16 días · reabre {reopenLabel(days)} · 15 km de tierra</p>
            <p className="rec">✦ Retirá el lun 30, 06–14 h, con 8 camiones</p>
          </div>
        </section>

        {/* 2 · PROBLEMA */}
        <Problem />

        {/* 3 · ESTE VERANO ES DISTINTO */}
        <section className="split">
          <div className="split-copy reveal">
            <p className="eyebrow">El Niño 2026/27</p>
            <h2>El Niño más fuerte en una década, justo en la cosecha.</h2>
            <ul className="facts">
              <li><b>+90 %</b> de lluvia proyectada en diciembre en la región núcleo <i>GEA / BCR</i></li>
              <li><b>10 %</b> de trigo cosechado, contra 40 % hace un año <i>GEA · 26/11</i></li>
              <li><b>+20 %</b> de rinde: hay más grano que nunca para sacar, y menos piso <i>GEA</i></li>
            </ul>
          </div>
          <div className="oni glass reveal">
            <div className="oni-head"><span>Índice Oceánico El Niño (ONI)</span><b>+{(enso?.oni ?? 2.46).toFixed(2)}</b></div>
            <div className="oni-bars">
              {(enso?.history ?? []).map((h) => (
                <div key={h.season} className="oni-col">
                  <span style={{ height: `${Math.max(2, Math.abs(h.oni) * 44)}px`, background: h.oni >= 1.5 ? "#FF6B1A" : h.oni >= 0.5 ? "#E89B00" : "rgba(255,255,255,.3)" }} />
                  <small>{h.season.slice(0, 3)}</small>
                </div>
              ))}
            </div>
            <p className="small">NOAA CPC · trimestres móviles · {enso?.season ?? "ASO 2026"}</p>
            <img src="/landing/obj-pluviometro.webp" alt="" className="float-obj" style={{ left: -70, bottom: -60, width: 130 }} />
          </div>
        </section>

        {/* 4 · CÓMO FUNCIONA */}
        <section id="como" className="how">
          <div className="center reveal">
            <p className="eyebrow">Cómo funciona</p>
            <h2>De la lluvia al camión, en tres pasos.</h2>
          </div>
          {[
            { n: "01", t: "Cargá tus clientes.", d: "Marcás el lote sobre el mapa satelital o le mandás un link por WhatsApp al productor para que lo marque él. Surco detecta el cultivo y estima las toneladas.", img: "app-nuevo-cliente", obj: "obj-pin-parcela" },
            { n: "02", t: "Surco pronostica cada camino.", d: "Cruza los caminos de tierra reales de OpenStreetMap con el pronóstico de Open-Meteo, la humedad del suelo y El Niño. Te dice qué tramo se corta, qué día y cuándo vuelve a estar transitable.", img: "app-panel", obj: "obj-nube-camino" },
            { n: "03", t: "Te arma la agenda y el plan.", d: "Prioriza lo que se va a quedar aislado, asigna camiones y ventanas día y hora, y esquiva los tramos cortados. Claude escribe el plan de la semana y los mensajes para choferes y productores.", img: "app-plan-ia", obj: "obj-camion-calendario" },
          ].map((s, i) => (
            <div key={s.n} className={`step ${i % 2 ? "rev" : ""}`}>
              <div className="step-copy reveal">
                <span className="num">{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
              <div className="step-shot reveal">
                <img src={`/landing/${s.img}.webp`} alt={s.t} className="shot" loading="lazy" />
                <img src={`/landing/${s.obj}.webp`} alt="" className="float-obj" loading="lazy" style={i % 2 ? { left: -70, bottom: -50, width: 190 } : { right: -70, bottom: -50, width: 190 }} />
              </div>
            </div>
          ))}
        </section>

        {/* 5 · DEMO */}
        <section id="demo" className="demo">
          <div className="center reveal">
            <p className="eyebrow">Demo con datos reales</p>
            <h2>Abril 2024, repetido sobre tus caminos.</h2>
            <p className="lead">Tomamos la lluvia real de la tormenta de El Niño de abril de 2024 y la proyectamos sobre los caminos de hoy: <b>{(sum?.cutRoadsKm ?? 1184).toLocaleString("es-AR")} km</b> de tierra cortados el día crítico, <b>{(sum?.tonnesAtStake ?? 7610).toLocaleString("es-AR")} t</b> esperando y <b>{(sum?.tonnesAtRisk ?? 4730).toLocaleString("es-AR")} t</b> que no salen sin un plan.</p>
          </div>
          <Link href="/3d" className="demo-frame reveal" aria-label="Abrir la simulación 3D">
            <img src="/landing/app-sim3d.webp" alt="Simulación 3D del camino anegado" loading="lazy" />
            <span className="play">▶ Abrir la simulación 3D</span>
          </Link>
          <ul className="sources reveal">
            {["OpenStreetMap", "Open-Meteo / ERA5", "NOAA CPC", "Bolsa de Comercio de Rosario", "Claude Opus 5.5", "Google 3D Tiles"].map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>

        {/* 6 · PARA QUIÉN */}
        <section id="quien" className="who">
          <div className="center reveal">
            <p className="eyebrow">Para quién</p>
            <h2>Uno pronostica, tres se organizan.</h2>
          </div>
          <div className="who-grid">
            {[
              { t: "Transportistas", d: "Dejá de mandar camiones a caminos que mañana no existen.", o: "obj-camion" },
              { t: "Acopios y cooperativas", d: "Sabé cuánto grano te va a llegar y cuándo, antes de la lluvia.", o: "obj-silo" },
              { t: "Productores", d: "Te avisamos al celular el día y la hora del retiro, y si conviene embolsar.", o: "obj-celular" },
            ].map((c) => (
              <article key={c.t} className="who-card glass reveal">
                <img src={`/landing/${c.o}.webp`} alt="" loading="lazy" />
                <h3>{c.t}</h3>
                <p>{c.d}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 7 · CIERRE */}
        <section className="close">
          <h2 className="reveal">Sacá la cosecha <span className="green">antes que el agua.</span></h2>
          <div className="ctas reveal">
            <Link href="/3d" className="btn btn-primary">Ver la demo en 3D →</Link>
            <a href="https://wa.me/?text=Hola%2C%20quiero%20probar%20Surco%20con%20mis%20caminos" className="btn btn-glass">Hablemos por WhatsApp</a>
          </div>
        </section>
      </main>

      <footer className="foot">
        <span><span className="dot" /> surco · Hecho en Rosario · Aleph Hackathon 2026</span>
        <span>Datos: OpenStreetMap contributors · Open-Meteo (ERA5, CC BY 4.0) · NOAA CPC · BCR/GEA · Esri · Google</span>
      </footer>
      <Reveal />
    </div>
  );
}

const blocked = (s: Status) => s === "cortado" || s === "anegado";
function cutLabel(days: { date: string; status: Status }[]) {
  const i = days.findIndex((d) => blocked(d.status));
  if (i < 0) return "—";
  const f = fmtDay(days[i].date);
  return `${f.dow.toLowerCase()} ${f.dd}`;
}
function reopenLabel(days: { date: string; status: Status }[]) {
  const i = days.findIndex((d) => blocked(d.status));
  const j = days.findIndex((d, k) => k > i && !blocked(d.status));
  if (i < 0 || j < 0) return "—";
  const f = fmtDay(days[j].date);
  return `${f.dow.toLowerCase()} ${f.dd}`;
}

function Problem() {
  const ref = useRef<HTMLElement>(null);
  const [fill, setFill] = useState(0);
  useEffect(() => {
    const on = () => {
      const el = ref.current; if (!el) return;
      const r = el.getBoundingClientRect();
      setFill(Math.max(0, Math.min(1, (innerHeight * 0.6 - r.top) / (r.height - innerHeight * 0.3))));
    };
    on(); addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  const hitos = [
    { k: "80 %", t: "del grano argentino viaja en camión.", s: "BCR" },
    { k: "30 mm", t: "en un día alcanzan para que un camino rural pampeano quede intransitable.", s: "BCR / Bichos de Campo" },
    { k: "$216.000", t: "por día cuesta cada camión parado, sin contar el turno de puerto perdido.", s: "Estadía FeTrA" },
    { k: "1.114", t: "camiones entraron al Gran Rosario el lunes después de la tormenta de abril 2024. Un día normal de cosecha entran más de 10.000.", s: "BCR / Bichos de Campo" },
  ];
  return (
    <section id="problema" ref={ref} className="problem">
      <div className="center reveal">
        <p className="eyebrow">El problema</p>
        <h2>Cada viaje de grano empieza en un camino de tierra.</h2>
      </div>
      <div className="road">
        <div className="gauge" aria-hidden="true">
          <div className="gauge-tube"><div className="gauge-water" style={{ height: `${fill * 100}%` }} /></div>
          <b>{Math.round(fill * 30)} mm</b>
          <small>{fill >= 1 ? "camino cortado" : fill > 0.4 ? "en riesgo" : "transitable"}</small>
        </div>
        <ol className="milestones">
          {hitos.map((h, i) => (
            <li key={h.k} className="reveal" style={{ transitionDelay: `${i * 60}ms` }}>
              <span className="k">{h.k}</span>
              <p>{h.t} <i>{h.s}</i></p>
            </li>
          ))}
        </ol>
      </div>
      <p className="punch reveal">Hoy te enterás de que el camino se cortó <span className="cut">cuando ya se cortó.</span></p>
    </section>
  );
}

function Reveal() {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.15 });
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}
