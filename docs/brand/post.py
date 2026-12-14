"""Bloom + vignette + subtle grain for the brand renders."""
import sys
from PIL import Image, ImageChops, ImageFilter, ImageDraw
import random

def post(src, dst, bloom=0.85):
    im = Image.open(src).convert("RGB")
    w, h = im.size
    # bloom: bright-pass, two blur radii, screen-blend
    bright = im.point(lambda v: max(0, (v - 150) * 2) if v > 150 else 0)
    glow = ImageChops.add(bright.filter(ImageFilter.GaussianBlur(w / 160)), bright.filter(ImageFilter.GaussianBlur(w / 45)), scale=1.6)
    out = ImageChops.screen(im, Image.blend(Image.new("RGB", im.size), glow, bloom))
    # vignette
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse([-w * 0.15, -h * 0.25, w * 1.15, h * 1.25], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(w / 9))
    out = Image.composite(out, Image.new("RGB", (w, h), (2, 3, 6)), mask)
    # grain
    random.seed(7)
    noise = Image.effect_noise((w, h), 14).convert("RGB")
    out = Image.blend(out, ImageChops.overlay(out, noise), 0.08)
    out.save(dst, quality=92)

if __name__ == "__main__":
    post(sys.argv[1], sys.argv[2])
