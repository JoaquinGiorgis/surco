"""Elemento gráfico del hero con Nano Banana 2 (google/gemini-3.1-flash-image) por Vercel AI Gateway.
Los objetos de la landing van como referencia de estilo.

Uso: AI_GATEWAY_API_KEY=... python3 scripts/gateway_hero.py [variante ...]
Salida: public/landing/raw/hero-<variante>.png
"""
import base64
import io
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
import urllib.error
import urllib.request

from PIL import Image

KEY = os.environ["AI_GATEWAY_API_KEY"]
URL = "https://ai-gateway.vercel.sh/v1/chat/completions"
MODEL = "google/gemini-3.1-flash-image"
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


REF_PARTS = [{"type": "image_url", "image_url": {"url": data_uri(n)}} for n in REFS]


def generate(name):
    prompt = VARIANTS[name] + " Square 1:1 image, high resolution."
    body = {"model": MODEL, "modalities": ["text", "image"], "stream": False,
            "messages": [{"role": "user", "content": [{"type": "text", "text": prompt}, *REF_PARTS]}]}
    r = urllib.request.Request(URL, data=json.dumps(body).encode(), method="POST",
                               headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=240) as resp:
            j = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        return name, f"HTTP {e.code}: {e.read().decode()[:300]}"
    images = j["choices"][0]["message"].get("images") or []
    if not images:
        return name, f"sin imagen: {str(j['choices'][0]['message'].get('content'))[:200]}"
    url = images[0]["image_url"]["url"]
    data = base64.b64decode(url.split(",", 1)[1]) if url.startswith("data:") else urllib.request.urlopen(url, timeout=120).read()
    Image.open(io.BytesIO(data)).save(os.path.join(OUT, f"{name}.png"))
    return name, f"ok {Image.open(io.BytesIO(data)).size} · {j.get('usage', {})}"


names = sys.argv[1:] or list(VARIANTS)
with ThreadPoolExecutor(len(names)) as ex:
    for name, msg in ex.map(generate, names):
        print(name, msg)
