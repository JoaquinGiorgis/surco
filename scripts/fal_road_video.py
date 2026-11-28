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
DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "landing", "raw", "video")
JOBS = os.path.join(DIR, "jobs.json")
KEYS = ["key-1-seco", "key-2-nublado", "key-3-tormenta", "key-4-anegado", "key-5-amanecer"]

COMMON = ("Photorealistic aerial drone footage of the flat Argentine pampas, a straight unpaved dirt road between a golden wheat field "
          "and a green soybean field, one red grain truck with trailer on the road. Locked-off static camera on a tripod-stable drone: "
          "the camera does not move, does not pan, does not zoom, no camera shake. The truck keeps the same shape and size, no morphing. "
          "Smooth natural continuous motion. No text, no logos, no watermarks, no captions.")

PROMPTS = {
    1: "Warm golden afternoon turns into an overcast grey sky as heavy clouds roll in from the horizon; the light gets flat and cool; "
       "the red grain truck drives slowly along the dry dirt road raising a little dust. " + COMMON,
    2: "The sky darkens to a violent thunderstorm: heavy rain starts falling, lightning flashes over the horizon, wheat bends in the wind, "
       "the dirt road turns dark and wet with puddles; the red grain truck keeps driving slowly through the rain. " + COMMON,
    3: "The rain keeps falling and the dirt road floods: brown muddy water spreads along the road and into the low corner of the wheat field, "
       "the red grain truck slows down and stops in the flooded road, stuck, unable to continue. The storm calms into a grey drizzle. " + COMMON,
    4: "Time passes: the flood water slowly recedes and drains, the clouds clear and the sun rises with warm golden light, the road dries; "
       "the red grain truck loaded with grain starts moving again and drives along the road. Hopeful clean sunrise light. " + COMMON,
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
            elif code != 200 or st not in ("IN_QUEUE", "IN_PROGRESS"):
                print(f"clip {n}: status HTTP {code} {s}", flush=True)
        if pending:
            time.sleep(15)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "submit":
        submit([int(x) for x in sys.argv[2:]] or [1, 2, 3, 4])
    else:
        poll()
