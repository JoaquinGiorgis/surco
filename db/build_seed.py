"""Genera db/seed.sql a partir de datos reales de OpenStreetMap (data/raw/*.json).

- roads: red vial real (Overpass) con superficie normalizada.
- places: pueblos reales (OSM), puertos del Gran Rosario, base del transportista.
- lots: polígonos alineados a caminos de tierra reales; el acceso al asfalto se
  calcula con Dijkstra sobre el grafo real de OSM.
- clients/trucks: productores y flota ficticios (personas inventadas, lugares reales).

Uso: python3 db/build_seed.py && psql "$DATABASE_URL_UNPOOLED" -f db/seed.sql
"""
import heapq
import json
import math
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
random.seed(28112026)

ASPHALT = {"asphalt", "paved", "concrete", "concrete:plates", "paving_stones"}
GRAVEL = {"gravel", "compacted", "fine_gravel", "pebblestone"}
DIRT = {"unpaved", "ground", "dirt", "earth", "grass", "mud", "sand"}


def surface_of(tags):
    s = tags.get("surface")
    if s in ASPHALT:
        return "asfalto"
    if s in GRAVEL:
        return "ripio"
    if s in DIRT:
        return "tierra"
    return "asfalto" if tags.get("highway") in ("trunk", "primary", "secondary") else "tierra"


def hav(a, b):  # (lon, lat) -> km
    R = 6371.0
    la1, la2 = math.radians(a[1]), math.radians(b[1])
    dla, dlo = la2 - la1, math.radians(b[0] - a[0])
    h = math.sin(dla / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(dlo / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def q(s):
    return "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"


def wkt_line(coords):
    return "ST_GeomFromText('LINESTRING(" + ",".join(f"{x:.6f} {y:.6f}" for x, y in coords) + ")',4326)"


def wkt_poly(ring):
    r = ring + [ring[0]]
    return "ST_GeomFromText('POLYGON((" + ",".join(f"{x:.6f} {y:.6f}" for x, y in r) + "))',4326)"


def wkt_pt(lon, lat):
    return f"ST_SetSRID(ST_MakePoint({lon:.6f},{lat:.6f}),4326)"


# ---------- roads + graph ----------
ways = json.load(open(os.path.join(RAW, "roads.json")))["elements"]
roads = {}
node_xy = {}
adj = {}
for w in ways:
    if "geometry" not in w or len(w["geometry"]) < 2:
        continue
    coords = [(g["lon"], g["lat"]) for g in w["geometry"]]
    surf = surface_of(w["tags"])
    length = sum(hav(coords[i], coords[i + 1]) for i in range(len(coords) - 1))
    roads[w["id"]] = dict(id=w["id"], name=w["tags"].get("name") or w["tags"].get("ref"),
                         highway=w["tags"]["highway"], surface_raw=w["tags"].get("surface"),
                         surface=surf, length=length, coords=coords, nodes=[(round(x, 6), round(y, 6)) for x, y in coords])
    nodes = roads[w["id"]]["nodes"]  # vértices compartidos = misma coordenada en OSM
    for i, n in enumerate(nodes):
        node_xy[n] = coords[i]
    for i in range(len(nodes) - 1):
        a, b = nodes[i], nodes[i + 1]
        d = hav(coords[i], coords[i + 1])
        adj.setdefault(a, []).append((b, d, w["id"]))
        adj.setdefault(b, []).append((a, d, w["id"]))

asphalt_nodes = {n for r in roads.values() if r["surface"] == "asfalto" for n in r["nodes"]}


def access_path(start):
    """Dijkstra hasta el primer nodo sobre asfalto. Devuelve (ways en orden, km total, km de tierra)."""
    dist, prev = {start: 0.0}, {}
    pq = [(0.0, start)]
    while pq:
        d, u = heapq.heappop(pq)
        if u in asphalt_nodes:
            seq, dirt, cur = [], 0.0, u
            while cur in prev:
                p, wid, seg = prev[cur]
                if not seq or seq[-1] != wid:
                    seq.append(wid)
                if roads[wid]["surface"] != "asfalto":
                    dirt += seg
                cur = p
            return list(reversed(seq)), d, dirt
        if d > dist.get(u, 1e9):
            continue
        for v, w, wid in adj.get(u, []):
            nd = d + w
            if nd < dist.get(v, 1e9):
                dist[v], prev[v] = nd, (u, wid, w)
                heapq.heappush(pq, (nd, v))
    return [], None, None


def nearest_node(lon, lat, only_dirt=True):
    best, bd = None, 1e9
    for r in roads.values():
        if only_dirt and r["surface"] == "asfalto":
            continue
        for n, xy in zip(r["nodes"], r["coords"]):
            d = hav((lon, lat), xy)
            if d < bd:
                best, bd = n, d
    return best, bd


def rect_along(center, bearing_deg, along_m, across_m):
    """Rectángulo centrado, orientado según el rumbo del camino (los lotes pampeanos siguen la grilla)."""
    lat0 = math.radians(center[1])
    mx, my = 1 / (111320 * math.cos(lat0)), 1 / 110540
    b = math.radians(bearing_deg)
    ux, uy = math.sin(b), math.cos(b)  # eje del camino
    vx, vy = uy, -ux                    # perpendicular
    pts = []
    for sa, sc in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        dx = sa * ux * along_m / 2 + sc * vx * across_m / 2
        dy = sa * uy * along_m / 2 + sc * vy * across_m / 2
        pts.append((center[0] + dx * mx, center[1] + dy * my))
    return pts


def bearing(a, b):
    y = math.sin(math.radians(b[0] - a[0])) * math.cos(math.radians(b[1]))
    x = math.cos(math.radians(a[1])) * math.sin(math.radians(b[1])) - math.sin(math.radians(a[1])) * math.cos(math.radians(b[1])) * math.cos(math.radians(b[0] - a[0]))
    return math.degrees(math.atan2(y, x))


def offset(pt, bearing_deg, meters):
    lat0 = math.radians(pt[1])
    b = math.radians(bearing_deg)
    return (pt[0] + math.sin(b) * meters / (111320 * math.cos(lat0)), pt[1] + math.cos(b) * meters / 110540)


def ring_area_ha(ring):
    lat0 = math.radians(sum(p[1] for p in ring) / len(ring))
    xy = [(p[0] * 111320 * math.cos(lat0), p[1] * 110540) for p in ring]
    a = 0.0
    for i in range(len(xy)):
        x1, y1 = xy[i]
        x2, y2 = xy[(i + 1) % len(xy)]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2 / 10000


# ---------- places ----------
places = []
towns_path = os.path.join(RAW, "places.json")
if os.path.exists(towns_path):
    try:
        for e in json.load(open(towns_path))["elements"]:
            t = e["tags"]
            if t.get("place") and t.get("name"):
                places.append((f"pueblo-{e['id']}", t["name"], "pueblo", "osm", {"place": t["place"]}, e["lon"], e["lat"]))
            elif t.get("man_made") in ("silo", "storage_tank") or t.get("landuse") == "industrial":
                c = e.get("center") or {"lon": e.get("lon"), "lat": e.get("lat")}
                if c["lon"] is None:
                    continue
                nm = t.get("name") or t.get("operator")
                if nm:
                    places.append((f"acopio-{e['id']}", nm, "acopio", "osm", {k: t[k] for k in ("operator", "man_made", "landuse") if k in t}, c["lon"], c["lat"]))
    except Exception:
        pass
if not any(p[2] == "pueblo" for p in places):
    for name, lat, lon in [("Casilda", -33.0442, -61.1680), ("Bigand", -33.3735, -61.1849), ("Arequito", -33.1470, -61.4697),
                           ("Chabás", -33.2453, -61.3576), ("Los Molinos", -33.1053, -61.3270), ("Villada", -33.3495, -61.4438),
                           ("Sanford", -33.1499, -61.2779), ("Pujato", -33.0189, -61.0434), ("Zavalla", -33.0207, -60.8816),
                           ("Soldini", -33.0251, -60.7563), ("Fuentes", -33.1739, -61.0751), ("Villa Mugueta", -33.3146, -61.0560)]:
        places.append((f"pueblo-{name.lower().replace(' ', '-')}", name, "pueblo", "manual", {}, lon, lat))
PORTS = [("puerto-pgsm", "Puerto General San Martín", -32.7095, -60.7283, "Terminales 6 y 7"),
         ("puerto-timbues", "Timbúes", -32.6624, -60.7735, "Complejo Timbúes"),
         ("puerto-san-lorenzo", "San Lorenzo", -32.7419, -60.7265, "Terminales San Lorenzo"),
         ("puerto-vgg", "Villa Gobernador Gálvez", -33.0278, -60.6160, "Terminal sur")]
for pid, name, lat, lon, desc in PORTS:
    places.append((pid, name, "puerto", "manual", {"descripcion": desc, "turnos": "STOP 5.0"}, lon, lat))
places.append(("base-casilda", "Base Transportes Pampa · Casilda", "base", "manual", {}, -61.1590, -33.0468))

# ---------- lots ----------
CLIENTS = [
    ("c1", "Martín Ruiz", "Est. La Esperanza", "demo", "trigo", 6.5, "2026-11-30"),
    ("c2", "Laura Bosco", "Agro Don Bosco", "bosco", "trigo", 6.0, "2026-11-29"),
    ("c3", "Hnos. Giacomelli", "Los Tilos", "tilos", "trigo", 5.8, "2026-12-01"),
    ("c4", "Sofía Marchetti", "Est. Santa Inés", "santaines", "trigo", 6.2, "2026-12-02"),
    ("c5", "Diego Albornoz", "Est. El Trébol", "trebol", "trigo", 5.5, "2026-12-01"),
    ("c6", "Ana Quiroga", "Est. Los Aromos", "aromos", "maiz", 9.8, "2026-11-28"),
    ("c7", "Roberto Cagnoli", "La Celina", "celina", "maiz", 10.2, "2026-11-28"),
    ("c8", "Gustavo Ferraris", "San Cayetano", "cayetano", "trigo", 6.1, "2026-12-03"),
]
# Lote demo fijo (coincide con el Figma y la app iOS): centro y medidas para ~186 ha
DEMO_CENTER = (-60.9126, -33.0679)

dirt_roads = [r for r in roads.values() if r["surface"] == "tierra" and r["length"] > 2.5]
random.shuffle(dirt_roads)
chosen, lots = [], []
for idx, (cid, producer, farm, token, crop, yld, ready) in enumerate(CLIENTS):
    if idx == 0:
        n0, _ = nearest_node(*DEMO_CENTER)
        r = next(rr for rr in roads.values() if n0 in rr["nodes"])
        i = r["nodes"].index(n0)
        j = i + 1 if i + 1 < len(r["nodes"]) else i - 1
        brg = bearing(r["coords"][min(i, j)], r["coords"][max(i, j)])
        ring = rect_along(DEMO_CENTER, brg, 1500, 1240)
        start = n0
    else:
        # elegir un camino de tierra lejos de los ya elegidos
        for r in dirt_roads:
            mid = r["coords"][len(r["coords"]) // 2]
            if all(hav(mid, c) > 6 for c in chosen) and hav(mid, (-61.168, -33.044)) > 3:
                break
        dirt_roads.remove(r)
        k = len(r["coords"]) // 2
        a, b = r["coords"][max(0, k - 1)], r["coords"][min(len(r["coords"]) - 1, k + 1)]
        brg = bearing(a, b)
        along, across = random.randint(1200, 1700), random.randint(900, 1400)
        side = random.choice((90, -90))
        center = offset(r["coords"][k], brg + side, across / 2 + 60)
        ring = rect_along(center, brg, along, across)
        start = r["nodes"][k]
    seq, km, dirt = access_path(start)
    ha = ring_area_ha(ring)
    cen = (sum(p[0] for p in ring) / 4, sum(p[1] for p in ring) / 4)
    chosen.append(cen)
    lots.append(dict(id=f"lote-{idx + 1}", client=cid, name=f"Lote {[4, 2, 7, 1, 3, 9, 5, 6][idx]}", crop=crop,
                     source="manual", conf=None,  # cultivo declarado; el satélite (/api/crop) lo verifica a pedido
                     ha=round(ha, 1), yld=yld, tonnes=round(ha * yld, -1), ready=ready, roads=seq,
                     km=round(km or 0, 2), dirt=round(dirt or 0, 2), ring=ring))

# ---------- fleet ----------
DRIVERS = ["Carlos Medina", "Jorge Sosa", "Hugo Benítez", "Raúl Ferreyra", "Walter Godoy", "Daniel Ríos", "Pablo Acosta",
           "Sergio Luna", "Marcelo Ibarra", "Néstor Paz", "Luis Correa", "Omar Villalba", "Rubén Domínguez", "Ariel Toledo",
           "Fabián Ojeda", "Mario Rojas", "Héctor Funes", "Cristian Vera"]
L = "ABCDEFGHJKLMNPRSTUVWXYZ"
trucks = [(f"t{i + 1:02d}", f"A{random.choice(L)} {random.randint(100, 999)} {random.choice(L)}{random.choice(L)}", d) for i, d in enumerate(DRIVERS)]

# ---------- SQL ----------
out = ["BEGIN;", "TRUNCATE alerts, pickups, road_status, weather_days, lots, clients, trucks, carriers, places, roads CASCADE;"]
for r in roads.values():
    out.append(f"INSERT INTO roads VALUES ({r['id']},{q(r['name'])},{q(r['highway'])},{q(r['surface_raw'])},{q(r['surface'])},{r['length']:.3f},{wkt_line(r['coords'])});")
for pid, name, kind, src, meta, lon, lat in places:
    out.append(f"INSERT INTO places VALUES ({q(pid)},{q(name)},{q(kind)},{q(src)},{q(json.dumps(meta, ensure_ascii=False))}::jsonb,{wkt_pt(lon, lat)}) ON CONFLICT DO NOTHING;")
out.append("INSERT INTO carriers VALUES ('pampa','Transportes Pampa','base-casilda','+54 9 3464 40-0000');")
for tid, plate, drv in trucks:
    out.append(f"INSERT INTO trucks VALUES ({q(tid)},'pampa',{q(plate)},{q(drv)},30);")
for cid, producer, farm, token, *_ in CLIENTS:
    out.append(f"INSERT INTO clients VALUES ({q(cid)},'pampa',{q(producer)},{q(farm)},NULL,{q(token)});")
for l in lots:
    arr = "ARRAY[" + ",".join(str(x) for x in l["roads"]) + "]::bigint[]" if l["roads"] else "'{}'::bigint[]"
    out.append(f"INSERT INTO lots VALUES ({q(l['id'])},{q(l['client'])},{q(l['name'])},{q(l['crop'])},{q(l['source'])},{'NULL' if l['conf'] is None else l['conf']},{l['ha']},{l['yld']},{l['tonnes']},{q(l['ready'])},{arr},{l['km']},{l['dirt']},{wkt_poly(l['ring'])});")
out.append("COMMIT;")
open(os.path.join(ROOT, "db", "seed.sql"), "w").write("\n".join(out) + "\n")

print(f"roads={len(roads)} (tierra={sum(r['surface'] == 'tierra' for r in roads.values())}, ripio={sum(r['surface'] == 'ripio' for r in roads.values())}, asfalto={sum(r['surface'] == 'asfalto' for r in roads.values())})")
print(f"places={len(places)} lots={len(lots)} trucks={len(trucks)}")
for l in lots:
    print(l["id"], l["name"], l["crop"], l["ha"], "ha", l["tonnes"], "t | acceso", l["km"], "km,", l["dirt"], "km tierra,", len(l["roads"]), "tramos")
print("demo ring:", [[round(x, 4), round(y, 4)] for x, y in lots[0]["ring"]])
