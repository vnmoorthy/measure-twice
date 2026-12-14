// Mirrors docs/API.md (HTTP API contract v1). Keep in sync with the backend.

export type Kind = "cup" | "glass" | "bottle" | "ball" | "box" | "tower";
/** Side the paddle comes FROM. left => pushes toward +x (screen right); front => pushes away from camera (+y). */
export type Approach = "left" | "right" | "front" | "back";
/** 8 / 20 / 40 cm */
export type Distance = "short" | "medium" | "long";
export type Speed = "gentle" | "fast";

export type ObjColor =
  | "red"
  | "blue"
  | "green"
  | "yellow"
  | "white"
  | "black"
  | "orange"
  | "purple"
  | "teal"
  | "pink";

export interface SceneObject {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  color: string;
  levels?: number;
  fragile?: boolean;
}

/** Table is 1.2 m (x: -0.6..0.6) by 0.8 m (y: -0.4..0.4); +y is AWAY from the camera. */
export interface Layout {
  objects: SceneObject[];
  pusher_home?: [number, number];
}

export interface Scene {
  id: string;
  kind: "twin" | "photo";
  layout: Layout | null;
  objects: { id: string; label: string }[];
  first_frame_url: string;
  created_at: number;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  layout: Layout;
}

export interface ActionSpec {
  target: string;
  approach: Approach;
  distance: Distance;
  speed: Speed;
  rationale: string;
}

export interface ObjectOutcome {
  moved: boolean;
  toppled: boolean;
  off_table: boolean;
  displacement_cm: number;
}

export interface Outcome {
  objects: Record<string, ObjectOutcome>;
  action_fidelity: boolean;
  physics_break: boolean;
  confidence: number;
  notes: string;
  source: "referee" | "judge" | "baseline" | "human";
}

export type Verdict = "GO" | "BLOCK" | "ASK";
export type PlanId = "A" | "B" | "C" | "D";

export interface Rollout {
  seed: number;
  /** "judging" = video ready, vision judge running */
  status: "queued" | "running" | "judging" | "done" | "error";
  /** unix seconds when the Reactor call started */
  started_at?: number;
  /** false = judge saw the commanded push not happen or physics broke (→ ASK) */
  valid?: boolean;
  video_url?: string;
  latency_s?: number;
  cached?: boolean;
  outcome?: Outcome;
  passes?: boolean | null;
  error?: string;
}

export interface Referee {
  /** "rendering" = physics outcome known, Blender clip still rendering */
  status: "pending" | "running" | "rendering" | "done" | "error";
  outcome?: Outcome;
  video_url?: string;
  passes?: boolean;
  correct?: boolean | null;
  distribution?: Record<string, Record<string, number>>;
  /** the same blind judge run on the referee clip (judge validity) */
  judge_passes?: boolean;
  judge_outcome?: Outcome;
  error?: string;
}

export interface Plan {
  plan_id: PlanId;
  spec: ActionSpec;
  /** e.g. "Push red cup from the left · long · fast" */
  label: string;
  /** full PAN 2 structured caption (JSON) */
  caption: object;
  lint: { ok: boolean; banned: string[]; schema_errors?: string[] };
  /** pre-push pose render: paddle already placed against the target */
  first_frame_url?: string;
  rollouts: Rollout[];
  /** photo-only VLM prediction (no world model) */
  baseline?: { outcome: Outcome; passes: boolean };
  verdict?: Verdict;
  reason?: string;
  referee?: Referee;
}

export interface Lock {
  hash: string;
  prev_hash: string;
  locked_at: number;
}

export type RunStatus =
  | "planning"
  | "imagining"
  | "judging"
  | "gated"
  | "locked"
  | "acting"
  | "scored"
  | "error";

export interface Run {
  id: string;
  scene: Scene;
  objective: string;
  status: RunStatus;
  predicate?: { json: object; text: string };
  plans: Plan[];
  selected_plan_id?: string | null;
  lock?: Lock | null;
  /** true if served from cache/replay (UI must show a REPLAY badge) */
  replay?: boolean;
  created_at: number;
  error?: string;
  summary?: { correct: number; total: number };
  preflight?: boolean;
  n_seeds?: number;
  scene_block?: Record<string, unknown>;
}

export interface RunListItem {
  id: string;
  objective: string;
  status: RunStatus;
  created_at: number;
  first_frame_url: string;
}

export interface Bucket {
  tokens: number;
  capacity: number;
  refill_s: number;
  queued: number;
}

export interface Health {
  reactor: boolean;
  anthropic: boolean;
  openai: boolean;
  blender: boolean;
  mode: "live" | "replay";
  bucket: Bucket;
}

export interface CreateRunBody {
  scene_id: string;
  objective: string;
  n_plans?: number;
  n_seeds?: number;
  command?: string;
}

export interface HumanTruthBody {
  plan_id: string;
  outcome: { objects: Record<string, { moved: boolean; toppled: boolean; off_table: boolean }> };
}

export interface LedgerPlan {
  plan_id: string;
  label: string;
  verdict: Verdict;
  passes_pred: boolean | null;
  passes_true: boolean | null;
  correct: boolean | null;
  video_url?: string;
  referee_video_url?: string;
}

export interface LedgerEntry {
  run_id: string;
  created_at: number;
  objective: string;
  first_frame_url: string;
  hash: string;
  prev_hash: string;
  plans: LedgerPlan[];
}

export interface LedgerPayload {
  chain_valid: boolean;
  entries: LedgerEntry[];
}

/** Names are display strings from the backend; render predictors[] in the order given. */
export interface Predictor {
  name: string;
  correct: number;
  total: number;
  accuracy: number;
  ci: [number, number];
}

export interface Metrics {
  n_runs: number;
  n_plans_scored: number;
  /** how many plans the gate committed on (GO/BLOCK) vs asked a human */
  coverage?: { committed: number; asked: number; total: number };
  predictors: Predictor[];
  selection: {
    pan2: { success: number; total: number; abstained?: number };
    photo_only: { success: number; total: number; abstained?: number };
    random_expected: number;
  };
  /** predicted pass vs true pass */
  confusion: { tp: number; fp: number; tn: number; fn: number };
  consensus: {
    agree: { correct: number; total: number };
    disagree: { correct: number; total: number };
  };
  confidently_wrong: number;
  /** judge on referee clips vs exact physics */
  judge_validity: { correct: number; total: number; field_correct?: number; field_total?: number };
  safety?: {
    real_failures: number;
    gate: { let_through: number; blocked: number; asked: number };
    photo_only: { let_through: number; blocked: number };
    go_precision: { pan2: { correct: number; total: number }; photo_only: { correct: number; total: number } };
    false_block: number;
    asked_rate: number;
  };
}

export type BreakType = "physics_break" | "skipped_action" | "wrong_outcome" | "confidently_wrong";

export interface BreakItem {
  run_id: string;
  plan_id: string;
  seed: number;
  video_url: string;
  referee_video_url?: string | null;
  label?: string;
  type: BreakType;
  notes: string;
}

/** SSE event types streamed by GET /api/runs/{id}/events */
export type RunEventType =
  | "snapshot"
  | "status"
  | "predicate"
  | "plans"
  | "plan_frame"
  | "rollout"
  | "baseline"
  | "verdict"
  | "selected"
  | "locked"
  | "referee"
  | "scored"
  | "log"
  | "error"
  | "done";

export interface RunEvent {
  type: RunEventType;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

// ---- Demo recording format (public/demo) == GET /api/runs/{id}/export ----

export interface RecordedEvent {
  /** seconds since the run was created (POST /api/runs) */
  t: number;
  type: RunEventType;
  data: unknown;
}

export interface RecordedRun {
  /** Final (or initial) Run snapshot. Used as the base state and as a fallback timeline source. */
  run: Run;
  /** Full SSE timeline. Events after `locked` are replayed when the user hits ACT. */
  events: RecordedEvent[];
}

export interface DemoIndex {
  runs: { id: string; objective: string; first_frame_url: string }[];
  ledger: LedgerPayload;
  metrics: Metrics;
  breaks: BreakItem[];
  presets: Preset[];
}
