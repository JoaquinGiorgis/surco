"""Compone los keyframes del video del camino: fondo sin camión + sprite del camión en un punto t del eje del camino.
Uso: python3 scripts/compose_truck_keyframes.py   → public/landing/raw/video2/comp-*.jpg (2752x1536)
"""
import os
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "public", "landing", "raw")
OUT = os.path.join(RAW, "video2")
FAR, NEAR = (0.835, 0.27), (0.305, 1.02)  # eje del camino (normalizado): horizonte → primer plano
KF = [("bg-1-seco", 0.12), ("bg-2-nublado", 0.38), ("bg-3-tormenta", 0.58), ("bg-4-anegado", 0.62), ("bg-5-amanecer", 0.98)]

sprite = Image.open(os.path.join(ROOT, "public", "landing", "sprite-camion.webp")).convert("RGBA")

for name, t in KF:
    bg = Image.open(os.path.join(RAW, f"{name}-vacio.jpg")).convert("RGB")
    W, H = bg.size
    nx, ny = FAR[0] + (NEAR[0] - FAR[0]) * t, FAR[1] + (NEAR[1] - FAR[1]) * t
    w = max(0.02, 0.27 * (ny - 0.235)) * W
    sp = sprite.resize((round(w), round(w * sprite.height / sprite.width)), Image.LANCZOS)
    sw, sh = sp.size
    # el punto del camino cae al 50 % / 62 % de la caja (igual que el sprite CSS), y se rota ~11° antihorario
    rot = sp.rotate(11, resample=Image.BICUBIC, expand=True)
    cx, cy = nx * W, ny * H - 0.12 * sh  # centro de la caja
    x, y = round(cx - rot.width / 2), round(cy - rot.height / 2)
    # sombra suave en el piso
    sh_a = rot.split()[3].filter(ImageFilter.GaussianBlur(max(2, w * 0.02)))
    shadow = Image.new("RGBA", rot.size, (0, 0, 0, 0)); shadow.putalpha(sh_a.point(lambda a: a * 0.45))
    canvas = bg.convert("RGBA")
    canvas.alpha_composite(shadow, (x + round(w * 0.03), y + round(w * 0.04)))
    canvas.alpha_composite(rot, (x, y))
    canvas.convert("RGB").save(os.path.join(OUT, f"comp-{name}.jpg"), quality=92)
    print(name, f"t={t}", f"truck {round(w)}px at {round(nx*W)},{round(ny*H)}")
