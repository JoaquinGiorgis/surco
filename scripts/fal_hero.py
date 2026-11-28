"""Elemento gráfico del hero con fal.ai Nano Banana 2 (/edit, con objetos de la landing como referencia de estilo).

Uso: FAL_KEY=... python3 -I scripts/fal_hero.py
Salida: public/landing/raw/hero-<variante>.png  (ids en public/landing/raw/jobs-hero.json)
"""
import base64
import io
import json
import os
import time
import urllib.error
import urllib.request

from PIL import Image

KEY = os.environ["FAL_KEY"]
BASE = "https://queue.fal.run/fal-ai/nano-banana-2"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "landing", "raw")

NO_TEXT = "No text, no lettering, no numbers, no logos, no watermarks, no signs."
CLAY = ("3D clay render in exactly the same style as the reference images: soft matte clay material with subtle fingerprints, "
        "rounded friendly proportions, isometric 3/4 view from slightly above, soft studio lighting with a gentle shadow under the object. "
        "Limited palette: grass green #3CCB4E, wheat gold #D9B44A, storm slate grey #2B3338, warm off-white #F4F1E8, water blue #4F8FC0, "
        "one red-orange accent #FF6B1A. Centered with generous margin, on a perfectly flat solid pure magenta #FF00FF background, "
        "no gradient, no floor, nothing else in the scene. " + NO_TEXT)

VARIANTS = {
    "hero-diorama": (
        "A single floating square diorama tile of Argentine farmland, thick like a cake slice showing brown soil layers on its sides. "
        "A straight dirt road crosses the tile diagonally between a golden wheat field and a green soybean field. "
        "Over the far half of the tile a big puffy dark storm cloud pours heavy rain, and under it the dirt road is broken and flooded "
        "with a brown puddle. On the near, sunny half of the road a red grain truck loaded with golden grain drives away from the storm, "
        "out of the tile toward the viewer. " + CLAY),
    "hero-pin": (
        "A single floating round diorama island of Argentine farmland with a straight dirt road across it, golden wheat on one side and "
        "green soybeans on the other. A puffy dark storm cloud rains on the back part of the road, where the road is cracked and flooded. "
        "In front, a red grain truck full of golden grain on dry road, and a big green map location pin with a white check mark standing "
        "right next to the truck, as if marking the safe place and moment to pick up the harvest. " + CLAY),
    "hero-ruta": (
        "A single long floating strip of dirt road seen in isometric view, like a timeline running from front-left to back-right. "
        "The front part is dry and sunny with a red grain truck loaded with golden wheat driving forward; the middle part is under a big "
        "puffy dark storm cloud with rain, the road there cracked and flooded with brown water; the back end reaches a small grain port "
        "terminal with two silos and a little cargo ship. Golden wheat tufts along the sides. " + CLAY),
}
REFS = ["obj-nube-camino.webp", "obj-camion.webp"]


def data_uri(name):
    im = Image.open(os.path.join(ROOT, "public", "landing", name)).convert("RGBA")
    bg = Image.new("RGB", im.size, (255, 0, 255))
    bg.paste(im, mask=im.getchannel("A"))
    buf = io.BytesIO()
    bg.save(buf, "JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def req(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode()[:400]}


refs = [data_uri(n) for n in REFS]
jobs = {}
for name, prompt in VARIANTS.items():
    code, j = req("POST", BASE + "/edit", {"prompt": prompt, "image_urls": refs, "num_images": 1, "aspect_ratio": "1:1",
                                            "resolution": "2K", "output_format": "png"})
    print("encolado", name, code, j.get("request_id") or j)
    if j.get("request_id"):
        jobs[name] = j["request_id"]
json.dump(jobs, open(os.path.join(OUT, "jobs-hero.json"), "w"))

pending = dict(jobs)
t0 = time.time()
while pending and time.time() - t0 < 300:
    time.sleep(5)
    for name, rid in list(pending.items()):
        code, st = req("GET", f"{BASE}/requests/{rid}/status")  # ruta base, sin /edit
        if st.get("status") != "COMPLETED":
            continue
        code, res = req("GET", f"{BASE}/requests/{rid}")
        pending.pop(name)
        if code != 200 or not res.get("images"):
            print("falló", name, code, res)
            continue
        with urllib.request.urlopen(res["images"][0]["url"], timeout=120) as f:
            open(os.path.join(OUT, f"{name}.png"), "wb").write(f.read())
        print("listo", name)
print("pendientes", list(pending))
