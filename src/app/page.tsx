"use client";
import { area, polygon } from "@turf/turf";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { CROPS, DEMO_FIELD, marginUsd, simulateImpact } from "@/lib/agro";
import type { Analysis, CropId, EnsoStatus, Field, Market, Ring, WeatherDay } from "@/lib/types";

const FieldMap = dynamic(() => import("@/components/FieldMap"), { ssr: false });
const Globe3D = dynamic(() => import("@/components/Globe3D"), { ssr: false });

const usd = (n: number) => "US$ " + Math.round(n).toLocaleString("es-AR");
const ha = (ring: Ring) => (ring.length >= 3 ? area(polygon([[...ring, ring[0]]])) / 10000 : 0);

export default function Home() {
  const [field, setField] = useState<Field>({ ...DEMO_FIELD, hectares: ha(DEMO_FIELD.ring) });
  const [enso, setEnso] = useState<EnsoStatus | null>(null);
  const [weather, setWeather] = useState<WeatherDay[]>([]);
  const [market, setMarket] = useState<Market | null>(null);
  const [useNino, setUseNino] = useState(true);
  const [view, setView] = useState<"map" | "3d">("map");
  const [day, setDay] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loadingAI, setLoadingAI] = useState(false);

  const center = useMemo(() => {
    const n = field.ring.length;
    return [field.ring.reduce((a, p) => a + p[0], 0) / n, field.ring.reduce((a, p) => a + p[1], 0) / n];
  }, [field.ring]);

  useEffect(() => {
    fetch("/api/enso").then((r) => r.json()).then(setEnso);
    fetch("/api/market").then((r) => r.json()).then(setMarket);
  }, []);

  useEffect(() => {
    if (!enso) return;
    fetch(`/api/weather?lat=${center[1]}&lng=${center[0]}&oni=${enso.oni}`)
      .then((r) => r.json())
      .then((j) => setWeather(j.days));
  }, [center, enso]);

  const impact = useMemo(
    () => (market && weather.length ? simulateImpact(field, weather, market, { useNino }) : []),
    [field, weather, market, useNino],
  );
  const last = impact[impact.length - 1];
  const today = impact[Math.min(day, impact.length - 1)];
  const margin = market ? marginUsd(field, market, last?.yieldLossPct ?? 0) : null;
  const rainSeries = weather.map((w) => (useNino ? w.precipNinoMm : w.precipMm));

  useEffect(() => {
    if (!playing || !impact.length) return;
    const t = setInterval(() => setDay((d) => (d + 1 >= impact.length ? (setPlaying(false), d) : d + 1)), 900);
    return () => clearInterval(t);
  }, [playing, impact.length]);

  const onRing = useCallback((ring: Ring) => {
    setField((f) => ({ ...f, ring, hectares: ha(ring), cropSource: "mock" }));
    setAnalysis(null);
    fetch("/api/crop", { method: "POST", body: JSON.stringify({ ring }) })
      .then((r) => r.json())
      .then((c) => setField((f) => ({ ...f, crop: c.crop, cropConfidence: c.confidence, cropSource: c.source })));
  }, []);

  async function analyze() {
    setLoadingAI(true);
    try {
      const r = await fetch("/api/analyze", {
        method: "POST",
        body: JSON.stringify({ field, enso, weather, impact, market, escenarioNino: useNino, margen: margin }),
      });
      if (r.ok) setAnalysis(await r.json());
    } finally {
      setLoadingAI(false);
    }
  }

  const caption = analysis?.captions.filter((c) => c.dia <= day).at(-1)?.texto ?? today?.events[0];

  return (
    <main className="grid h-screen grid-cols-1 lg:grid-cols-[1.4fr_1fr]">
      <section className="relative h-[55vh] lg:h-screen">
        {view === "map" ? (
          <FieldMap ring={field.ring} onRing={onRing} />
        ) : (
          <Globe3D ring={field.ring} impact={impact} day={day} rain={rainSeries} cropColor={CROPS[field.crop].color} />
        )}
        <div className="absolute right-3 top-3 flex gap-1 rounded-lg bg-black/60 p-1">
          <button className={`btn ${view === "map" ? "btn-primary" : ""}`} onClick={() => setView("map")}>Mapa</button>
          <button className={`btn ${view === "3d" ? "btn-primary" : ""}`} onClick={() => setView("3d")}>3D · Timelapse</button>
        </div>
        {view === "3d" && today && (
          <div className="absolute inset-x-3 bottom-3 rounded-xl bg-black/70 p-3 backdrop-blur">
            <div className="flex items-center gap-3">
              <button className="btn btn-primary" onClick={() => { if (day >= impact.length - 1) setDay(0); setPlaying(!playing); }}>
                {playing ? "❚❚" : "▶"}
              </button>
              <input type="range" min={0} max={impact.length - 1} value={day} onChange={(e) => setDay(+e.target.value)} className="flex-1 accent-lime-400" />
              <span className="w-24 text-right text-sm tabular-nums">{today.date.slice(5)} · día {day}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-sm">
              <span>🌧 {rainSeries[day]?.toFixed(0)} mm</span>
              <span>💧 {today.waterCm.toFixed(1)} cm</span>
              <span>🌱 salud {(today.health * 100).toFixed(0)}%</span>
              <span className="text-red-300">💸 {usd(today.lossUsd)} en riesgo</span>
            </div>
            {caption && <p className="mt-1 text-sm text-lime-200">{caption}</p>}
          </div>
        )}
      </section>

      <aside className="space-y-3 overflow-y-auto bg-neutral-950 p-4">
        <header className="flex items-baseline justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Surco</h1>
          <span className="text-xs text-neutral-400">El Niño en tu lote, antes de que llegue</span>
        </header>

        <div className="grid grid-cols-2 gap-3">
          <div className="card">
            <p className="label">El Niño · NOAA</p>
            <p className="text-2xl font-semibold text-orange-300">{enso ? `+${enso.oni.toFixed(2)}` : "…"}</p>
            <p className="text-xs text-neutral-400">{enso ? `ONI ${enso.season} · ${enso.strength}` : ""}</p>
          </div>
          <div className="card">
            <p className="label">Lote</p>
            <p className="text-lg font-semibold">{field.hectares.toFixed(0)} ha</p>
            <select className="mt-1 w-full rounded bg-neutral-800 p-1 text-sm" value={field.crop} onChange={(e) => setField({ ...field, crop: e.target.value as CropId, cropSource: "manual" })}>
              {Object.entries(CROPS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-neutral-400">fuente: {field.cropSource}{field.cropConfidence ? ` · ${(field.cropConfidence * 100).toFixed(0)}%` : ""}</p>
            {market && (
              <p className="mt-1 text-xs text-neutral-300">
                <span className="font-semibold tabular-nums">US$ {market.prices[field.crop]}/t</span> · {market.pricesSource}
              </p>
            )}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useNino} onChange={(e) => setUseNino(e.target.checked)} className="accent-orange-400" />
          Escenario El Niño (lluvia amplificada según ONI)
        </label>

        <div className="card h-48">
          <p className="label">Lluvia 16 días (mm)</p>
          <ResponsiveContainer width="100%" height="90%">
            <BarChart data={weather.map((w) => ({ d: w.date.slice(5), base: w.precipMm, nino: w.precipNinoMm }))}>
              <CartesianGrid stroke="#262626" vertical={false} />
              <XAxis dataKey="d" tick={{ fontSize: 10, fill: "#a3a3a3" }} />
              <YAxis tick={{ fontSize: 10, fill: "#a3a3a3" }} width={28} />
              <Tooltip contentStyle={{ background: "#171717", border: "none" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="base" name="Pronóstico" fill="#60a5fa" />
              <Bar dataKey="nino" name="Con El Niño" fill="#fb923c" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card h-48">
          <p className="label">USD en riesgo vs evitables con plan de acción</p>
          <ResponsiveContainer width="100%" height="90%">
            <ComposedChart data={impact.map((d) => ({ d: d.date.slice(5), riesgo: d.lossUsd, evitable: d.avoidableUsd }))}>
              <CartesianGrid stroke="#262626" vertical={false} />
              <XAxis dataKey="d" tick={{ fontSize: 10, fill: "#a3a3a3" }} />
              <YAxis tick={{ fontSize: 10, fill: "#a3a3a3" }} width={44} />
              <Tooltip contentStyle={{ background: "#171717", border: "none" }} formatter={(v) => usd(Number(v))} />
              <Line dataKey="riesgo" name="En riesgo" stroke="#f87171" dot={false} strokeWidth={2} />
              <Line dataKey="evitable" name="Evitable" stroke="#a3e635" dot={false} strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {margin && last && (
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="card"><p className="label">Pérdida est.</p><p className="font-semibold text-red-300">{last.yieldLossPct}%</p></div>
            <div className="card"><p className="label">En riesgo</p><p className="font-semibold text-red-300">{usd(last.lossUsd)}</p></div>
            <div className="card"><p className="label">Margen</p><p className="font-semibold">{usd(margin.margin)}</p></div>
          </div>
        )}

        <div className="card space-y-2">
          <div className="flex items-center justify-between">
            <p className="label">Agrónomo IA · Claude Opus 5.5</p>
            <button className="btn btn-primary" disabled={loadingAI || !impact.length} onClick={analyze}>
              {loadingAI ? "Analizando…" : "Analizar mi lote"}
            </button>
          </div>
          {analysis && (
            <div className="space-y-2 text-sm">
              <p><span className={`risk risk-${analysis.nivelRiesgo}`}>{analysis.nivelRiesgo}</span> {analysis.resumen}</p>
              {analysis.alertas.map((a, i) => (
                <p key={i} className="rounded bg-red-950/50 p-2">⚠️ <b>Día {a.dia} · {a.titulo}</b> — {a.detalle}</p>
              ))}
              <p className="label pt-1">Plan de acción</p>
              {analysis.planAccion.map((p, i) => (
                <div key={i} className="rounded bg-neutral-800/70 p-2">
                  <p><b>{p.accion}</b> <span className="text-xs text-neutral-400">· {p.cuando.replaceAll("_", " ")}</span></p>
                  <p className="text-neutral-300">{p.porque}</p>
                  {p.usdEvitables > 0 && <p className="text-lime-300">evita ~{usd(p.usdEvitables)}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="text-[10px] text-neutral-500">
          Datos: NOAA CPC (ONI) · Open-Meteo · {market?.usdSource} · costos BCR/GEA 2026/27 · imagen Esri/Google. Modelo de impacto simplificado, uso orientativo.
        </p>
      </aside>
    </main>
  );
}
