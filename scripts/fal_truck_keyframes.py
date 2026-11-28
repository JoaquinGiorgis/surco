"""Integra el camión de los keyframes compuestos (scripts/compose_truck_keyframes.py) con fal.ai Nano Banana 2 /edit.
Uso: set -a; source .env.local; set +a; python3 scripts/fal_truck_keyframes.py [names...]
Salida: public/landing/raw/video2/kf-<name>.jpg  (ids en jobs-kf.json)
"""
import base64, io, json, os, sys, time, urllib.error, urllib.request
from PIL import Image

KEY = os.environ["FAL_KEY"]
BASE = "https://queue.fal.run/fal-ai/nano-banana-2"  # status/result por la ruta BASE, sin /edit
DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "landing", "raw", "video2")

KEEP = ("Make the red grain truck look naturally integrated into this exact photo: match the light direction and color temperature, "
        "cast a correct contact shadow on the road, add subtle ambient occlusion under the wheels. Keep the truck's exact position, "
        "size, orientation and shape identical; keep exactly one truck; keep the camera, framing, road, fields and sky identical. "
        "Photorealistic aerial drone photo. No text, no lettering, no logos, no watermarks.")
WEATHER = {
    "bg-1-seco": "The red grain truck is TINY and FAR AWAY near the horizon, in the upper right part of the road, exactly where it is now; do not move it closer, "
                 "do not enlarge it, do not add any other vehicle. Dry dusty dirt road at golden hour: warm sunlight on the tiny truck and a thin wisp of dust behind it. ",
    "bg-2-nublado": "Overcast flat cool light: soft diffuse shadow, slightly damp road, a little dust. ",
    "bg-3-tormenta": "Heavy thunderstorm: the truck is wet and glossy, rain streaks falling in front of it, water spray from the wheels on the wet muddy road, cold blue light. ",
    "bg-4-anegado": "The truck is stopped, its wheels partly submerged in the brown muddy flood water that surrounds it, with reflections of the truck in the water and small ripples around the wheels. Grey overcast light. ",
    "bg-5-amanecer": "Clear sunrise: warm low golden sun, long shadow of the truck on the drying road, a bit of dust behind it as it drives. ",
}


def req(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=180) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode()[:500]}
    except Exception as e:
        return 0, {"error": str(e)}


def uri(path):
    im = Image.open(path).convert("RGB"); im.thumbnail((2560, 2560))
    b = io.BytesIO(); im.save(b, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


names = sys.argv[1:] or list(WEATHER)
ids = {}
for n in names:
    body = {"prompt": WEATHER[n] + KEEP, "image_urls": [uri(os.path.join(DIR, f"comp-{n}.jpg"))], "num_images": 1,
            "aspect_ratio": "16:9", "resolution": "2K", "output_format": "jpeg"}
    code, j = req("POST", BASE + "/edit", body)
    print("enqueue", n, code, j.get("request_id") or j, flush=True)
    if j.get("request_id"):
        ids[n] = j["request_id"]
json.dump(ids, open(os.path.join(DIR, "jobs-kf.json"), "w"), indent=1)
t0 = time.time()
while ids and time.time() - t0 < 600:
    time.sleep(6)
    for n, rid in list(ids.items()):
        code, st = req("GET", f"{BASE}/requests/{rid}/status")
        if st.get("status") != "COMPLETED":
            if code not in (200, 202): print("status", n, code, st, flush=True)
            continue
        code, res = req("GET", f"{BASE}/requests/{rid}")
        ids.pop(n)
        if code != 200:
            print("FAIL", n, code, str(res)[:300], flush=True); continue
        urllib.request.urlretrieve(res["images"][0]["url"], os.path.join(DIR, f"kf-{n}.jpg"))
        print("OK", n, f"{time.time() - t0:.0f}s", flush=True)
if ids: print("TIMEOUT", ids)
