<div align="center">

<img src="docs/brand/banner.png" alt="Measure Twice — a robot that imagines every move in PAN 2, hash-locks its predictions, and lets physics grade its imagination" width="100%"/>

<br/>

[![Live demo](https://img.shields.io/badge/▶_live_demo-GitHub_Pages-FF5A1F?style=for-the-badge&labelColor=0b0d10)](https://vnmoorthy.github.io/measure-twice/)
[![Deck](https://img.shields.io/badge/◆_10--slide_deck-motion_HTML-5CE1FF?style=for-the-badge&labelColor=0b0d10)](https://vnmoorthy.github.io/measure-twice/deck/)
[![PAN 2](https://img.shields.io/badge/world_model-PAN_2_·_FastPAN2-eaf6ff?style=for-the-badge&labelColor=0b0d10)](https://ifm.ai/pan/)
[![License](https://img.shields.io/badge/license-Apache_2.0-22C55E?style=for-the-badge&labelColor=0b0d10)](LICENSE)

### Before a robot does something it can't undo, it should ask: *what happens if I do this?*
**Measure Twice asks IFM's PAN 2 world model — then checks whether PAN 2 was right.**

| 🔮 **8** imagined futures per decision | 🔒 **100%** of predictions hash‑locked before acting | 🛡️ **2 / 11** real failures let through *(photo‑only: 6 / 11)* | ⚖️ **98%** judge agreement with exact physics |
|:---:|:---:|:---:|:---:|

[**Live demo**](https://vnmoorthy.github.io/measure-twice/) · [**How it works**](#how-it-works) · [**Results**](#results) · [**Where PAN 2 breaks**](#where-pan-2-breaks) · [**Quickstart**](#quickstart) · [**Deck**](https://vnmoorthy.github.io/measure-twice/deck/) · [**Storyboard**](deck/STORYBOARD.md)

</div>

---

<p align="center"><img src="docs/media/dream_vs_reality_r_492862fa45.gif" alt="Four imagined futures from PAN 2 beside four physics-referee realities" width="100%"/></p>
<p align="center"><sub>Real output, not a mock-up. Left of each pair: PAN 2's imagined future. Right: the MuJoCo referee executing the exact same action. Predictions were hash-locked before the referee ran. In plan D, PAN 2 imagined the cup clipping the blue ball — and in reality the ball rolled off the table.</sub></p>

<table>
<tr>
<td width="50%"><img src="docs/screens/stage.png" alt="Stage: four plans, PAN 2 dream beside physics reality, verdicts and reality stamps"/><br/><sub><b>Stage</b> — 4 plans × 2 FastPAN2 futures, blind-judged and gated; after LOCK the referee runs all four and stamps each prediction.</sub></td>
<td width="50%"><img src="docs/screens/ledger.png" alt="Ledger: predictor accuracy with Wilson intervals, coverage, consensus, judge validity"/><br/><sub><b>Ledger</b> — every predictor scored on the same plans, Wilson intervals, coverage, seed consensus, judge validity, hash-chain check.</sub></td>
</tr>
</table>

## Why

IFM built PAN 2 on a thesis: **world models exist for purposeful reasoning — simulate, then act** — not for pretty video. Their own numbers show the gap that thesis has to cross: PAN 2 nails 75% of individual plan steps but only **34% of full multi-step plans**, and IFM explicitly asks builders to *"test PAN 2, understand its limits, and build on it."*

Every robot that touches the real world faces the same question before an **irreversible action**: *what happens if I do this?* Measure Twice turns PAN 2 into the answer — and, crucially, **keeps score of whether the answer was right.**

- 🧠 **Imagine** — Claude proposes 4 physically distinct plans; each becomes a structured PAN 2 caption; FastPAN2 dreams 2 futures per plan (8 clips per decision).
- ⚖️ **Judge** — a blind GPT‑6.3‑astra judge, from a *different model family* than the planner, reads each imagined future without ever seeing the caption or the goal.
- 🚦 **Gate** — seeds agree and the rule holds → **GO**; agree and it fails → **BLOCK**; disagree or the push never happened → **ASK** a human.
- 🔒 **Lock** — every prediction is written to a sha256 hash chain **before** anything moves. `/act` returns `409` until it is locked.
- 🎯 **Referee** — MuJoCo executes **all four** plans (counterfactual grading), Blender renders reality, and each prediction gets a ✓ or ✗.
- 📒 **Ledger** — accuracy with Wilson intervals vs. a photo‑only VLM baseline, majority class and random; seed‑consensus reliability; judge validity; and a gallery of exactly where PAN 2 breaks.

## How it works

<p align="center"><img src="docs/architecture.svg" alt="Measure Twice architecture" width="100%"/></p>

### One ActionSpec, two renderings

```python
ActionSpec(target="cup", approach="left", distance="medium", speed="gentle")
```

compiles **deterministically** into both

1. the **PAN 2 structured caption** the model dreams (timed `events`, `contained_actions` that start with subject IDs, `static` camera, a frozen per‑scene block so plans differ *only* in the action), and
2. the **robot trajectory** the referee executes (pre‑push pose → push → retract, in metres).

The dream is of the exact action that runs. Every prediction is falsifiable.

### Outcome‑free captions

A caption that says "the cup falls" isn't a prediction — it's an instruction. The compiler describes **only the action**, and a linter rejects 30+ outcome words (`fall`, `tip`, `topple`, `spill`, `off the table`, …). Every caption also validates against PAN 2's schema (7 keys in order, contiguous event ranges, legal camera tags, ≤200‑word frame description). Both badges are visible in the UI.

### Pre‑push pose

The first live tests showed PAN 2 often ignores *which side* an approach comes from when the paddle has to travel across the table. So the robot first moves to a **contact‑free pre‑push pose** (rendered as a per‑plan first frame), and PAN 2 imagines only the contact‑rich part — exactly what a real manipulator would do.

### The referee is an instrument, not "the world"

MuJoCo gives exact final states in <0.2 s per plan, so we can grade **every** plan — including the ones we didn't choose — and run a **±5% reality distribution** (friction, mass, pose jitter) to ask whether PAN 2's seed disagreement tracks genuine physical uncertainty. For real‑world trials, the **webcam mode** turns a phone photo into a scene, a human performs the push with a ruler, and records the truth with one click.

### Engineering details

| Concern | What we did |
|---|---|
| Reactor rate limit (10/min, burst 3) | Process‑wide token bucket (cap 3, 6.5 s refill), live requests pre‑empt batch, `Retry-After` honoured with jitter, seed‑major scheduling so every plan gets a provisional verdict early |
| Cost & stage reliability | Content‑addressed cache keyed on `sha256(model, first frame, caption, seed, seconds, mode)` — rehearsed demos replay instantly; one automatic retry on transient errors |
| Determinism | Fixed seeds `[11, 23]`, raw `prompt_mode` (no rewriter drift), frozen scene block |
| Tamper evidence | `hash = sha256(prev_hash ‖ canonical_json(predictions))`; `GET /api/ledger` re‑verifies the whole chain |
| Judge validity | The same blind judge also watches every **referee** clip; its verdicts are scored against exact physics |
| Graceful degradation | Planner falls back to templates, cached rollouts serve offline (`MT_MODE=replay`), UI ships a static demo mode |

## Results

<!-- RESULTS:START -->
**The safety result.** Of the **11 plans that really broke the human's rule**, the PAN 2 gate let **2** through (blocked 4, asked a human on 5); the photo‑only check would have let **6** through. When PAN 2 says GO, reality agrees 24/26 (photo‑only: 58/64).

**The price, stated plainly.** The gate asks a human on 46% of plans and makes 11 false BLOCKs; on raw pass/fail accuracy PAN 2 + judge is *below* the photo‑only baseline and the always‑GO base rate. PAN 2 is a conservative oracle here — useful as a brake, not yet as a predictor.

Measured from the hash‑chained ledger: **19 locked runs, 76 plans graded by the referee** (chain verified: ✅). Each row answers *"will this plan satisfy the human's rule?"* for the same plans.

| Predictor | Correct / total | Accuracy | 95% Wilson CI |
|---|---:|---:|---:|
| PAN 2 + judge · gated (committed plans) | 28 / 41 | **68%** | 53% – 80% |
| Photo-only VLM · same committed plans | 35 / 41 | **85%** | 72% – 93% |
| PAN 2 + judge · 1 seed (all plans) | 44 / 76 | **58%** | 47% – 68% |
| Photo-only VLM (all plans) | 63 / 76 | **83%** | 73% – 90% |
| Always GO (all plans) | 65 / 76 | **86%** | 76% – 92% |
| Majority class · oracle (all plans) | 65 / 76 | **86%** | 76% – 92% |

- **Committed predictions (GO/BLOCK) confusion:** TP 24 · FP 2 · TN 4 · FN 11.
- **Seed consensus:** when PAN 2's two seeds agree, seed‑1 is right 35/60; when they disagree, 9/16 — at this n, seed agreement does **not** yet separate right from wrong; the gate's value comes from abstaining, not from consensus confidence.
- **Plan selection:** the gate's chosen plan satisfied the rule in reality 9/9 times (photo‑only pick: 18/19; random pick expectation: 86%).
- **Confidently wrong** (both seeds agreed, reality disagreed): 13.
- **Judge validity** (same blind judge on referee clips vs exact physics): 72/76.
- **Break Report:** 11 confidently wrong, 26 physics break, 38 skipped action, 9 wrong outcome.

<sub>Small n is reported as small n. Regenerate with `python3 scripts/update_readme.py` after more trials.</sub>
<!-- RESULTS:END -->

## Where PAN 2 breaks

Measured on the scenes above, PAN 2 (via FastPAN2) is **impressively faithful to the scene** — it preserves the Blender look, the arm, lighting and object identity — and the failures are specific and reproducible:

- **Approach side drift** — when the paddle must travel to the far side of an object, PAN 2 often approaches from the nearer side instead. *(Mitigated by the pre‑push pose.)*
- **Block towers** — blocks appear, vanish or change colour during a collapse; the judge flags `physics_break` and the gate refuses to commit.
- **Spontaneous motion** — occasionally the target moves with no visible contact.
- **Contact chains** — a pushed object clipping a neighbour (cup → ball) is imagined surprisingly often; whether the neighbour then leaves the table is where predictions diverge.

- **Systematic gentleness (measured).** Across 568 object‑field checks on 18 runs, PAN 2's futures *under*-imagine dramatic outcomes relative to the rigid‑body referee: the target leaving the table was missed 52×, toppling 37×, and 23× the target barely moved at all. 11 of 13 committed errors are false BLOCKs. Caveat: a rigid‑body engine can fling objects harder than reality — the webcam mode exists to settle which side is right.

Every one of these is logged with its clip in the **Break Report** (`GET /api/breaks`) — a ready‑made evaluation set for IFM.

## Quickstart

**Requirements:** macOS/Linux, Python 3.12 + [uv](https://docs.astral.sh/uv/), Node 20+ + pnpm, [Blender 4.2+](https://www.blender.org/) (headless), ffmpeg, and API keys for Reactor (FastPAN2), Anthropic and OpenAI.

```bash
git clone https://github.com/vnmoorthy/measure-twice && cd measure-twice
cp .env.example .env        # add REACTOR_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY
./run.sh                    # builds the UI and serves everything on http://localhost:8000
```

Development (hot reload):

```bash
cd backend && uv run uvicorn app.api:app --reload --port 8000
cd frontend && pnpm dev     # http://localhost:5173 (proxies /api and /media)
```

Headless end‑to‑end check and batch evaluation:

```bash
python3 scripts/e2e.py edge-of-glory          # scene → rehearse → lock → act → score
python3 scripts/batch_eval.py --n 12 --presets # fills the ledger with procedurally generated trials
python3 scripts/make_media.py <run_id>         # dream-vs-reality video/GIF from any scored run
```

Python SDK:

```python
from sdk.measure_twice import MeasureTwice
mt = MeasureTwice()
r = mt.rehearse(layout, "Clear the red cup without knocking anything off the table")
print(r.verdicts)                     # {'A': 'GO', 'B': 'BLOCK', 'C': 'ASK', 'D': 'GO'}
mt.lock(r.run_id); print(mt.act(r.run_id)["summary"])
```

## Demo walkthrough (10 minutes)

1. **Arrange** — drag objects on the top‑down twin editor (or let a judge do it), hit *Render scene*.
2. **Rule** — type an objective in plain English; watch it compile into a predicate.
3. **Rehearse** — 4 plans × 2 seeds stream in from FastPAN2; the token bucket and latency are on screen.
4. **Gate** — GO / BLOCK / ASK chips land; open any plan's PAN 2 caption (outcome‑free ✓, schema ✓).
5. **Lock** — `PREDICTIONS LOCKED · sha256 …` slams across the board.
6. **Run all four realities** — the referee executes every plan; dream and reality play side by side; ✓/✗ stamps land.
7. **Ledger** — the running scoreboard vs. the photo‑only baseline, consensus reliability, judge validity.
8. **Break Report** — the specific ways PAN 2 was wrong today.

## API

FastAPI with Server‑Sent Events. Full contract: [`docs/API.md`](docs/API.md).

| | |
|---|---|
| `POST /api/scenes` | layout → Blender first frame |
| `POST /api/scenes/photo` | webcam still → scene (objects detected by Claude) |
| `POST /api/runs` | objective (or one Preflight `command`) → run |
| `GET /api/runs/{id}/events` | SSE: plans, rollouts, verdicts, lock, referee, score |
| `POST /api/runs/{id}/lock` | hash‑lock predictions |
| `POST /api/runs/{id}/act` | `409` unless locked; referee executes plans |
| `GET /api/ledger` · `/api/metrics` · `/api/breaks` | the scoreboard |

## Project structure

```
backend/app/
  core/          ActionSpec → trajectory + caption events (one spec, two renderings)
  reasoner/      Claude planner, caption compiler + linter + schema validator, predicate DSL, GPT judge
  worldmodel/    Reactor FastPAN2 client, token bucket, content-addressed cache
  twin/          MuJoCo referee, Blender renderer (headless), render/encode helpers
  runner.py      plan → imagine → judge → gate → lock → act → score
  ledger.py      SQLite hash chain + metrics (Wilson CIs, consensus, judge validity)
  api.py         REST + SSE, serves media and the built UI
frontend/        React + TypeScript + Tailwind + framer-motion (live and static-demo modes)
scripts/         e2e, batch evaluation, media builder
sdk/             tiny Python client
deck/            10-slide pitch deck (PowerPoint + motion HTML)
docs/            architecture, API contract, media
```

## Honest limitations

- The referee is a rigid‑body engine; it is a calibrated instrument, not reality. Webcam mode exists for real‑world trials.
- Actions are single pushes (target · side · distance bin · speed). No grasping, no multi‑step plans — by design, to stay out of PAN 2's 34% full‑plan regime.
- The judge is a VLM; we report its measured agreement with exact physics rather than assume it.
- Small n is reported as small n — counts and intervals, never bare percentages.

## Roadmap

- Real SO‑100 arm actuator (same ActionSpec → joint trajectory).
- Closed‑loop replanning: feed `last_frame.png` back as the next first frame.
- Reactor real‑time serving for interactive "scrub the future" previews.
- Publish the Break Report as an open PAN 2 evaluation set.

## FAQ

**Is the referee "reality"?** No — it's a calibrated instrument (MuJoCo rigid-body physics with exact state). It lets us grade *every* plan, including the ones we refused, hundreds of times. Real-world trials run through the webcam mode with a human actuator; disagreements between PAN 2, the referee and real life are the interesting data.

**Doesn't the caption just tell PAN 2 what happens?** No. Captions describe only the action; a linter rejects outcome words across every field, and every caption is validated against PAN 2's schema.

**Why two seeds?** Cheap uncertainty: if two imagined futures disagree, the gate abstains (ASK) instead of guessing.

**Can I run it without API keys?** Yes — `pnpm dev:demo` (or the [live demo](https://vnmoorthy.github.io/measure-twice/)) replays real recorded runs through the full UI.

**Why is PAN 2 below the photo-only baseline on raw accuracy?** Because its futures are systematically gentler than the rigid-body referee (see *Where PAN 2 breaks*). We report it instead of hiding it — that's the point of hash-locking predictions.

## Contributing

PRs welcome — read [CONTRIBUTING.md](CONTRIBUTING.md). Found a case where PAN 2's imagination diverges from physics? Open a [**break report**](https://github.com/vnmoorthy/measure-twice/issues/new?template=break_report.md). If this project made you think about world models differently, **⭐ star the repo** — it helps others find it.

## Acknowledgements

Built in a day for the **IFM PAN 2 World Model Build Day** (San Francisco). Thanks to IFM for open‑weights PAN 2 / FastPAN2, the FastVideo team, Reactor for serving, and B.E.L.L.E Community for hosting.

<sub>Licensed under Apache 2.0. Not affiliated with or endorsed by IFM, Reactor, Anthropic or OpenAI.</sub>
