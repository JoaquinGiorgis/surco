"""Genera los assets de la landing con fal.ai Nano Banana 2.

Uso:
  FAL_KEY=... python3 scripts/fal_assets.py base      # fondo 1 + 7 objetos
  FAL_KEY=... python3 scripts/fal_assets.py derived   # fondos 2..5 con /edit usando bg-1 como referencia
Salida: public/landing/raw/*.{jpg,png}  (ids de los jobs en public/landing/raw/jobs-*.json)
"""
import base64
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request

KEY = os.environ["FAL_KEY"]
BASE = "https://queue.fal.run/fal-ai/nano-banana-2"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "landing", "raw")
os.makedirs(OUT, exist_ok=True)

NO_TEXT = "No text, no lettering, no numbers, no logos, no watermarks, no signs."

SCENE = ("Cinematic aerial photograph, drone at about 120 m altitude, 30 degree oblique angle, of the flat Argentine pampas "
         "near Rosario: a long straight unpaved dirt rural road crossing the frame diagonally from bottom-left to the "
         "upper-right horizon, flanked by a ripe golden wheat field on the left and a young green soybean field on the right, "
         "a thin row of eucalyptus windbreak trees far away, very wide flat horizon with lots of sky in the top third. "
         "One single red grain truck with a tipper trailer on the dirt road in the lower third. Photorealistic, natural colors, "
         "shallow atmospheric haze, 35mm lens. " + NO_TEXT)

BG1 = ("Golden hour, warm low sun from the left, dry dusty road, the truck is driving toward the field. In the far distance on "
       "the horizon a faint dark line of storm clouds starts to form. " + SCENE)

DERIVED = {
    "bg-2-nublado": "Same exact scene, same camera, same road, same truck position. Now the sky is overcast with heavy grey clouds rolling in, "
                    "light is flat and cooler, first light drizzle, the dirt road slightly darker with humidity. Keep composition identical. " + NO_TEXT,
    "bg-3-tormenta": "Same exact scene, same camera, same road, same truck. Now a violent summer thunderstorm: dark slate-blue sky, heavy rain "
                     "streaks, a distant lightning bolt over the horizon, the dirt road dark and muddy with puddles forming, wheat bending in the wind. "
                     "Keep composition identical. " + NO_TEXT,
    "bg-4-anegado": "Same exact scene, same camera, same road. After the storm: the dirt road is flooded, a long stretch of the road covered by "
                    "brown muddy water reflecting the grey sky, the low corner of the wheat field also under water, the red grain truck stopped "
                    "before the flooded stretch, unable to pass. Overcast, still drizzling. Keep composition identical. " + NO_TEXT,
    "bg-5-amanecer": "Same exact scene, same camera, same road. Days later at clear sunrise: fresh blue-gold sky, the dirt road dry again with only "
                     "a few small puddles reflecting the sun, the wheat field harvested into neat stubble rows, the red grain truck loaded with grain "
                     "driving away toward the horizon. Hopeful, clean light. Keep composition identical. " + NO_TEXT,
}

CLAY = ("A single object, 3D clay render, soft matte clay material with subtle fingerprints, rounded friendly proportions, isometric 3/4 view, "
        "soft studio lighting with gentle shadow under the object, limited palette: grass green #3CCB4E, wheat gold #D9B44A, storm slate grey #2B3338, "
        "warm off-white #F4F1E8 and a touch of water blue #4F8FC0. Centered with generous margin, on a perfectly flat solid pure magenta #FF00FF "
        "background, no gradient, no floor, no other objects. " + NO_TEXT)

OBJECTS = {
    "obj-pluviometro": "A clear rain gauge cylinder with measuring ticks, overflowing with water drops splashing out of the top. " + CLAY,
    "obj-pin-parcela": "A small square farm field parcel tile with green crop rows, with a big green map location pin standing on it. " + CLAY,
    "obj-nube-camino": "A puffy storm cloud raining on a short segment of dirt road that is cracked and broken in two pieces with a puddle between them. " + CLAY,
    "obj-camion-calendario": "A small grain truck next to a wall calendar page with one big check mark. " + CLAY,
    "obj-camion": "A grain truck with tipper trailer loaded with golden wheat grain, side 3/4 view. " + CLAY,
    "obj-silo": "A pair of rural grain storage silos with a small conveyor, corrugated metal look in clay. " + CLAY,
    "obj-celular": "A smartphone standing slightly tilted, its screen showing an abstract notification card shape with a green circle and an orange warning triangle (no readable text). " + CLAY,
}


def req(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode()[:400]}


def enqueue(name, prompt, aspect, fmt, refs=None):
    body = {"prompt": prompt, "num_images": 1, "aspect_ratio": aspect, "resolution": "2K", "output_format": fmt}
    url = BASE
    if refs:
        body["image_urls"] = refs
        url = BASE + "/edit"
    code, j = req("POST", url, body)
    print("enqueue", name, code, j.get("request_id") or j)
    return j.get("request_id")


def data_uri(path, max_px=1400):
    try:
        from PIL import Image
        im = Image.open(path).convert("RGB")
        im.thumbnail((max_px, max_px))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=88)
        raw = buf.getvalue()
    except ImportError:
        raw = open(path, "rb").read()
    return "data:image/jpeg;base64," + base64.b64encode(raw).decode()


def run(jobs, tag):
    ids = {}
    for name, (prompt, aspect, fmt, refs) in jobs.items():
        rid = enqueue(name, prompt, aspect, fmt, refs)
        if rid:
            ids[name] = (rid, fmt)
    json.dump(ids, open(os.path.join(OUT, f"jobs-{tag}.json"), "w"), indent=1)
    pending = dict(ids)
    t0 = time.time()
    while pending and time.time() - t0 < 600:
        time.sleep(6)
        for name, (rid, fmt) in list(pending.items()):
            code, st = req("GET", f"{BASE}/requests/{rid}/status")  # ruta BASE, sin /edit
            if code != 200 and code != 202:
                print("status", name, code, st)
                continue
            if st.get("status") != "COMPLETED":
                continue
            code, res = req("GET", f"{BASE}/requests/{rid}")
            if code != 200:
                print("FAIL", name, code, str(res)[:300])
                pending.pop(name)
                continue
            url = res["images"][0]["url"]
            path = os.path.join(OUT, f"{name}.{'jpg' if fmt == 'jpeg' else fmt}")
            urllib.request.urlretrieve(url, path)
            print("OK", name, path, f"{time.time() - t0:.0f}s")
            pending.pop(name)
    if pending:
        print("TIMEOUT", list(pending))


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "base":
        jobs = {"bg-1-seco": (BG1, "16:9", "jpeg", None)}
        jobs.update({k: (v, "1:1", "png", None) for k, v in OBJECTS.items()})
        run(jobs, "base")
    elif mode == "derived":
        ref = data_uri(os.path.join(OUT, "bg-1-seco.jpg"))
        run({k: (v, "16:9", "jpeg", [ref]) for k, v in DERIVED.items()}, "derived")
    elif mode == "notruck":
        # fondos sin camión (el camión es un sprite que se mueve con el clima) + sprite del camión
        jobs = {}
        for b in ["bg-1-seco", "bg-2-nublado", "bg-3-tormenta", "bg-4-anegado", "bg-5-amanecer"]:
            jobs[b + "-vacio"] = ("Remove the red grain truck and its trailer and its dust cloud completely from this image. Fill the dirt road "
                                  "where the truck was with the same road surface, puddles or water as the surrounding road. Keep absolutely "
                                  "everything else identical: same camera, framing, fields, sky, light and weather. " + NO_TEXT,
                                  "16:9", "jpeg", [data_uri(os.path.join(OUT, b + ".jpg"))])
        jobs["sprite-camion"] = ("Isolate exactly this red grain truck with its tipper trailer as seen from the same high oblique drone angle, "
                                 "driving away diagonally toward the upper right, same proportions, same colors, photorealistic. Place it alone "
                                 "on a perfectly flat solid pure magenta #FF00FF background, no road, no ground, no shadow on the background, no dust. "
                                 + NO_TEXT, "16:9", "png", [data_uri(os.path.join(OUT, "bg-1-seco.jpg"))])
        run(jobs, "notruck")
    elif mode == "one":  # regenerar uno: python3 scripts/fal_assets.py one obj-silo
        name = sys.argv[2]
        if name in OBJECTS:
            run({name: (OBJECTS[name], "1:1", "png", None)}, name)
        elif name in DERIVED:
            run({name: (DERIVED[name], "16:9", "jpeg", [data_uri(os.path.join(OUT, "bg-1-seco.jpg"))])}, name)
        else:
            run({name: (BG1, "16:9", "jpeg", None)}, name)
