# Measure Twice — Architecture (v0 contract)

> Simulate twice, act once. An agent that rehearses every physical action in PAN 2, locks its predictions, acts, and keeps a public ledger of whether its imagination was right.

## Loop

```
Scene (layout JSON or camera photo)
  └─► PERCEIVE: first frame (Blender twin render | webcam still | uploaded photo)
        └─► REASON (Claude Opus 5.5, "conceptual reasoner")
              • scene block: video_style, lighting, perspective_view, subjects_lifecycle, init_frame_visual_description (frozen per scene)
              • propose 4 diverse ActionSpecs for the goal
              • compile the human rule ("don't knock anything off") → predicate over Outcome schema
        └─► CAPTION COMPILER (deterministic): ActionSpec → PAN 2 events/contained_actions/camera(static); linter bans outcome words
        └─► IMAGINE (FastPAN2 via Reactor, raw prompt_mode): 4 plans × 2 seeds, 5 s, first-frame conditioned, parallel, streamed
        └─► JUDGE (OpenAI gpt-6.3-astra vision, blind to caption & goal): Outcome per object + action_fidelity + physics_break
        └─► GATE: seeds agree & predicate ok → GO · agree & fail → BLOCK · disagree/invalid → ASK
        └─► LOCK: predictions hashed (sha256) + timestamped into ledger BEFORE acting
        └─► ACT (Actuator): BlenderTwin (rigid-body physics = reality) | Human (person performs, webcam records) | Arm (optional plugin)
        └─► SCORE: reality outcome (twin: exact physics state; human: judge + 1-click confirm) vs prediction → ledger
```

## Key design decision: one ActionSpec, two renderings

`ActionSpec {target, approach: left|right|front|back, distance_cm, speed: slow|fast}` deterministically produces BOTH the PAN 2 caption text and the actuator trajectory (Blender pusher keyframes / human instruction card). The dream is of the exact action that executes.

## Outcome schema (per object)

`{id, moved: bool, toppled: bool, off_table: bool, displacement_cm: number}`; predicate examples: `none(off_table)`, `not(toppled['tower'])`, `moved['cup'] and not off_table['cup']`.

## Components

| Path | Responsibility |
|---|---|
| `backend/app/worldmodel/` | `WorldModel` interface; `ReactorFastPAN2` (prod), `VllmOmni` (self-host), `Replay` (content-addressed cache) |
| `backend/app/reasoner/` | Claude: scene block, plan proposals, rule→predicate; caption compiler + linter + PAN 2 schema validator |
| `backend/app/judge/` | gpt-6.3-astra vision judge over sampled frames; photo-only baseline predictor (ablation) |
| `backend/app/gate.py` | GO/BLOCK/ASK with seed consensus |
| `backend/app/ledger.py` | SQLite: scenes, runs, rollouts, predictions (hash-locked), realities; metrics: accuracy, confusion matrix, ablation, reliability-by-consensus |
| `backend/app/twin/` | Blender headless: build scene from layout, render first frame, simulate ActionSpec, render reality clip, export exact final states |
| `backend/app/api.py` | FastAPI REST + SSE run events |
| `frontend/` | Vite + React + TS + Tailwind + framer-motion: Stage, Ledger, Break Report, Preflight, Settings |

## Fallback ladder (always labelled in UI)
1. Live FastPAN2 (Reactor) 2. cached rollout for identical (frame hash, caption, seed) 3. full replay of a recorded run with REPLAY badge.

## API (v0)
- `GET /api/health` → backends status
- `GET /api/scenes` / `POST /api/scenes` (layout JSON or image upload) → scene with first-frame URL
- `POST /api/runs` `{scene_id, goal, rule, n_plans=4, n_seeds=2}` → run_id; `GET /api/runs/{id}/events` (SSE) streams: planned, caption, rollout_started, rollout_done, judged, gated, locked, acting, reality, scored
- `POST /api/runs/{id}/lock`, `POST /api/runs/{id}/act` `{plan_id, actuator}`
- `POST /api/preflight` `{scene_id, command}` → GO/BLOCK + evidence clip
- `GET /api/ledger`, `GET /api/ledger/metrics`, `GET /api/breaks`
