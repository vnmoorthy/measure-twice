# Measure Twice: 3-minute storyboard

Total: **3:00**. Present from `deck/index.html` in Chrome, fullscreen (press **F**). Navigate with **→ / Space** (forward) and **←** (back). Press **N** to show these lines on screen while you rehearse.
Numbers on slides 7 and 8 come from the metrics snapshot taken at **2026-12-14 00:39 UTC**: 76 plans over 19 runs. Re-run `node build.mjs` right before you present, and this file is regenerated to match.

**Before you go on stage**
- Backend running (`./run.sh`). Live app open in a second Chrome window at <http://localhost:8000>, on the Stage with the "Clear the red cup…" scene loaded. Rehearse it once beforehand so the content-addressed cache replays it instantly.
- Deck open in the first window, fullscreen, on slide 1.
- App shortcuts: **R** rehearse · **L** lock · **A** act on all plans · **1–4** focus a plan · **?** help.

| # | Time | Slide | On screen |
|---|------|-------|-----------|
| 1 | 0:00–0:12 | Title | Title: Simulate twice. Act once. Two PAN 2 dreams appear, the PREDICTIONS LOCKED stamp slams down, then the two physics realities appear under it. |
| 2 | 0:12–0:32 | The problem | Three cards for irreversible actions (robots, labs, homes). PAN 2's own benchmark counts up: 75% of steps, 34% of full plans. |
| 3 | 0:32–0:55 | The idea | The six-step loop builds left to right: Imagine, Judge, Gate, LOCK, Referee, Ledger. A pulse runs along it. |
| 4 | 0:55–1:34 | Live demo moment | Dream-vs-reality 2x2 video from run r_492862fa45, plus live app. Plan D is called out: PAN 2 imagined the cup clipping the blue ball; in reality the ball rolled off the table. |
| 5 | 1:34–1:54 | Architecture | The architecture diagram, with a pulse running from Scene through FastPAN2, Gate, LOCK, Referee and Ledger to the Break Report. Five engineering callouts underneath. |
| 6 | 1:54–2:09 | Why PAN 2 | Raw, unedited PAN 2 clip on loop. A real compiled caption where only the action line is highlighted. Three reasons on the left. |
| 7 | 2:09–2:32 | Results | Live scoreboard from the 2026-12-14 00:39 UTC snapshot: 76 graded plans across 19 runs, with Wilson 95% intervals. PAN 2 + judge, gated (committed plans) 28/41, Photo-only VLM (committed plans) 35/41, PAN 2 + judge, one dream 44/76, Photo-only VLM 63/76, Always say GO 65/76, Majority class 65/76. Tiles on the right for coverage, judge validity and selection. |
| 8 | 2:32–2:45 | Where PAN 2 breaks | Four real failure clips loop: approach-side drift, block tower morphing, spontaneous motion, contact chain. Break counts by type (84 flagged dreams). |
| 9 | 2:45–2:55 | Impact & what's next | Who uses it (robot teams, sim-to-real eval, IFM red-teaming), the roadmap, and the SDK one-liner. |
| 10 | 2:55–3:00 | Close | Measure twice. Act once. Repo and live demo URLs, plus the stack. |

---

## 1. Title · 0:00 → 0:12 (12s, about 32 words)

**On screen:** Title: Simulate twice. Act once. Two PAN 2 dreams appear, the PREDICTIONS LOCKED stamp slams down, then the two physics realities appear under it.

**Say:**
> Before a robot does something it can't undo, it should ask one question: what happens if I do this? Measure Twice asks PAN 2. Then it checks whether PAN 2 was right.

**On-stage action:** Stand still and let the stamp land (about 1.5 s) before you speak the second sentence.

**Transition line:** *And that question matters most when you can't take the action back.*

## 2. The problem · 0:12 → 0:32 (20s, about 54 words)

**On screen:** Three cards for irreversible actions (robots, labs, homes). PAN 2's own benchmark counts up: 75% of steps, 34% of full plans.

**Say:**
> Robots, labs, homes: the costly mistakes are the ones you can't undo. IFM built PAN 2 for planning, not pretty video. But by IFM's own numbers, PAN 2 gets 75% of plan steps right, and only 34% of full plans. So the question isn't whether it can dream. It's when to trust the dream.

**On-stage action:** Point at the 34% as it lands.

**Transition line:** *Here's how we find out, on every single decision.*

## 3. The idea · 0:32 → 0:55 (23s, about 53 words)

**On screen:** The six-step loop builds left to right: Imagine, Judge, Gate, LOCK, Referee, Ledger. A pulse runs along it.

**Say:**
> Claude proposes four different plans. FastPAN2 dreams each one twice: eight futures. A blind judge from another model family watches the dreams without seeing the plan. The gate says GO, BLOCK, or, when the dreams disagree, ASK. Then every prediction is hash-locked before anything moves, and a physics referee runs all four plans.

**On-stage action:** Tap each node as you name it. Pause on LOCK.

**Transition line:** *Let me show you a real run.*

## 4. Live demo moment · 0:55 → 1:34 (39s, about 90 words)

**On screen:** Dream-vs-reality 2x2 video from run r_492862fa45, plus live app. Plan D is called out: PAN 2 imagined the cup clipping the blue ball; in reality the ball rolled off the table.

**Say:**
> This is a real run. [switch to the app] Four plans stream in from FastPAN2. This scene was rehearsed, so it replays instantly from our cache. [L] Predictions locked. [A] Now physics runs all four. [back to the deck] Plans A and C were GO, and reality passed both. Now look at plan D. PAN 2 imagined the cup clipping the blue ball, but its two dreams disagreed about what happened next. So the gate didn't commit. It asked. In reality, the ball rolled right off the table. That's the point: it knew when not to trust its own dream.

**On-stage action:** Cmd-Tab to the live app (http://localhost:8000). Press R (rehearse, cached), then L (lock: the stamp slams), then A (act: all four realities). Don't wait for the reality renders: Cmd-Tab back to the deck and narrate over the video. If the app or Wi-Fi fails, stay on this slide. The video is the same run.

**Transition line:** *What makes this honest is how it's built.*

## 5. Architecture · 1:34 → 1:54 (20s, about 46 words)

**On screen:** The architecture diagram, with a pulse running from Scene through FastPAN2, Gate, LOCK, Referee and Ledger to the Break Report. Five engineering callouts underneath.

**Say:**
> One ActionSpec compiles into both the PAN 2 caption and the robot's trajectory, so PAN 2 dreams the exact action that runs. Captions are outcome-free (a linter bans words like "falls") and schema-checked. A token bucket and a content-addressed cache keep us inside Reactor's rate limit.

**On-stage action:** Follow the pulse with your hand as it turns the corner at LOCK.

**Transition line:** *And this only works because of what PAN 2 is.*

## 6. Why PAN 2 · 1:54 → 2:09 (15s, about 36 words)

**On screen:** Raw, unedited PAN 2 clip on loop. A real compiled caption where only the action line is highlighted. Three reasons on the left.

**Say:**
> Why PAN 2? Timed, structured captions let us freeze the scene and change only the action: a controlled experiment. First-frame conditioning starts every dream from the real scene. And FastPAN2 makes eight futures per decision affordable.

**On-stage action:** Gesture to the highlighted action line: that's the only line that changes between plans.

**Transition line:** *So, does it work? Here's the live scoreboard.*

## 7. Results · 2:09 → 2:32 (23s, about 82 words)

**On screen:** Live scoreboard from the 2026-12-14 00:39 UTC snapshot: 76 graded plans across 19 runs, with Wilson 95% intervals. PAN 2 + judge, gated (committed plans) 28/41, Photo-only VLM (committed plans) 35/41, PAN 2 + judge, one dream 44/76, Photo-only VLM 63/76, Always say GO 65/76, Majority class 65/76. Tiles on the right for coverage, judge validity and selection.

**Say:**
> Small n, so we show counts. 11 of these plans really broke the rule. The PAN 2 gate let 2 of them through: it blocked 4 and asked a human on 5. Photo-only would have let 6 through. When PAN 2 says GO, reality agrees 24 of 26. The price: it's cautious. It asks on 46 percent of plans, and on raw accuracy it trails the baselines. A brake, not yet a predictor. And the judge matches exact physics 72 of 76.

**On-stage action:** Don't oversell. Say "small n" out loud. Judges respect it.

**Transition line:** *And because we grade everything, we know exactly where PAN 2 breaks.*

## 8. Where PAN 2 breaks · 2:32 → 2:45 (13s, about 33 words)

**On screen:** Four real failure clips loop: approach-side drift, block tower morphing, spontaneous motion, contact chain. Break counts by type (84 flagged dreams).

**Say:**
> 84 flagged dreams so far: towers that morph, cups that move on their own, pushes from the wrong side. Every one is logged with its clip. It's an open evaluation set for IFM.

**On-stage action:** Look at the IFM judges on "open evaluation set".

**Transition line:** *So who needs this?*

## 9. Impact & what's next · 2:45 → 2:55 (10s, about 28 words)

**On screen:** Who uses it (robot teams, sim-to-real eval, IFM red-teaming), the roadmap, and the SDK one-liner.

**Say:**
> It's a preflight check for anything you can't undo, for robot teams, for sim-to-real, and for IFM's own red-teaming. Next up: a real SO-100 arm, and closed-loop replanning.

**On-stage action:** None. Keep the pace up.

**Transition line:** *(No transition line. Go straight to the close.)*

## 10. Close · 2:55 → 3:00 (5s, about 11 words)

**On screen:** Measure twice. Act once. Repo and live demo URLs, plus the stack.

**Say:**
> Measure twice. Act once. It's open source. Try the live demo.

**On-stage action:** Stop talking. Leave this slide up for Q&A.

**Transition line:** *(End.)*

---

## 15-second X/Twitter cut

Format: 1080×1080 (or 1920×1080), muted-autoplay friendly, burned-in captions. Every source below is a real output in `deck/assets/` or a screen capture of the deck or the live app.

| Time | Shot | Source | Caption (burned in) |
|------|------|--------|---------------------|
| 0.0–1.5 | The scene, slow push-in | `assets/img/scene.png` | "Can a robot tell when its imagination is wrong?" |
| 1.5–4.0 | Four PAN 2 dreams play | left half of each pair in `assets/video/dream_vs_reality_r_492862fa45.mp4` (or the app's Stage during **R**) | "It dreams 8 futures in PAN 2 first" |
| 4.0–5.5 | **PREDICTIONS LOCKED** stamp slams, with the screen shake | screen-record the deck's slide 1 (or press **L** in the app) | "…and hash-locks every prediction" |
| 5.5–9.0 | Dream vs reality, plan D: the dream keeps the ball on the table, then reality: the ball rolls off. Hold on the ASK chip | crop to the bottom-right quadrant of the 2×2 video | "Plan D: the dreams disagreed, so it asked. Reality: the ball fell." |
| 9.0–12.0 | Scoreboard count-up | screen-record slide 7 | "When it commits: 28/41 right. Unsure? It asks." |
| 12.0–13.5 | Break montage: tower morphs, cup moves by itself | `assets/video/break_tower.mp4`, `break_spont.mp4` | "Every miss logged for IFM" |
| 13.5–15.0 | End card | slide 10 | "Measure twice. Act once." + github.com/vnmoorthy/measure-twice |

## X post

> Before a robot does something it can't undo, it should rehearse.
>
> Measure Twice dreams 8 futures in PAN 2, hash-locks its predictions, then lets physics grade them.
>
> Its dreams disagreed, so it asked a human. Good call: the ball fell.
>
> github.com/vnmoorthy/measure-twice

(259 characters, counting the link as 23 the way X does.) Attach the 15-second cut. Tag the official IFM, Reactor, FastVideo and B.E.L.L.E Community accounts, and check each handle before you post. In a reply, post the 2×2 dream-vs-reality GIF (`docs/media/dream_vs_reality_r_492862fa45.gif`) and the live demo link https://vnmoorthy.github.io/measure-twice/.
