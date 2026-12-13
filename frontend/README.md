# Measure Twice — frontend

*Simulate twice. Act once.*

Vite + React 18 + TypeScript + Tailwind v4 + framer-motion + lucide-react.
Three screens: **Stage** (`#/`), **Ledger** (`#/ledger`), **How it works** (`#/how`). Hash routing, so a static host such as GitHub Pages works without rewrites.

## Run it

```bash
pnpm install
pnpm dev                 # http://localhost:5173 — proxies /api and /media to http://localhost:8000
pnpm dev:demo            # forced demo mode (no backend needed)
pnpm build               # tsc -b && vite build → dist/
pnpm build:demo          # static demo build (VITE_DEMO=1)
pnpm build:pages         # demo build with base /measure-twice/ for GitHub Pages
pnpm typecheck
```

Environment variables (all optional):

| var | effect |
|---|---|
| `VITE_DEMO=1` | build-time: always use the recorded-replay API (no backend calls) |
| `VITE_BASE=/measure-twice/` | public base path (GitHub Pages project sites) |
| `VITE_BACKEND=http://host:8000` | dev/preview proxy target (default `http://localhost:8000`) |
| `VITE_API_BASE=https://api.example.com` | call a backend on another origin directly instead of through the proxy |

URL flags: `?demo=1` forces demo mode, `?live=1` forces live mode, `?speed=4` sets the replay speed in demo mode. The Stage also has a 1× / 4× / 12× control in demo mode.

**Auto-fallback:** with no `VITE_DEMO`, the app probes `GET /api/health` on boot. If the backend is unreachable it switches to demo mode and shows a toast plus a `REPLAY · DEMO` badge.

## Keyboard (for the live demo)

`R` rehearse · `L` lock · `A` act on all remaining plans · `1`–`4` focus plan A–D · `Esc` close · `?` help.

## Architecture

```
src/
  api/
    types.ts      payload types; mirror docs/API.md, including the later additions
    api.ts        the Api interface (the only seam between UI and backend)
    live.ts       liveApi: fetch + EventSource (manual reconnect with backoff)
    demo.ts       demoApi: replays public/demo recordings on a virtual clock
    reduce.ts     applyEvent(run, sseEvent): merges every SSE event into the Run
    synth.ts      pure helpers: synthesize or repair timelines, Wilson CI (also used by scripts/)
    index.ts      resolveApi(): env / query / health-probe selection
  state/
    app.tsx       api, health polling (1 s while imagining, 8 s otherwise), toasts, sound, help
    run.tsx       the current scene and run, SSE subscription, actions (rehearse/lock/act/human/attach)
  components/     PlanCard, Futures (grid, focus modal, human-truth form), SceneBuilder,
                  StageLeft (scene card, webcam, objective, live console), StageTop (rule chips,
                  deliberation meter, action bar), bits (verdict chip, stamps, JSON view, synced video)
  pages/          Stage, Ledger, HowItWorks
```

On every SSE event the store merges the event into the Run. In live mode it also re-fetches `GET /api/runs/{id}` (debounced to 350 ms) so it always converges on server state. The server's `snapshot` event resyncs the store after a reconnect.

## Demo data format (`public/demo/`)

```
public/demo/
  index.json
  runs/<run_id>.json
  media/...            mirrors the backend's /media/ tree
```

**`runs/<id>.json`** is exactly `GET /api/runs/{id}/export`:

```jsonc
{
  "run": { /* a full Run snapshot (usually the final, scored state) */ },
  "events": [ { "t": 11.4, "type": "plans", "data": { "plans": [ ... ] } }, ... ]
}
```

- `t` is seconds since the run was created. `type` is any SSE event type (`status`, `predicate`, `plans`, `plan_frame`, `rollout`, `baseline`, `verdict`, `selected`, `locked`, `referee`, `scored`, `log`, `error`, `done`). `data` is the SSE payload.
- Events **before** the first `locked` event play when the user presses Rehearse. Events **after** it play when the user presses ACT, re-timed from that moment and filtered to the plans that were run. The demo API computes the lock hash itself: a real SHA-256 over the predictions, chained to the previous entry.
- If `events` is empty, a plausible timeline is synthesized from the `run` snapshot. If events carry final-state payloads (as current exports do), `progressiveTimeline()` rebuilds the intermediate states (rollout running → judging → done, referee running → rendering → done) from `started_at`, `latency_s` and event times.
- Media URLs may stay as the backend's `/media/...` paths; the demo API maps `/media/x` to `<base>/demo/media/x`. Relative URLs resolve against `<base>/demo/`.

**`index.json`**:

```jsonc
{
  "runs":    [ { "id": "r_…", "objective": "…", "first_frame_url": "/media/…" } ],
  "ledger":  { /* GET /api/ledger payload */ },
  "metrics": { /* GET /api/metrics payload */ },
  "breaks":  [ /* GET /api/breaks payload */ ],
  "presets": [ /* GET /api/presets payload */ ]
}
```

When the user rehearses in demo mode, the recording whose objective best matches the typed text by word overlap is replayed. Runs listed first win ties.

### Refreshing the recordings

```bash
pnpm demo:import                         # every scored run on http://localhost:8000
node scripts/import-runs.ts r_abc r_def  # specific runs
BACKEND=http://host:8000 pnpm demo:import -- --max-ledger 12
pnpm demo:placeholder                    # offline placeholder data built from the docs/ sample media
```

`import-runs.ts` downloads each export, the ledger, metrics, breaks and presets, and copies every referenced `/media/` file. It deletes and replaces `public/demo/runs` and `public/demo/media`.

## API assumptions

- SSE event payloads are accepted both as `{key: value}` envelopes and as bare objects. For example, `predicate` can be `{json, text}` or `{predicate: {json, text}}`, and `snapshot` can be a Run or `{run}`.
- A plan counts as "acted" once its `referee.status` is anything other than `pending`, or once this client has POSTed `act` for it. This is because the backend creates `referee: {status: "pending"}` up front.
- The REALITY stamp lands as soon as `referee.outcome` is known (`rendering` or `done`). The referee clip appears when `status === "done"` and there is a `video_url`.
- For photo scenes the UI does not call `/act`. After LOCK it offers "Enter ground truth", which POSTs `/api/runs/{id}/human` for each plan.
- Ledger predictor rows render `metrics.predictors[]` in the order given. Rows whose name contains "committed" are grouped as "On committed plans", and `coverage` is shown under the first row.
