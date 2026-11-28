"use client";
import { useEffect, useRef } from "react";

/**
 * Lluvia y tormenta realistas en canvas 2D:
 * - 3 capas de profundidad (lejos: finas y rápidas, cerca: largas, gruesas y desenfocadas) con viento
 * - salpicaduras sobre el suelo y cortina de bruma que respira
 * - rayos ramificados procedurales con glow + destello doble que ilumina toda la escena
 * `rain` y `storm` van de 0 a 1 y los maneja el scroll. Respeta prefers-reduced-motion.
 */
type Drop = { x: number; y: number; z: number; len: number; spd: number };
type Splash = { x: number; y: number; t: number; r: number };
type Bolt = { pts: [number, number][][]; t: number };

export default function Weather({ rain, storm }: { rain: number; storm: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const flashEl = useRef<HTMLDivElement>(null);
  const live = useRef({ rain, storm });
  useEffect(() => {
    live.current = { rain, storm };
  }, [rain, storm]);

  useEffect(() => {
    const c = cv.current!;
    const ctx = c.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, dpr = 1;
    const resize = () => { dpr = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize(); addEventListener("resize", resize);

    const MAX = 1300;
    const drops: Drop[] = Array.from({ length: MAX }, () => spawn(true));
    function spawn(anyY = false): Drop {
      const z = Math.random(); // 0 lejos · 1 cerca
      return { x: Math.random() * (W + 400) - 200, y: anyY ? Math.random() * H : -40 - Math.random() * 200, z, len: 10 + z * z * 46, spd: 900 + z * 1300 };
    }
    const splashes: Splash[] = [];
    let bolts: Bolt[] = [];
    let flash = 0, nextBolt = 2 + Math.random() * 3;
    let last = performance.now(), raf = 0, mistT = 0;

    function makeBolt(): [number, number][][] {
      const x0 = W * (0.35 + Math.random() * 0.55), yEnd = H * (0.18 + Math.random() * 0.12);
      const main: [number, number][] = [[x0, -10]];
      const branches: [number, number][][] = [];
      let x = x0, y = -10;
      while (y < yEnd) {
        y += 8 + Math.random() * 18; x += (Math.random() - 0.5) * 26;
        main.push([x, y]);
        if (Math.random() < 0.12) {
          const br: [number, number][] = [[x, y]]; let bx = x, by = y; const dir = Math.random() < 0.5 ? -1 : 1;
          for (let k = 0; k < 6 + Math.random() * 8; k++) { by += 6 + Math.random() * 12; bx += dir * (4 + Math.random() * 14); br.push([bx, by]); }
          branches.push(br);
        }
      }
      return [main, ...branches];
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const { rain: R, storm: S } = live.current;
      ctx.clearRect(0, 0, W, H);
      const wind = -0.22 - S * 0.12; // inclinación (rad) — el viento empuja hacia la izquierda

      // cortina de bruma que respira
      if (R > 0.02) {
        mistT += dt;
        const g = ctx.createLinearGradient(0, H * 0.15, 0, H);
        const a = 0.05 + R * 0.12 + Math.sin(mistT * 0.7) * 0.02;
        g.addColorStop(0, `rgba(190,200,210,${a * 1.4})`); g.addColorStop(0.5, `rgba(170,182,195,${a})`); g.addColorStop(1, "rgba(150,160,170,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }

      // gotas
      const n = Math.floor(MAX * R);
      const sx = Math.sin(wind), cy = Math.cos(wind);
      for (let i = 0; i < n; i++) {
        const d = drops[i];
        if (!reduce) { d.y += d.spd * dt * cy; d.x += d.spd * dt * sx; }
        if (d.y > H + 20 || d.x < -220) {
          if (d.z > 0.55 && d.y > H * 0.55 && Math.random() < 0.5) splashes.push({ x: d.x, y: H * (0.6 + Math.random() * 0.4), t: 0, r: 2 + d.z * 5 });
          Object.assign(d, spawn());
        }
        const len = d.len * (0.7 + R * 0.6);
        const x2 = d.x - sx * len, y2 = d.y - cy * len;
        const alpha = (0.08 + d.z * 0.32) * Math.min(1, R * 1.6);
        const grad = ctx.createLinearGradient(x2, y2, d.x, d.y);
        grad.addColorStop(0, "rgba(210,222,235,0)"); grad.addColorStop(1, `rgba(225,235,245,${alpha})`);
        ctx.strokeStyle = grad; ctx.lineWidth = 0.6 + d.z * 1.6; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(d.x, d.y); ctx.stroke();
      }
      // salpicaduras
      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i]; s.t += dt * 3.2;
        if (s.t >= 1) { splashes.splice(i, 1); continue; }
        ctx.strokeStyle = `rgba(220,230,240,${0.35 * (1 - s.t) * R})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r * (0.4 + s.t * 1.6), s.r * 0.35 * (0.4 + s.t), 0, Math.PI, 2 * Math.PI); ctx.stroke();
      }

      // rayos
      if (!reduce && S > 0.35) {
        nextBolt -= dt;
        if (nextBolt <= 0) {
          bolts.push({ pts: makeBolt(), t: 0 });
          flash = 1;
          nextBolt = 2.5 + Math.random() * (7 - S * 4);
        }
      }
      bolts = bolts.filter((b) => (b.t += dt) < 0.45);
      for (const b of bolts) {
        const on = b.t < 0.07 || (b.t > 0.12 && b.t < 0.2) ? 1 : Math.max(0, 1 - (b.t - 0.2) / 0.25) * 0.5;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        b.pts.forEach((path, k) => {
          for (const [lw, a, blur] of [[7, 0.18 * on, 28], [2.2, 0.9 * on, 10]] as const) {
            ctx.strokeStyle = `rgba(215,225,255,${k ? a * 0.6 : a})`; ctx.lineWidth = k ? lw * 0.5 : lw; ctx.shadowColor = "rgba(180,200,255,0.9)"; ctx.shadowBlur = blur;
            ctx.beginPath(); path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
          }
        });
        ctx.restore();
      }
      // destello doble que ilumina la foto
      if (flash > 0) flash = Math.max(0, flash - dt * 2.2);
      const f = flash > 0.85 ? 1 : flash > 0.7 ? 0.25 : flash > 0.55 ? 0.8 : flash * 0.9;
      if (flashEl.current) flashEl.current.style.opacity = String(f * 0.55 * S);

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", resize); };
  }, []);

  return (
    <>
      <canvas ref={cv} className="weather-canvas" aria-hidden="true" />
      <div ref={flashEl} className="weather-flash" aria-hidden="true" />
    </>
  );
}
