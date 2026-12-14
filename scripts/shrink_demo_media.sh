#!/usr/bin/env bash
# Shrink static-demo media for GitHub Pages: 640px H.264 videos, 960px PNG frames. Same filenames, so JSON stays valid.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)/frontend/public/demo/media"
find "$D" -name "*.mp4" -print0 | while IFS= read -r -d '' f; do
  w=$(ffprobe -v error -select_streams v:0 -show_entries stream=width -of csv=p=0 "$f" </dev/null || echo 0)
  [ "$w" = "640" ] && continue
  ffmpeg -nostdin -loglevel error -y -i "$f" -vf "scale=640:-2" -c:v libx264 -crf 30 -preset slow -pix_fmt yuv420p -movflags +faststart -an "$f.tmp.mp4" && mv "$f.tmp.mp4" "$f"
done
python3 - "$D" <<'PY'
import sys, pathlib
from PIL import Image
for p in pathlib.Path(sys.argv[1]).rglob("*.png"):
    im = Image.open(p)
    if im.width > 960:
        im = im.convert("RGB").resize((960, round(im.height * 960 / im.width)), Image.LANCZOS)
        im.save(p, optimize=True)
PY
du -sh "$D"
