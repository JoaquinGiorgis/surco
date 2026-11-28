"""Genera el video del camino (landing) con fal.ai Kling O3 pro image-to-video (primer y último frame).

Uso:
  set -a; source .env.local; set +a
  python3 scripts/fal_road_video.py submit [1 2 3 4]   # encola los clips (ids en public/landing/raw/video/jobs.json)
  python3 scripts/fal_road_video.py poll                # espera y baja clip-N.mp4
Entrada: public/landing/raw/video/key-*.jpg (1920x1080, recortados de public/landing/raw/bg-*.jpg)
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request

KEY = os.environ["FAL_KEY"]
MODEL = "fal-ai/kling-video/o3/pro/image-to-video"
BASE = "https://queue.fal.run/" + MODEL
# status/result van por la ruta base del modelo (sin subpath)
STATUS_BASE = "https://queue.fal.run/fal-ai/kling-video"
# v2: keyframes con el camión avanzando por el camino (scripts/compose_truck_keyframes.py + fal_truck_keyframes.py)
DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "landing", "raw", os.environ.get("ROAD_DIR", "video2"))
JOBS = os.path.join(DIR, "jobs.json")
KEYS = ["key-1-seco", "key-2-nublado", "key-3-tormenta", "key-4-anegado", "key-5-amanecer"]

COMMON = ("Photorealistic aerial drone footage of the flat Argentine pampas, a straight unpaved dirt road between a golden wheat field "
          "and a green soybean field. Locked-off static camera: the camera does not move, does not pan, does not zoom, no camera shake. "
          "There is exactly ONE red grain truck with a loaded trailer, it never duplicates, never disappears, keeps the same shape and proportions, "
          "and it always stays on the road. Its wheels turn as it drives. Smooth natural continuous motion. "
          "No text, no logos, no watermarks, no captions.")

PROMPTS = {
    1: "The single red grain truck drives SLOWLY and continuously along the dirt road toward the camera, starting small in the far distance "
       "and ending in the middle of the road exactly where it is in the last frame; it never leaves the frame and it does not speed past. "
       "It grows gradually larger with perspective, wheels turning, a plume of dust behind it. No other vehicles appear. Meanwhile the warm golden sky "
       "turns overcast as heavy grey clouds roll in and the light becomes flat and cool. " + COMMON,
    2: "The red grain truck keeps driving continuously along the road toward the camera at a steady speed, wheels turning, spraying water "
       "from the wheels as the road gets wet. The sky darkens into a violent thunderstorm: heavy rain starts falling, lightning flashes over "
       "the horizon, the wheat bends in the wind, puddles form on the dirt road. " + COMMON,
    3: "Heavy rain keeps falling. The red grain truck slows down gradually, splashing through the water, and comes to a complete stop on the "
       "road while brown muddy flood water rises and spreads over the road and into the wheat field until it surrounds the stopped truck's wheels. "
       "The storm calms into a grey drizzle. The truck stays stopped at the end. " + COMMON,
    4: "Time passes: the flood water slowly drains and recedes from the road, the clouds clear and the sun rises with warm golden light. "
       "Then the red grain truck starts moving again and drives forward along the drying road toward the camera, wheels turning, "
       "a little dust behind it, getting closer to the bottom of the frame. Hopeful clean sunrise light. " + COMMON,
}


def req(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=180) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode()[:600]}
    except Exception as e:  # red
        return 0, {"error": str(e)}


def data_uri(name):
    with open(os.path.join(DIR, name + ".jpg"), "rb") as f:
        return "data:image/jpeg;base64," + base64.b64encode(f.read()).decode()


def load_jobs():
    return json.load(open(JOBS)) if os.path.exists(JOBS) else {}


def submit(which):
    jobs = load_jobs()
    for n in which:
        body = {"prompt": PROMPTS[n], "image_url": data_uri(KEYS[n - 1]), "end_image_url": data_uri(KEYS[n]),
                "duration": "5", "generate_audio": False}
        code, j = req("POST", BASE, body)
        rid = j.get("request_id")
        print(f"clip {n}: HTTP {code} request_id={rid} {'' if rid else j}", flush=True)
        if rid:
            jobs.setdefault(str(n), []).append({"id": rid, "t": time.time(), "done": False})
            json.dump(jobs, open(JOBS, "w"), indent=1)


def poll():
    jobs = load_jobs()
    pending = [(n, job) for n, lst in jobs.items() for job in lst if not job.get("done")]
    while pending:
        for n, job in list(pending):
            code, s = req("GET", f"{STATUS_BASE}/requests/{job['id']}/status")
            st = s.get("status")
            if st == "COMPLETED":
                code, r = req("GET", f"{STATUS_BASE}/requests/{job['id']}")
                url = (r.get("video") or {}).get("url")
                k = len([j for j in jobs[n] if j.get("done")]) + 1
                if url:
                    out = os.path.join(DIR, f"clip-{n}-v{k}.mp4")
                    urllib.request.urlretrieve(url, out)
                    print(f"clip {n}: OK -> {out}", flush=True)
                else:
                    print(f"clip {n}: result HTTP {code} {r}", flush=True)
                job["done"] = True
                job["result"] = "ok" if url else str(r)[:300]
                pending.remove((n, job))
                json.dump(jobs, open(JOBS, "w"), indent=1)
            elif code not in (200, 202) or st not in ("IN_QUEUE", "IN_PROGRESS"):
                print(f"clip {n}: status HTTP {code} {s}", flush=True)
        if pending:
            time.sleep(15)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "submit":
        submit([int(x) for x in sys.argv[2:]] or [1, 2, 3, 4])
    else:
        poll()
