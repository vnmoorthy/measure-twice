# Measure Twice — HTTP API contract (v1)

Backend: FastAPI on `http://localhost:8000`. All JSON. Media files served under `/media/...` (relative URLs in payloads).
Frontend dev server proxies `/api` and `/media` to `:8000`.

## Types (TypeScript)

```ts
type Kind = "cup" | "glass" | "bottle" | "ball" | "box" | "tower";
type Approach = "left" | "right" | "front" | "back";   // side the paddle comes FROM. left => pushes toward +x (screen right); front => pushes away from camera (+y)
type Distance = "short" | "medium" | "long";            // 8 / 20 / 40 cm
type Speed = "gentle" | "fast";

interface SceneObject { id: string; kind: Kind; x: number; y: number; color: string; levels?: number; fragile?: boolean }
// table is 1.2 m (x: -0.6..0.6) by 0.8 m (y: -0.4..0.4); +y is AWAY from the camera (top of a top-down editor). colors: red blue green yellow white black orange purple teal pink
interface Layout { objects: SceneObject[]; pusher_home?: [number, number] }  // pusher_home default [-0.50,-0.31] (front-left corner)

interface Scene { id: string; kind: "twin" | "photo"; layout: Layout | null; objects: {id:string,label:string}[]; first_frame_url: string; created_at: number }
interface Preset { id: string; name: string; description: string; layout: Layout }

interface ActionSpec { target: string; approach: Approach; distance: Distance; speed: Speed; rationale: string }
interface ObjectOutcome { moved: boolean; toppled: boolean; off_table: boolean; displacement_cm: number }
interface Outcome { objects: Record<string, ObjectOutcome>; action_fidelity: boolean; physics_break: boolean; confidence: number; notes: string; source: "referee"|"judge"|"baseline"|"human" }

type Verdict = "GO" | "BLOCK" | "ASK";
interface Rollout { seed: number; status: "queued"|"running"|"done"|"error"; video_url?: string; latency_s?: number; cached?: boolean; outcome?: Outcome; passes?: boolean | null; error?: string }
interface Plan {
  plan_id: "A"|"B"|"C"|"D";
  spec: ActionSpec;
  label: string;                       // e.g. "Push red cup from the left · long · fast"
  caption: object;                      // full PAN 2 structured caption (JSON)
  lint: { ok: boolean; banned: string[] };
  rollouts: Rollout[];
  baseline?: { outcome: Outcome; passes: boolean };        // photo-only VLM prediction (no world model)
  verdict?: Verdict; reason?: string;
  referee?: { status: "pending"|"running"|"done"|"error"; outcome?: Outcome; video_url?: string; passes?: boolean; correct?: boolean | null; distribution?: Record<string, Record<string, number>> };
}
interface Run {
  id: string; scene: Scene; objective: string;
  status: "planning"|"imagining"|"judging"|"gated"|"locked"|"acting"|"scored"|"error";
  predicate?: { json: object; text: string };
  plans: Plan[];
  selected_plan_id?: string | null;
  lock?: { hash: string; prev_hash: string; locked_at: number } | null;
  replay?: boolean;                     // true if served from cache/replay (UI must show a REPLAY badge)
  created_at: number;
  error?: string;
}
```

## Endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/health` | – | `{ reactor: bool, anthropic: bool, openai: bool, blender: bool, mode: "live"\|"replay", bucket: {tokens:number, capacity:number, refill_s:number, queued:number} }` |
| GET | `/api/presets` | – | `Preset[]` |
| POST | `/api/scenes` | `{ layout: Layout }` | `Scene` (Blender renders the first frame, ~4–8 s) |
| POST | `/api/scenes/photo` | multipart `file` (jpeg/png, e.g. webcam still) | `Scene` (kind "photo", objects detected by vision) |
| GET | `/api/scenes/{id}` | – | `Scene` |
| POST | `/api/runs` | `{ scene_id, objective, n_plans?: 1..4 (default 4), n_seeds?: 1..2 (default 2), command?: string }` (command = Preflight mode: n_plans=1 from a typed command) | `Run` |
| GET | `/api/runs/{id}` | – | `Run` |
| GET | `/api/runs/{id}/events` | – | **SSE** stream. Each message: `event: <type>` + `data: {...}`. On connect, server first sends `event: snapshot` with the full `Run`, then incremental events. Types: `status`, `predicate`, `plans`, `rollout` (`{plan_id, rollout}`), `baseline` (`{plan_id, baseline}`), `verdict` (`{plan_id, verdict, reason}`), `selected` (`{plan_id}`), `locked` (`{lock}`), `referee` (`{plan_id, referee}`), `scored` (`{summary:{correct:number,total:number}}`), `log` (`{message}`), `error` (`{message}`), `done`. Clients may simply re-fetch `/api/runs/{id}` on any event. |
| POST | `/api/runs/{id}/lock` | – | `{ hash, prev_hash, locked_at }` (409 if imagination not finished) |
| POST | `/api/runs/{id}/act` | `{ plans: "all" \| string[] }` | `202 {ok:true}`; 409 `{detail:"not locked"}` unless locked. Referee executes plans and streams `referee` events (outcome in <1 s, clip ~10–15 s each). |
| POST | `/api/runs/{id}/human` | `{ plan_id, outcome: { objects: Record<string,{moved:boolean,toppled:boolean,off_table:boolean}> } }` | `Run` (human ground truth for photo scenes) |
| GET | `/api/ledger` | – | `{ chain_valid: boolean, entries: Array<{ run_id, created_at, objective, first_frame_url, hash, prev_hash, plans: Array<{plan_id,label,verdict,passes_pred:boolean\|null,passes_true:boolean\|null,correct:boolean\|null,video_url?:string,referee_video_url?:string}> }> }` |
| GET | `/api/metrics` | – | see below |
| GET | `/api/breaks` | – | `Array<{ run_id, plan_id, seed, video_url, referee_video_url?, type: "physics_break"\|"skipped_action"\|"wrong_outcome"\|"confidently_wrong", notes }>` |

`/api/metrics` (fair scoring: every predictor on the same plans; predictions read from the hash-locked chain payload; repeated scene+objective pairs count once):
```ts
{
  n_runs: number, n_plans_scored: number,
  coverage: { committed: number, asked: number, total: number },
  predictors: Array<{ name: string; correct: number; total: number; accuracy: number; ci: [number, number] }>,
  //   "PAN 2 + judge · gated (committed plans)", "Photo-only VLM · same committed plans",
  //   "PAN 2 + judge · 1 seed (all plans)", "Photo-only VLM (all plans)", "Always GO (all plans)", "Majority class · oracle (all plans)"
  selection: { pan2: {success, total, abstained}, photo_only: {success, total, abstained}, random_expected: number },
  confusion: { tp, fp, tn, fn },                      // committed predictions vs referee truth
  consensus: { agree: {correct,total}, disagree: {correct,total} },
  confidently_wrong: number,
  judge_validity: { correct, total, field_correct, field_total }   // blind judge on referee clips vs exact physics
}
```
