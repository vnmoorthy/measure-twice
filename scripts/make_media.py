#!/usr/bin/env python3
"""Build README/deck media from a REAL scored run: a 2x2 'dream vs reality' video, a GIF, and stills.

usage: python3 scripts/make_media.py <run_id> [--out docs/media] [--base http://localhost:8000]
Each quadrant = one plan: PAN 2's imagined future (left) beside the MuJoCo referee's reality (right),
labelled with the locked verdict and whether reality agreed.
"""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "backend" / "data"
args = [a for a in sys.argv[1:] if not a.startswith("--")]
RID = args[0]
OUT = Path(next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--out=")), ROOT / "docs" / "media"))
BASE = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--base=")), "http://localhost:8000")
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
OUT.mkdir(parents=True, exist_ok=True)

run = json.loads(urllib.request.urlopen(f"{BASE}/api/runs/{RID}").read())
W, H = 640, 360  # each half


def local(url):
    return str(DATA / url.removeprefix("/media/"))


def esc(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace(",", "\\,")


from PIL import Image, ImageDraw, ImageFont


def font(sz):
    return ImageFont.truetype(FONT, sz)


def hexc(c):
    return "#" + c[2:] if c.startswith("0x") else c


def overlay_tile(path, label, verdict, vcol, rtxt, mark, rcol):
    im = Image.new("RGBA", (W * 2, H + 40), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W * 2, 40], fill=(11, 13, 16, 255))
    d.text((14, 9), label, font=font(20), fill="#E4E4E7")
    for x0 in (0, W):
        d.rectangle([x0, 40, x0 + W, 84], fill=(0, 0, 0, 140))
    d.text((14, 51), "DREAM · PAN 2", font=font(20), fill="#FF5A1F")
    tw = d.textlength(verdict, font=font(22))
    d.text((W - tw - 14, 50), verdict, font=font(22), fill=hexc(vcol))
    d.text((W + 14, 51), rtxt, font=font(20), fill="white")
    uf = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Unicode.ttf", 21)
    tw = d.textlength(mark, font=uf)
    d.text((2 * W - tw - 14, 50), mark, font=uf, fill=hexc(rcol))
    d.line([(W, 40), (W, H + 40)], fill=(7, 8, 10, 255), width=3)
    im.save(path)


def overlay_grid(path, w, title, score):
    im = Image.new("RGBA", (w, 110), (7, 8, 10, 255))
    d = ImageDraw.Draw(im)
    d.text((28, 18), "MEASURE TWICE", font=font(34), fill="#FF5A1F")
    d.text((28, 66), title, font=font(22), fill="white")
    tw = d.textlength(score, font=font(20))
    d.text((w - tw - 28, 28), score, font=font(20), fill="#A1A1AA")
    im.save(path)


tiles = []
for p in run["plans"][:4]:
    ro = next((r for r in p["rollouts"] if r.get("video_url")), None)
    ref = p.get("referee") or {}
    if not ro or not ref.get("video_url"):
        continue
    verdict = p.get("verdict") or "?"
    correct = ref.get("correct")
    vcol = {"GO": "0x22C55E", "BLOCK": "0xEF4444", "ASK": "0xF59E0B"}.get(verdict, "white")
    rtxt = "REALITY  PASS" if ref.get("passes") else "REALITY  FAIL"
    mark = "  ✓ predicted" if correct else ("  ✗ missed" if correct is False else "  (abstained)")
    rcol = "0x22C55E" if correct else ("0xEF4444" if correct is False else "0xA1A1AA")
    tile = OUT / f"_tile_{p['plan_id']}.mp4"
    label = esc(f"{p['plan_id']}  {p['label']}")
    ov = OUT / f"_ov_{p['plan_id']}.png"
    overlay_tile(ov, f"{p['plan_id']}  {p['label']}", verdict, vcol, rtxt, mark.strip(), rcol)
    fc = (
        f"[0:v]scale={W}:{H},fps=24,setpts=PTS-STARTPTS,trim=duration=5[a];"
        f"[1:v]scale={W}:{H},fps=24,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=5,trim=duration=5[b];"
        f"[a][b]hstack=inputs=2,pad=iw:ih+40:0:40:color=0x0b0d10[s];[s][2:v]overlay=0:0[v]"
    )
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", local(ro["video_url"]), "-i", local(ref["video_url"]), "-i", str(ov),
                    "-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "21", str(tile)], check=True)
    tiles.append(tile)
    ov.unlink(missing_ok=True)

if not tiles:
    sys.exit("run has no scored plans with clips")
while len(tiles) < 4:
    tiles.append(tiles[-1])
grid = OUT / f"dream_vs_reality_{RID}.mp4"
summary = run.get("summary") or {}
title = esc(f"Objective: {run['objective']}")
score = esc(f"Predictions locked {run['lock']['hash'][:12]}…   ·   reality agreed {summary.get('correct', '?')}/{summary.get('total', '?')}")
gov = OUT / "_ov_grid.png"
overlay_grid(gov, W * 4, f"Objective: {run['objective']}", f"Predictions locked {run['lock']['hash'][:12]}…  ·  reality agreed {summary.get('correct', '?')}/{summary.get('total', '?')}")
fc = ("[0:v][1:v][2:v][3:v]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0[g];"
      "[g]pad=iw:ih+110:0:110:color=0x07080a[p];[p][4:v]overlay=0:0[v]")
cmd = ["ffmpeg", "-loglevel", "error", "-y"]
for t in tiles[:4]:
    cmd += ["-i", str(t)]
cmd += ["-i", str(gov)]
subprocess.run(cmd + ["-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", str(grid)], check=True)
gif = OUT / f"dream_vs_reality_{RID}.gif"
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(grid), "-vf",
                "fps=10,scale=1280:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4", str(gif)], check=True)
still = OUT / f"dream_vs_reality_{RID}.png"
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", "4.2", "-i", str(grid), "-frames:v", "1", str(still)], check=True)
gov.unlink(missing_ok=True)
for t in set(tiles):
    t.unlink(missing_ok=True)
print(grid, gif, still, sep="\n")
