"""Snapshot de puerto y río: line-up de buques (MAGyP) + altura del Paraná en Rosario (INA, estación 34).
Uso: python3 -I scripts/port_snapshot.py  →  src/lib/port-snapshot.json
Solo stdlib: el .xlsx es un zip con XML adentro."""
import datetime as dt, io, json, re, urllib.request, zipfile

LINEUP = ("https://www.magyp.gob.ar/sitio/areas/ss_mercados_agropecuarios/logistica/_archivos/"
          "000022_Posici%C3%B3n%20de%20Buques%20en%20Puertos%20y%20Anunciados%20(Line%20up)/buques_cargados_y_anunciados.xlsx")
INA = "https://alerta.ina.gob.ar/a5"

# muelle del line-up → nuestro puerto de destino (places.id)
def port_of(puerto: str, muelle: str):
    m = muelle.upper()
    if puerto.startswith("SAN LORENZO"):
        if "TIMBUES" in m or re.match(r"COFCO INTL\. (NORTH|SOUTH) BERTH", m): return "puerto-timbues"
        if any(k in m for k in ("TERMINAL 6", "PGSM", "PAMPA", "DEMPA", "QUEBRACHO", "MINERA", "ARAUCO", "NOURYON", "TRANSITO", "SAN MARTIN")):
            return "puerto-pgsm"
        return "puerto-san-lorenzo"
    if puerto.startswith("ROSARIO"):
        return "puerto-vgg" if "VGG" in m or "GALVEZ" in m else "puerto-rosario"
    return None

def get(url, raw=False):
    req = urllib.request.Request(url, headers={"User-Agent": "surco-snapshot"})
    data = urllib.request.urlopen(req, timeout=60).read()
    return data if raw else json.loads(data)

def sheets(xlsx: bytes):
    z = zipfile.ZipFile(io.BytesIO(xlsx))
    ss = [re.sub(r"<[^>]+>", "", s) for s in re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode(), re.S)]
    out = []
    for name in sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet")):
        rows = []
        for r in re.findall(r"<row[^>]*>(.*?)</row>", z.read(name).decode(), re.S):
            row = {}
            for attrs, v in re.findall(r"<c ([^>]*)>(?:<f>.*?</f>)?<v>(.*?)</v>", r):
                col = re.search(r'r="([A-Z]+)', attrs).group(1)
                row[col] = ss[int(v)] if 't="s"' in attrs else float(v)
            rows.append(row)
        out.append(rows)
    return out

def parse(rows):
    title = next(r["A"] for r in rows if "A" in r)
    head = next(r for r in rows if r.get("A") == "PUERTO")
    cols = {c: h for c, h in head.items() if c not in ("A", "B")}
    total_col = next(c for c, h in cols.items() if h.startswith("Total"))
    ports, puerto = {}, ""
    for r in rows:
        if isinstance(r.get("A"), str) and not r["A"].startswith(("Total", "PUERTO", "SUBPROD", title)): puerto = r["A"]
        if "B" not in r or str(r.get("A", "")).startswith("Total"): continue
        pid = port_of(puerto, r["B"])
        if not pid: continue
        p = ports.setdefault(pid, {"tonnes": 0, "berths": 0, "byProduct": {}})
        p["tonnes"] += r.get(total_col, 0); p["berths"] += 1
        for c, h in cols.items():
            if c != total_col and r.get(c): p["byProduct"][h.title()] = p["byProduct"].get(h.title(), 0) + r[c]
    for p in ports.values():
        p["tonnes"] = round(p["tonnes"]); p["byProduct"] = {k: round(v) for k, v in sorted(p["byProduct"].items(), key=lambda kv: -kv[1])}
    date = re.findall(r"\d{2}-\d{2}-\d{4}", title)[-1]
    return {"title": title.strip(), "date": dt.datetime.strptime(date, "%d-%m-%Y").date().isoformat(), "ports": ports}

loaded, announced = (parse(s) for s in sheets(get(LINEUP, raw=True)))

meta = get(f"{INA}/obs/puntual/series?estacion_id=34&var_id=2")["rows"][0]["estacion"]
start = (dt.date.today() - dt.timedelta(days=45)).isoformat()
obs = get(f"{INA}/obs/puntual/series/34/observaciones?timestart={start}&timeend={dt.date.today() + dt.timedelta(days=1)}")
run = get(f"{INA}/sim/calibrados/289/corridas/last?series_id=3412&includeProno=true")
fc = {}
for p in run["series"][0]["pronosticos"]:
    fc.setdefault(p["timestart"][:10], {})[p["qualifier"]] = p["valor"]

out = {
    "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    "river": {
        "station": "Rosario", "source": "INA · Prefectura (estación 34)",
        "alert": meta["nivel_alerta"], "evacuation": meta["nivel_evacuacion"], "low": meta["nivel_aguas_bajas"],
        "obs": [{"date": o["timestart"][:10], "m": o["valor"]} for o in obs],
        "forecast": {"issued": run["forecast_date"][:10], "days": [{"date": d, "m": v.get("medio"), "lo": v.get("inferior"), "hi": v.get("superior")} for d, v in sorted(fc.items())]},
    },
    "lineup": {"source": "MAGyP · Posición de buques (line-up)", "loaded": loaded, "announced": announced},
}
json.dump(out, open("src/lib/port-snapshot.json", "w"), ensure_ascii=False, indent=1)
print("río", out["river"]["obs"][-1], "· pronóstico", len(fc), "días · anunciados", announced["date"],
      {k: v["tonnes"] for k, v in announced["ports"].items()})
