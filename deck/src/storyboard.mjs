// Generates STORYBOARD.md from the same script as the speaker notes, so the numbers
// you say out loud always match the slides.
import fs from "node:fs";
import path from "node:path";
import { script } from "./content.mjs";

const ts = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const words = (s) => s.replace(/\[[^\]]*\]/g, "").split(/\s+/).filter(Boolean).length;

export function buildStoryboard(DECK, d) {
  const sc = script(d);
  const total = sc.reduce((a, s) => a + s.dur, 0);
  let t = 0;
  const rows = sc.map((s) => {
    const start = t; t += s.dur;
    return { ...s, start, end: t };
  });
  const md = `# Measure Twice: 3-minute storyboard

Total: **${ts(total)}**. Present from \`deck/index.html\` in Chrome, fullscreen (press **F**). Navigate with **→ / Space** (forward) and **←** (back). Press **N** to show these lines on screen while you rehearse.
Numbers on slides 7 and 8 come from the metrics snapshot taken at **${d.snapshotStr}**: ${d.n} plans over ${d.nRuns} runs. Re-run \`node build.mjs\` right before you present, and this file is regenerated to match.

**Before you go on stage**
- Backend running (\`./run.sh\`). Live app open in a second Chrome window at <http://localhost:8000>, on the Stage with the "Clear the red cup…" scene loaded. Rehearse it once beforehand so the content-addressed cache replays it instantly.
- Deck open in the first window, fullscreen, on slide 1.
- App shortcuts: **R** rehearse · **L** lock · **A** act on all plans · **1–4** focus a plan · **?** help.

| # | Time | Slide | On screen |
|---|------|-------|-----------|
${rows.map((r) => `| ${r.n} | ${ts(r.start)}–${ts(r.end)} | ${r.name} | ${r.screen.replace(/\|/g, "/")} |`).join("\n")}

---

${rows.map((r) => `## ${r.n}. ${r.name} · ${ts(r.start)} → ${ts(r.end)} (${r.dur}s, about ${words(r.say)} words)

**On screen:** ${r.screen}

**Say:**
> ${r.say}

**On-stage action:** ${r.action}

**Transition line:** *${r.transition}*
`).join("\n")}
---

## 15-second X/Twitter cut

Format: 1080×1080 (or 1920×1080), muted-autoplay friendly, burned-in captions. Every source below is a real output in \`deck/assets/\` or a screen capture of the deck or the live app.

| Time | Shot | Source | Caption (burned in) |
|------|------|--------|---------------------|
| 0.0–1.5 | The scene, slow push-in | \`assets/img/scene.png\` | "Can a robot tell when its imagination is wrong?" |
| 1.5–4.0 | Four PAN 2 dreams play | left half of each pair in \`assets/video/dream_vs_reality_r_492862fa45.mp4\` (or the app's Stage during **R**) | "It dreams 8 futures in PAN 2 first" |
| 4.0–5.5 | **PREDICTIONS LOCKED** stamp slams, with the screen shake | screen-record the deck's slide 1 (or press **L** in the app) | "…and hash-locks every prediction" |
| 5.5–9.0 | Dream vs reality, plan D: the dream keeps the ball on the table, then reality: the ball rolls off. Hold on the ASK chip | crop to the bottom-right quadrant of the 2×2 video | "Plan D: the dreams disagreed, so it asked. Reality: the ball fell." |
| 9.0–12.0 | Scoreboard count-up | screen-record slide 7 | "When it commits: ${d.gated.correct}/${d.gated.total} right. Unsure? It asks." |
| 12.0–13.5 | Break montage: tower morphs, cup moves by itself | \`assets/video/break_tower.mp4\`, \`break_spont.mp4\` | "Every miss logged for IFM" |
| 13.5–15.0 | End card | slide 10 | "Measure twice. Act once." + github.com/vnmoorthy/measure-twice |

## X post

> Before a robot does something it can't undo, it should rehearse.
>
> Measure Twice dreams 8 futures in PAN 2, hash-locks its predictions, then lets physics grade them.
>
> Its dreams disagreed, so it asked a human. Good call: the ball fell.
>
> github.com/vnmoorthy/measure-twice

(259 characters, counting the link as 23 the way X does.) Attach the 15-second cut. Tag the official IFM, Reactor, FastVideo and B.E.L.L.E Community accounts, and check each handle before you post. In a reply, post the 2×2 dream-vs-reality GIF (\`docs/media/dream_vs_reality_r_492862fa45.gif\`) and the live demo link https://vnmoorthy.github.io/measure-twice/.
`;
  const out = path.join(DECK, "STORYBOARD.md");
  fs.writeFileSync(out, md);
  return out;
}
