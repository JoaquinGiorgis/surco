"""Procesa public/landing/raw → public/landing/*.webp
- objetos: magenta → alfa (con despill del borde), recorte al bbox, 720 px, webp con alfa
- fondos: 2400 px, webp q82
"""
import glob
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "public", "landing", "raw")
OUT = os.path.join(ROOT, "public", "landing")


def key_magenta(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            # "magentidad": rojo y azul altos, verde bajo
            m = min(r, b) - g
            if m > 90:
                px[x, y] = (0, 0, 0, 0)
            elif m > 25:
                alpha = int(255 * (90 - m) / 65)
                # despill: bajar el exceso magenta del borde
                excess = min(r, b) - g
                px[x, y] = (max(0, r - excess // 2), g, max(0, b - excess // 2), alpha)
    return im


for path in sorted(glob.glob(os.path.join(RAW, "obj-*.png"))):
    name = os.path.splitext(os.path.basename(path))[0]
    im = Image.open(path)
    im.thumbnail((1024, 1024))
    im = key_magenta(im)
    bbox = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    if bbox:
        pad = 12
        im = im.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad)))
    im.thumbnail((720, 720))
    im.save(os.path.join(OUT, f"{name}.webp"), "WEBP", quality=88, method=6)
    print("obj", name, im.size)

for path in sorted(glob.glob(os.path.join(RAW, "bg-*.jpg"))):
    name = os.path.splitext(os.path.basename(path))[0]
    im = Image.open(path).convert("RGB")
    im.thumbnail((2400, 2400))
    im.save(os.path.join(OUT, f"{name}.webp"), "WEBP", quality=82, method=6)
    print("bg", name, im.size, os.path.getsize(os.path.join(OUT, f"{name}.webp")) // 1024, "KB")
