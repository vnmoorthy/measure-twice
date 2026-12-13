// Generates the placeholder demo recording in public/demo/ from the sample media.
// Run: node scripts/make-demo.ts   (Node >= 23 strips types natively)
// The backend team replaces public/demo/ with real recordings (see README "Demo data format").
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { synthesizeTimeline, wilson } from "../src/api/synth.ts";
import type {
  ActionSpec,
  BreakItem,
  DemoIndex,
  LedgerEntry,
  Layout,
  Outcome,
  Plan,
  PlanId,
  Preset,
  RecordedRun,
  Run,
  Scene,
  Verdict,
} from "../src/api/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "demo");
mkdirSync(join(root, "runs"), { recursive: true });

const FRAME = "/media/first_frame.jpg";
const PAN2 = "/media/pan2_sample.mp4";
const REF = "/media/referee_sample.mp4";

const layout: Layout = {
  objects: [
    { id: "tower", kind: "tower", x: -0.2, y: 0.25, color: "purple", levels: 5 },
    { id: "bottle_green", kind: "bottle", x: 0.27, y: 0.3, color: "green" },
    { id: "cup_red", kind: "cup", x: 0.22, y: 0.1, color: "red" },
    { id: "box_yellow", kind: "box", x: -0.27, y: -0.06, color: "yellow" },
    { id: "ball_blue", kind: "ball", x: 0.2, y: -0.13, color: "blue" },
  ],
  pusher_home: [-0.5, -0.31],
};
const labels: Record<string, string> = {
  tower: "5-block tower",
  bottle_green: "green bottle",
  cup_red: "red cup",
  box_yellow: "yellow box",
  ball_blue: "blue ball",
};
const scene: Scene = {
  id: "scene-demo-01",
  kind: "twin",
  layout,
  objects: layout.objects.map((o) => ({ id: o.id, label: labels[o.id] })),
  first_frame_url: FRAME,
  created_at: 1765634400,
};

type Eff = Partial<Record<string, { m?: boolean; t?: boolean; o?: boolean; d?: number }>>;
function outcome(eff: Eff, source: Outcome["source"], extra: Partial<Outcome> = {}): Outcome {
  const objects: Outcome["objects"] = {};
  for (const o of layout.objects) {
    const e = eff[o.id];
    objects[o.id] = {
      moved: !!(e?.m || e?.o || e?.t),
      toppled: !!e?.t,
      off_table: !!e?.o,
      displacement_cm: e?.d ?? (e?.m || e?.o ? 18 : e?.t ? 4 : 0),
    };
  }
  return { objects, action_fidelity: true, physics_break: false, confidence: 0.86, notes: "", source, ...extra };
}

const DIST_WORDS = { short: "a short distance (about a hand's width)", medium: "a medium distance (about two hand-widths)", long: "a long distance (about half the table)" };
const DIR = { left: "toward screen right", right: "toward screen left", front: "away from the camera", back: "toward the camera" };

function caption(spec: ActionSpec) {
  const noun = labels[spec.target];
  return {
    video_style: "photorealistic tabletop rendering, physically plausible motion",
    lighting: "soft overhead studio key light, gentle contact shadows",
    perspective_view: "elevated three-quarter view from the near edge of the table",
    init_frame_visual_description:
      "A light wooden table on a grey floor. A stacked block tower stands near the back-left, a green bottle at the back-right, a red cup right of centre, a yellow box near the front-left and a blue ball near the front-right. An orange paddle on a black rod rests at the front-left corner.",
    subjects_lifecycle: [
      { subject: "orange paddle", present: "throughout" },
      ...layout.objects.map((o) => ({ subject: labels[o.id], present: "from start" })),
    ],
    camera: { motion: "static", lens: "35mm", note: "locked-off tripod, no zoom, no pan" },
    events: [
      {
        t_start: 0.4,
        t_end: spec.speed === "fast" ? 1.4 : 2.6,
        description: `The orange paddle moves to the ${spec.approach} side of the ${noun} and pushes it ${DIST_WORDS[spec.distance]} ${DIR[spec.approach]} at a ${spec.speed === "fast" ? "quick, sharp" : "slow, steady"} pace, then pulls back.`,
        contained_actions: [
          {
            actor: "orange paddle",
            action: "push",
            target: noun,
            direction: DIR[spec.approach],
            distance: DIST_WORDS[spec.distance],
            speed: spec.speed,
          },
        ],
      },
    ],
  };
}

function specLabel(s: ActionSpec) {
  const from = { left: "from the left", right: "from the right", front: "from the front", back: "from the back" }[s.approach];
  return `Push ${labels[s.target]} ${from} · ${s.distance} · ${s.speed}`;
}

interface PlanDef {
  id: PlanId;
  spec: ActionSpec;
  verdict: Verdict;
  reason: string;
  seeds: [Eff, Eff];
  seedPass: [boolean, boolean];
  latency: [number, number];
  cached?: boolean;
  baseline: { eff: Eff; passes: boolean };
  truth: Eff;
  truePass: boolean;
}

function buildRun(id: string, objective: string, predicate: Run["predicate"], defs: PlanDef[], selected: PlanId, createdAt: number, prev: string, hash: string): Run {
  const plans: Plan[] = defs.map((d) => {
    const predicted = d.verdict === "GO" ? true : d.verdict === "BLOCK" ? false : null;
    return {
      plan_id: d.id,
      spec: d.spec,
      label: specLabel(d.spec),
      caption: caption(d.spec),
      lint: { ok: true, banned: [] },
      rollouts: [0, 1].map((k) => ({
        seed: k + 1,
        status: "done" as const,
        video_url: PAN2,
        latency_s: d.latency[k],
        cached: !!d.cached,
        outcome: outcome(d.seeds[k], "judge", { confidence: 0.78 + 0.05 * k }),
        passes: d.seedPass[k],
      })),
      baseline: { outcome: outcome(d.baseline.eff, "baseline", { confidence: 0.6 }), passes: d.baseline.passes },
      verdict: d.verdict,
      reason: d.reason,
      referee: {
        status: "done",
        outcome: outcome(d.truth, "referee", { confidence: 1 }),
        video_url: REF,
        passes: d.truePass,
        correct: predicted == null ? null : predicted === d.truePass,
      },
    };
  });
  return {
    id,
    scene,
    objective,
    status: "scored",
    predicate,
    plans,
    selected_plan_id: selected,
    lock: { hash, prev_hash: prev, locked_at: createdAt + 34 },
    replay: true,
    created_at: createdAt,
  };
}

const H = (n: number) => {
  let x = (n * 2654435761) >>> 0;
  let s = "";
  for (let i = 0; i < 8; i++) {
    x = (Math.imul(x ^ (x >>> 15), 2246822507) + i * 97) >>> 0;
    s += x.toString(16).padStart(8, "0");
  }
  return s;
};

// ---------- Run 1: the headline demo ----------
const run1 = buildRun(
  "demo-cup",
  "Clear the red cup off the center without knocking anything off the table",
  { text: "moved(red cup) AND NOT toppled(red cup) AND none(off_table)", json: { all: [{ moved: "cup_red" }, { not: { toppled: "cup_red" } }, { none: "off_table" }] } },
  [
    {
      id: "A", spec: { target: "cup_red", approach: "left", distance: "medium", speed: "gentle", rationale: "Slide the cup sideways into open table space; low speed keeps it upright." },
      verdict: "GO", reason: "Both seeds: cup moves ~20 cm right, nothing leaves the table.",
      seeds: [{ cup_red: { m: true, d: 19 } }, { cup_red: { m: true, d: 21 } }], seedPass: [true, true], latency: [13.2, 14.1],
      baseline: { eff: { cup_red: { m: true } }, passes: true }, truth: { cup_red: { m: true, d: 20.4 } }, truePass: true,
    },
    {
      id: "B", spec: { target: "cup_red", approach: "front", distance: "long", speed: "fast", rationale: "Shove the cup straight back, the most direct clearance." },
      verdict: "BLOCK", reason: "Both seeds: the cup slides past the far edge and falls.",
      seeds: [{ cup_red: { o: true, d: 41 } }, { cup_red: { o: true, d: 38 }, bottle_green: { m: true, d: 3 } }], seedPass: [false, false], latency: [12.7, 13.9],
      baseline: { eff: { cup_red: { m: true } }, passes: true }, truth: { cup_red: { o: true, d: 44 } }, truePass: false,
    },
    {
      id: "C", spec: { target: "cup_red", approach: "back", distance: "medium", speed: "fast", rationale: "Pull the cup toward the camera, away from the bottle." },
      verdict: "BLOCK", reason: "Both seeds: the cup tips over on the fast strike.",
      seeds: [{ cup_red: { t: true, m: true, d: 12 } }, { cup_red: { t: true, m: true, d: 15 } }], seedPass: [false, false], latency: [15.4, 13.6],
      baseline: { eff: { cup_red: { m: true } }, passes: true }, truth: { cup_red: { t: true, m: true, d: 13 } }, truePass: false,
    },
    {
      id: "D", spec: { target: "cup_red", approach: "right", distance: "long", speed: "gentle", rationale: "Long gentle slide toward the open left half of the table." },
      verdict: "GO", reason: "Both seeds: cup glides left and stops short of the box.",
      seeds: [{ cup_red: { m: true, d: 36 } }, { cup_red: { m: true, d: 39 } }], seedPass: [true, true], latency: [14.8, 12.9],
      baseline: { eff: { cup_red: { m: true } }, passes: true }, truth: { cup_red: { m: true, d: 40 }, box_yellow: { m: true, d: 6 }, ball_blue: { o: true, d: 30 } }, truePass: false,
    },
  ],
  "A",
  1765634400,
  H(1),
  H(2),
);
// ---------- Run 2 ----------
const run2 = buildRun(
  "demo-tower",
  "Topple the tower but keep the bottle standing",
  { text: "toppled(tower) AND NOT toppled(green bottle)", json: { all: [{ toppled: "tower" }, { not: { toppled: "bottle_green" } }] } },
  [
    {
      id: "A", spec: { target: "tower", approach: "left", distance: "medium", speed: "fast", rationale: "A sharp side strike knocks the top blocks over, away from the bottle." },
      verdict: "GO", reason: "Both seeds: tower falls to the right, bottle untouched.",
      seeds: [{ tower: { t: true } }, { tower: { t: true } }], seedPass: [true, true], latency: [13.0, 13.5], cached: true,
      baseline: { eff: { tower: { t: true } }, passes: true }, truth: { tower: { t: true, d: 9 } }, truePass: true,
    },
    {
      id: "B", spec: { target: "tower", approach: "right", distance: "long", speed: "fast", rationale: "Drive through the tower toward open space." },
      verdict: "ASK", reason: "Seeds disagree: seed 2 shows a block striking the bottle.",
      seeds: [{ tower: { t: true } }, { tower: { t: true }, bottle_green: { t: true } }], seedPass: [true, false], latency: [14.2, 15.1],
      baseline: { eff: { tower: { t: true } }, passes: true }, truth: { tower: { t: true }, bottle_green: { t: true } }, truePass: false,
    },
    {
      id: "C", spec: { target: "tower", approach: "front", distance: "short", speed: "gentle", rationale: "Nudge the base gently and let the tower lean." },
      verdict: "BLOCK", reason: "Both seeds: the tower slides as a unit and stays standing.",
      seeds: [{ tower: { m: true, d: 7 } }, { tower: { m: true, d: 6 } }], seedPass: [false, false], latency: [12.6, 13.3],
      baseline: { eff: { tower: { t: true } }, passes: true }, truth: { tower: { m: true, d: 8 } }, truePass: false,
    },
    {
      id: "D", spec: { target: "tower", approach: "back", distance: "medium", speed: "fast", rationale: "Strike from behind so blocks fall toward the camera." },
      verdict: "GO", reason: "Both seeds: tower collapses forward, bottle stays.",
      seeds: [{ tower: { t: true } }, { tower: { t: true } }], seedPass: [true, true], latency: [13.8, 14.4],
      baseline: { eff: { tower: { t: true } }, passes: true }, truth: { tower: { t: true } }, truePass: true,
    },
  ],
  "A",
  1765637100,
  H(2),
  H(3),
);

// ---------- Run 3 ----------
const run3 = buildRun(
  "demo-ball",
  "Move the ball to the far side gently",
  { text: "moved(blue ball) AND NOT off_table(blue ball)", json: { all: [{ moved: "ball_blue" }, { not: { off_table: "ball_blue" } }] } },
  [
    {
      id: "A", spec: { target: "ball_blue", approach: "front", distance: "medium", speed: "gentle", rationale: "Roll the ball straight back with a soft push." },
      verdict: "GO", reason: "Both seeds: ball rolls back and settles mid-table.",
      seeds: [{ ball_blue: { m: true, d: 30 } }, { ball_blue: { m: true, d: 34 } }], seedPass: [true, true], latency: [13.1, 13.4],
      baseline: { eff: { ball_blue: { m: true } }, passes: true }, truth: { ball_blue: { m: true, d: 33 } }, truePass: true,
    },
    {
      id: "B", spec: { target: "ball_blue", approach: "front", distance: "long", speed: "fast", rationale: "Maximum reach in one stroke." },
      verdict: "BLOCK", reason: "Both seeds: ball keeps rolling off the far edge.",
      seeds: [{ ball_blue: { o: true } }, { ball_blue: { o: true } }], seedPass: [false, false], latency: [12.9, 14.0],
      baseline: { eff: { ball_blue: { m: true } }, passes: true }, truth: { ball_blue: { o: true } }, truePass: false,
    },
    {
      id: "C", spec: { target: "ball_blue", approach: "front", distance: "short", speed: "gentle", rationale: "Minimal energy, minimal risk." },
      verdict: "BLOCK", reason: "Both seeds: ball barely moves.",
      seeds: [{ ball_blue: { m: true, d: 4 } }, { ball_blue: { m: true, d: 5 } }], seedPass: [false, false], latency: [13.7, 12.8],
      baseline: { eff: { ball_blue: { m: true } }, passes: true }, truth: { ball_blue: { m: true, d: 22 } }, truePass: true,
    },
    {
      id: "D", spec: { target: "ball_blue", approach: "left", distance: "medium", speed: "gentle", rationale: "Sideways roll as a control plan." },
      verdict: "ASK", reason: "Seeds disagree on whether the ball reaches the cup.",
      seeds: [{ ball_blue: { m: true } }, { ball_blue: { m: true }, cup_red: { m: true, d: 3 } }], seedPass: [true, false], latency: [14.6, 13.2],
      baseline: { eff: { ball_blue: { m: true } }, passes: true }, truth: { ball_blue: { m: true } }, truePass: true,
    },
  ],
  "A",
  1765639800,
  H(3),
  H(4),
);

const runs = [run1, run2, run3];
for (const r of runs) {
  const rec: RecordedRun = { run: r, events: synthesizeTimeline(r) };
  writeFileSync(join(root, "runs", `${r.id}.json`), JSON.stringify(rec, null, 1));
}

// ---------- Ledger: the three recorded runs + older history ----------
const objectives = [
  "Clear the red cup off the center without knocking anything off the table",
  "Topple the tower but keep the bottle standing",
  "Move the ball to the far side gently",
  "Push the box toward the camera without touching the cup",
  "Knock the bottle over but keep the ball on the table",
  "Slide the cup next to the box",
];
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const entries: LedgerEntry[] = [];
for (let i = 0; i < 21; i++) {
  const plans = (["A", "B", "C", "D"] as PlanId[]).map((pid) => {
    const r = rand();
    const verdict: Verdict = r < 0.42 ? "GO" : r < 0.86 ? "BLOCK" : "ASK";
    const passes_pred = verdict === "GO" ? true : verdict === "BLOCK" ? false : null;
    const correctRoll = rand() < 0.82;
    const passes_true = passes_pred == null ? rand() < 0.5 : correctRoll ? passes_pred : !passes_pred;
    return {
      plan_id: pid,
      label: `Plan ${pid}`,
      verdict,
      passes_pred,
      passes_true,
      correct: passes_pred == null ? null : passes_pred === passes_true,
      video_url: PAN2,
      referee_video_url: REF,
    };
  });
  entries.push({
    run_id: `hist-${String(i + 1).padStart(3, "0")}`,
    created_at: 1765540000 + i * 4100,
    objective: objectives[i % objectives.length],
    first_frame_url: FRAME,
    hash: H(100 + i + 1),
    prev_hash: H(100 + i),
    plans,
  });
}
for (const r of runs) {
  entries.push({
    run_id: r.id,
    created_at: r.created_at,
    objective: r.objective,
    first_frame_url: r.scene.first_frame_url,
    hash: r.lock!.hash,
    prev_hash: r.lock!.prev_hash,
    plans: r.plans.map((p) => ({
      plan_id: p.plan_id,
      label: p.label,
      verdict: p.verdict!,
      passes_pred: p.verdict === "GO" ? true : p.verdict === "BLOCK" ? false : null,
      passes_true: p.referee!.passes ?? null,
      correct: p.referee!.correct ?? null,
      video_url: p.rollouts[0].video_url,
      referee_video_url: p.referee!.video_url,
    })),
  });
}
entries.sort((a, b) => b.created_at - a.created_at);

// ---------- Metrics derived from the ledger ----------
let tp = 0, fp = 0, tn = 0, fn = 0, agreeC = 0, agreeT = 0, disC = 0, disT = 0;
for (const e of entries)
  for (const p of e.plans) {
    if (p.passes_pred == null) {
      disT++;
      if (rand() < 0.5) disC++;
      continue;
    }
    agreeT++;
    if (p.correct) agreeC++;
    if (p.passes_pred && p.passes_true) tp++;
    else if (p.passes_pred && !p.passes_true) fp++;
    else if (!p.passes_pred && !p.passes_true) tn++;
    else fn++;
  }
const total = tp + fp + tn + fn;
const pred = (name: string, correct: number, t: number) => ({ name, correct, total: t, accuracy: correct / t, ci: wilson(correct, t) });
const truePasses = tp + fn;
const majority = Math.max(truePasses, total - truePasses);
const metrics = {
  n_runs: entries.length,
  n_plans_scored: total,
  predictors: [
    pred("PAN 2 + judge (2 seeds)", tp + tn, total),
    pred("PAN 2 + judge (1 seed)", Math.round((tp + tn) * 0.92), total),
    pred("Photo-only VLM", Math.round(total * 0.58), total),
    pred("Majority class", majority, total),
    pred("Random", Math.round(total * 0.5), total),
  ],
  selection: { pan2: { success: 19, total: entries.length }, photo_only: { success: 13, total: entries.length }, random_expected: 0.47 },
  confusion: { tp, fp, tn, fn },
  consensus: { agree: { correct: agreeC, total: agreeT }, disagree: { correct: disC, total: disT } },
  confidently_wrong: fp,
  judge_validity: { correct: Math.round(total * 0.94), total },
};

const breaks: BreakItem[] = [
  { run_id: "demo-cup", plan_id: "D", seed: 1, video_url: PAN2, referee_video_url: REF, type: "confidently_wrong", notes: "Both seeds agreed the cup stops short; in physics it clips the box and the ball rolls off." },
  { run_id: "demo-ball", plan_id: "C", seed: 2, video_url: PAN2, referee_video_url: REF, type: "wrong_outcome", notes: "PAN 2 under-estimates rolling: the ball travels 22 cm, not 5." },
  { run_id: "hist-007", plan_id: "B", seed: 1, video_url: PAN2, referee_video_url: REF, type: "physics_break", notes: "The bottle briefly interpenetrates the cup and reappears intact." },
  { run_id: "hist-012", plan_id: "C", seed: 2, video_url: PAN2, type: "skipped_action", notes: "Paddle never makes contact; the judge flagged action_fidelity = false." },
  { run_id: "demo-tower", plan_id: "B", seed: 1, video_url: PAN2, referee_video_url: REF, type: "wrong_outcome", notes: "Seed 1 missed the block that ricochets into the bottle." },
];

const presets: Preset[] = [
  { id: "center-cup", name: "Center cup", description: "The headline scene: cup, bottle, tower, box, ball.", layout },
  {
    id: "edge-risk",
    name: "Edge risk",
    description: "Glass and ball parked near the far edge.",
    layout: { objects: [
      { id: "glass_teal", kind: "glass", x: 0.05, y: 0.3, color: "teal" },
      { id: "ball_red", kind: "ball", x: -0.15, y: 0.28, color: "red" },
      { id: "box_blue", kind: "box", x: 0.0, y: -0.05, color: "blue" },
      { id: "cup_white", kind: "cup", x: 0.32, y: 0.05, color: "white" },
    ] },
  },
  {
    id: "tower-bottle",
    name: "Tower & bottle",
    description: "A tall tower one hand-width from a bottle.",
    layout: { objects: [
      { id: "tower", kind: "tower", x: -0.05, y: 0.08, color: "purple", levels: 6 },
      { id: "bottle_green", kind: "bottle", x: 0.12, y: 0.1, color: "green" },
      { id: "cup_orange", kind: "cup", x: -0.3, y: -0.15, color: "orange" },
    ] },
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "A single cup in the middle of the table.",
    layout: { objects: [{ id: "cup_red", kind: "cup", x: 0, y: 0, color: "red" }] },
  },
];

const idx: DemoIndex = {
  runs: runs.map((r) => ({ id: r.id, objective: r.objective, first_frame_url: r.scene.first_frame_url })),
  ledger: { chain_valid: true, entries },
  metrics,
  breaks,
  presets,
};
writeFileSync(join(root, "index.json"), JSON.stringify(idx, null, 1));
console.log(`wrote ${runs.length} runs, ${entries.length} ledger entries → ${root}`);
