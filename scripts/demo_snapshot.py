"""Snapshot de demo del recorrido 3D (La Celina · lote-7): sim + ruta + perfil de alturas.
Uso: python3 scripts/demo_snapshot.py <base_url> '<perfil_json>'
El perfil se mide en el navegador (window.__surcoProfile tras abrir /3d?token=celina&lot=lote-7 sin snapshot)."""
import json, sys, urllib.request
base, prof = sys.argv[1].rstrip("/"), json.loads(sys.argv[2])
get = lambda u: json.load(urllib.request.urlopen(base + u, timeout=60))
sim = get("/api/sim/celina?scenario=nino&lot=lote-7")
route = get("/api/route?lot=lote-7&scenario=nino")
out = {"lot": "lote-7", "sim": sim, "route": {"junction": route["junction"], "access": route["access"], "base": route["base"]}, "profile": prof}
json.dump(out, open("public/demo/la-celina.json", "w"), separators=(",", ":"))
print(len(sim["days"]), "días ·", sim["days"][0]["date"], "→", sim["days"][-1]["date"])
