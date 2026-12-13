// Copies the genuine project media into deck/assets/ and extracts poster frames.
// Every image and clip here is a real output of the system (PAN 2 / FastPAN2 dreams,
// MuJoCo + Blender realities, the docs renders). Nothing is mocked.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const BREAK_EXAMPLES = [
  {
    key: "approach", title: "Approach-side drift", run: "r_61a7f7f961", plan: "A", seed: 11,
    cache: "b15966f16e7628118984e35f", t: 2.4, type: "skipped_action",
    note: "Told to push from the right. PAN 2 came in from the left.",
  },
  {
    key: "tower", title: "Block tower morphs", run: "r_415cb1e7c4", plan: "B", seed: 11,
    cache: "472b99295bc55f19d3fe7f05", t: 2.0, type: "physics_break",
    note: "Six blocks fall. Four arrive. Blocks vanish mid-collapse.",
  },
  {
    key: "spont", title: "Spontaneous motion", run: "r_61a7f7f961", plan: "A", seed: 23,
    cache: "0c993715a377fa7206733251", t: 2.6, type: "physics_break",
    note: "The paddle never touches the cup. The cup tips anyway.",
  },
  {
    key: "chain", title: "Contact chain", run: "r_492862fa45", plan: "D", seed: 11,
    cache: "f586bc05455fb8a6ab44d4d7", t: 2.4, type: "wrong_outcome",
    note: "Cup clips the ball; the dream keeps it on the table. In reality it rolled off.",
  },
];

const exists = (p) => fs.existsSync(p);

function copy(src, dst) {
  if (!exists(src)) {
    if (exists(dst)) return; // already vendored (e.g. backend cache not present in a fresh clone)
    throw new Error(`missing asset source: ${src}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const s = fs.statSync(src);
  if (exists(dst) && fs.statSync(dst).size === s.size) return;
  fs.copyFileSync(src, dst);
}

function frame(video, t, out, width) {
  if (exists(out) && fs.statSync(out).mtimeMs >= fs.statSync(video).mtimeMs) return;
  const vf = width ? ["-vf", `scale=${width}:-2`] : [];
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", video, "-frames:v", "1", ...vf, out]);
}

export function prepareAssets(DECK) {
  const ROOT = path.resolve(DECK, "..");
  const DOCS = path.join(ROOT, "docs");
  const CACHE = path.join(ROOT, "backend", "data", "cache");
  const A = path.join(DECK, "assets");
  const img = (f) => path.join(A, "img", f);
  const vid = (f) => path.join(A, "video", f);
  const pst = (f) => path.join(A, "poster", f);
  for (const d of ["img", "video", "poster"]) fs.mkdirSync(path.join(A, d), { recursive: true });

  copy(path.join(DOCS, "hero.png"), img("hero.png"));
  copy(path.join(DOCS, "architecture.png"), img("architecture.png"));
  copy(path.join(DOCS, "architecture.svg"), img("architecture.svg"));
  copy(path.join(DOCS, "hero", "scene.png"), img("scene.png"));
  for (const k of ["A", "B", "C", "D"]) {
    copy(path.join(DOCS, "hero", `dream_${k}.jpg`), img(`dream_${k}.jpg`));
    copy(path.join(DOCS, "hero", `real_${k}.jpg`), img(`real_${k}.jpg`));
  }
  copy(path.join(DOCS, "media", "dream_vs_reality_r_492862fa45.mp4"), vid("dream_vs_reality_r_492862fa45.mp4"));
  copy(path.join(DOCS, "media", "dream_vs_reality_r_492862fa45.png"), pst("dream_vs_reality_r_492862fa45.png"));
  copy(path.join(DOCS, "sample_pan2.mp4"), vid("sample_pan2.mp4"));
  frame(vid("sample_pan2.mp4"), 2.7, pst("sample_pan2.png"));
  frame(vid("sample_pan2.mp4"), 2.7, pst("sample_pan2.jpg"));
  // A web-weight poster for the 2x2 grid (the PNG stays as the PowerPoint cover).
  frame(vid("dream_vs_reality_r_492862fa45.mp4"), 4.9, pst("dream_vs_reality_r_492862fa45.jpg"));

  for (const b of BREAK_EXAMPLES) {
    copy(path.join(CACHE, b.cache, "output.mp4"), vid(`break_${b.key}.mp4`));
    frame(vid(`break_${b.key}.mp4`), b.t, pst(`break_${b.key}.png`), 832);
    frame(vid(`break_${b.key}.mp4`), b.t, pst(`break_${b.key}.jpg`), 832);
  }
  return A;
}
