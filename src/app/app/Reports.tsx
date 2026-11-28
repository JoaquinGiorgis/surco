"use client";
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import { Camera, Check, Megaphone, ThumbsUp, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReportStatus, RoadReport } from "@/lib/reports";
import { useSurco } from "./SurcoProvider";

/**
 * Reportes de la comunidad, tipo Waze: cualquiera marca un punto del camino con foto, título, descripción y un semáforo
 * (pasable / complicado / intransitable). El tramo se pinta en el mapa y los demás lo confirman o lo dan por resuelto.
 */
const SEM: Record<ReportStatus, { label: string; color: string; hint: string }> = {
  pasable: { label: "Pasable", color: "#3CCB4E", hint: "Se pasa normal" },
  complicado: { label: "Complicado", color: "#E89B00", hint: "Barro o huellas: con cuidado" },
  intransitable: { label: "Intransitable", color: "#E0433F", hint: "No pasa un camión" },
};
const COLOR = ["match", ["get", "status"], "pasable", SEM.pasable.color, "complicado", SEM.complicado.color, SEM.intransitable.color];

const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};

/** achica la foto en el navegador: JPEG de hasta 960 px (~100 KB) */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 960 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.75);
}

export function Reports({ map }: { map: MapLibreMap }) {
  const { roads } = useSurco();
  const [reports, setReports] = useState<RoadReport[]>([]);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const open = reports.find((r) => r.id === openId) ?? null;

  const load = useCallback(() => fetch("/api/reports").then((r) => r.json()).then((d) => setReports(d.reports ?? [])).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  // capas: tramo reportado (debajo) y pin (arriba)
  useEffect(() => {
    map.addSource("reported-roads", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "reported-roads", type: "line", source: "reported-roads", layout: { "line-cap": "round" }, paint: { "line-color": COLOR as never, "line-width": 7, "line-opacity": 0.9, "line-dasharray": [1.2, 1.2] } }, map.getLayer("lots-fill") ? "lots-fill" : undefined);
    map.addSource("reports", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "reports-halo", type: "circle", source: "reports", paint: { "circle-radius": 18, "circle-color": COLOR as never, "circle-opacity": 0.25 } });
    map.addLayer({ id: "reports", type: "circle", source: "reports", paint: { "circle-radius": 10, "circle-color": COLOR as never, "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 } });
    map.addLayer({ id: "reports-dot", type: "circle", source: "reports", paint: { "circle-radius": 3, "circle-color": "#ffffff" } });
    const click = (e: MapMouseEvent & { features?: { properties: Record<string, unknown> }[] }) => setOpenId(Number(e.features?.[0]?.properties.id));
    const enter = () => (map.getCanvas().style.cursor = "pointer");
    const leave = () => (map.getCanvas().style.cursor = "");
    map.on("click", "reports", click); map.on("mouseenter", "reports", enter); map.on("mouseleave", "reports", leave);
    return () => {
      map.off("click", "reports", click); map.off("mouseenter", "reports", enter); map.off("mouseleave", "reports", leave);
      for (const l of ["reports-dot", "reports", "reports-halo", "reported-roads"]) if (map.getLayer(l)) map.removeLayer(l);
      for (const s of ["reports", "reported-roads"]) if (map.getSource(s)) map.removeSource(s);
    };
  }, [map]);

  useEffect(() => {
    (map.getSource("reports") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: reports.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.lngLat }, properties: { id: r.id, status: r.status } })) });
    const byId = new Map(roads.map((r) => [r.properties.id, r]));
    (map.getSource("reported-roads") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: reports.flatMap((r) => {
      const road = r.roadId != null ? byId.get(r.roadId) : undefined;
      return road ? [{ type: "Feature" as const, geometry: road.geometry, properties: { status: r.status } }] : [];
    }) });
  }, [map, reports, roads]);

  // modo "marcar en el mapa": el próximo clic es el lugar del problema
  useEffect(() => {
    if (!picking) return;
    const canvas = map.getCanvas();
    canvas.dataset.picking = "1"; canvas.style.cursor = "crosshair";
    const click = (e: MapMouseEvent) => { setDraft([e.lngLat.lng, e.lngLat.lat]); setPicking(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPicking(false);
    map.once("click", click);
    window.addEventListener("keydown", esc);
    return () => { delete canvas.dataset.picking; canvas.style.cursor = ""; map.off("click", click); window.removeEventListener("keydown", esc); };
  }, [picking, map]);

  const vote = async (id: number, kind: "confirm" | "gone") => {
    const r = await fetch(`/api/reports/${id}/vote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) }).then((x) => x.json()).catch(() => null);
    if (r?.report) setReports((all) => all.map((x) => (x.id === id ? r.report : x)));
    if (kind === "gone") { setOpenId(null); load(); }
  };

  const counts = { intransitable: 0, complicado: 0, pasable: 0 } as Record<ReportStatus, number>;
  reports.forEach((r) => counts[r.status]++);

  return (
    <>
      <div className="pointer-events-auto absolute left-4 top-4 z-20 flex items-center gap-2">
        <button type="button" onClick={() => { setOpenId(null); setPicking((p) => !p); }}
          className={`glass-dark flex items-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-bold ${picking ? "ring-2 ring-grass-500" : ""}`}>
          <Megaphone size={16} className="text-grass-500" aria-hidden />{picking ? "Cancelar" : "Reportar camino"}
        </button>
        {reports.length > 0 && (
          <span className="glass-dark flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] text-on-dark/80" title="Reportes de la comunidad, últimos 7 días">
            {(Object.keys(SEM) as ReportStatus[]).filter((s) => counts[s]).map((s) => (
              <span key={s} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: SEM[s].color }} />{counts[s]}</span>
            ))}
            <span>de la comunidad</span>
          </span>
        )}
      </div>

      {picking && (
        <p role="status" className="glass-dark pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full px-4 py-2.5 text-[14px] font-semibold">
          Tocá el mapa donde está el problema · <span className="text-on-dark/60">Esc para cancelar</span>
        </p>
      )}

      {open && <ReportCard map={map} report={open} onClose={() => setOpenId(null)} onVote={vote} />}
      {draft && <ReportForm lngLat={draft} onClose={() => setDraft(null)} onSaved={(r) => { setDraft(null); setReports((all) => [r, ...all]); setOpenId(r.id); }} />}
    </>
  );
}

function ReportCard({ map, report, onClose, onVote }: { map: MapLibreMap; report: RoadReport; onClose: () => void; onVote: (id: number, k: "confirm" | "gone") => void }) {
  const [pt, setPt] = useState(() => map.project(report.lngLat));
  const [voted, setVoted] = useState(false);
  useEffect(() => {
    const move = () => setPt(map.project(report.lngLat));
    move(); map.on("move", move);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => { map.off("move", move); window.removeEventListener("keydown", esc); };
  }, [map, report.lngLat, onClose]);
  const s = SEM[report.status];
  // a la derecha del pin si entra antes del panel de retiros (412 px); si no, a la izquierda
  return (
    <div role="dialog" aria-label={report.title} className="glass-dark pointer-events-auto fixed z-30 w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-card"
      style={{ left: pt.x + 16 + 320 <= window.innerWidth - 412 ? pt.x + 16 : Math.max(12, pt.x - 336), top: Math.min(Math.max(12, pt.y - 60), window.innerHeight - 440) }}>
      {report.photo && <img src={report.photo} alt={`Foto del reporte: ${report.title}`} className="h-[170px] w-full object-cover" />}
      <div className="p-4">
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold" style={{ background: `${s.color}26`, color: s.color }}>
          <i className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}
        </span>
        <p className="mt-2 text-[17px] font-bold leading-tight tracking-title">{report.title}</p>
        {report.description && <p className="mt-1 text-[13px] leading-snug text-on-dark/80">{report.description}</p>}
        <p className="mt-2 text-[12px] text-on-dark/60">{report.author} · {ago(report.createdAt)}{report.roadName ? ` · ${report.roadName}` : ""}</p>
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={voted} onClick={() => { setVoted(true); onVote(report.id, "confirm"); }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-[13px] font-bold hover:bg-white/15 disabled:opacity-50">
            <ThumbsUp size={14} aria-hidden />Sigue así{report.confirms ? ` · ${report.confirms}` : ""}
          </button>
          <button type="button" disabled={voted} onClick={() => { setVoted(true); onVote(report.id, "gone"); }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-[13px] font-bold hover:bg-white/15 disabled:opacity-50">
            <Check size={14} aria-hidden />Ya no está
          </button>
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Cerrar" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-ink-900/70 hover:bg-ink-900">
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

function ReportForm({ lngLat, onClose, onSaved }: { lngLat: [number, number]; onClose: () => void; onSaved: (r: RoadReport) => void }) {
  const [status, setStatus] = useState<ReportStatus | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [author, setAuthor] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status) return setError("Elegí cómo está el camino.");
    if (title.trim().length < 3) return setError("Poné un título corto.");
    setBusy(true); setError(null);
    const r = await fetch("/api/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lngLat, status, title, description, photo, author }) })
      .then((x) => x.json()).catch(() => null);
    setBusy(false);
    if (r?.report) onSaved(r.report); else setError(r?.error ?? "No se pudo guardar. Probá de nuevo.");
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink-900/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Reportar un problema en el camino"
        className="glass-dark flex w-[min(460px,96vw)] flex-col gap-4 rounded-panel p-6 text-on-dark">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-grass-500">Reporte de la comunidad</p>
            <h2 className="mt-1 text-[22px] font-bold leading-tight tracking-title">¿Cómo está este camino?</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10"><X size={18} aria-hidden /></button>
        </div>

        <fieldset className="grid grid-cols-3 gap-2">
          <legend className="sr-only">Estado del camino</legend>
          {(Object.keys(SEM) as ReportStatus[]).map((k) => {
            const s = SEM[k], on = status === k;
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setStatus(k)}
                className="flex flex-col items-center gap-1.5 rounded-card border px-2 py-3 text-center transition"
                style={{ borderColor: on ? s.color : "rgba(255,255,255,.12)", background: on ? `${s.color}22` : "rgba(255,255,255,.04)" }}>
                <i className="h-5 w-5 rounded-full" style={{ background: s.color, boxShadow: on ? `0 0 16px ${s.color}` : "none" }} />
                <span className="text-[14px] font-bold">{s.label}</span>
                <span className="text-[11px] leading-tight text-on-dark/60">{s.hint}</span>
              </button>
            );
          })}
        </fieldset>

        <button type="button" onClick={() => file.current?.click()}
          className="relative grid h-[150px] place-items-center overflow-hidden rounded-card border border-dashed border-white/20 bg-white/4 text-[14px] text-on-dark/70 hover:bg-white/8">
          {photo ? <img src={photo} alt="Foto elegida" className="absolute inset-0 h-full w-full object-cover" />
            : <span className="flex flex-col items-center gap-2"><Camera size={22} aria-hidden />Sacá o subí una foto</span>}
        </button>
        <input ref={file} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto del camino"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await shrink(f).catch(() => null)); }} />

        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Título
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Ej.: Se anegó el bajo antes de la tranquera"
            className="rounded-[12px] border border-white/15 bg-white/6 px-3.5 py-2.5 text-[15px] font-normal outline-none focus:border-grass-500" />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Descripción
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} placeholder="Qué viste, desde dónde y hasta dónde, si pasa una 4x4…"
            className="resize-none rounded-[12px] border border-white/15 bg-white/6 px-3.5 py-2.5 text-[15px] font-normal outline-none focus:border-grass-500" />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold"><span>Tu nombre <span className="font-normal text-on-dark/50">(opcional)</span></span>
          <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} placeholder="Ej.: Chofer de Transportes Pampa"
            className="rounded-[12px] border border-white/15 bg-white/6 px-3.5 py-2.5 text-[15px] font-normal outline-none focus:border-grass-500" />
        </label>

        {error && <p role="alert" className="text-[13px] font-semibold text-[#FF7A76]">{error}</p>}
        <button type="submit" disabled={busy} className="rounded-full bg-grass-500 px-5 py-3 text-[15px] font-bold text-ink-900 disabled:opacity-60">
          {busy ? "Publicando…" : "Publicar reporte"}
        </button>
      </form>
    </div>,
    document.body,
  );
}
