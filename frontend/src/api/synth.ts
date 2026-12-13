// Pure helpers shared by the demo API and scripts/make-demo.ts (runs under plain Node with type stripping).
// Only `import type` here so the file has no runtime dependencies.
import type { Plan, RecordedEvent, Run } from "./types.ts";

/** Strip a final Run snapshot down to the state right after POST /api/runs. */
export function initialRunState(run: Run): Run {
  return {
    ...run,
    status: "planning",
    predicate: undefined,
    plans: [],
    selected_plan_id: null,
    lock: null,
    error: undefined,
  };
}

function bare(plan: Plan): Plan {
  return {
    ...plan,
    first_frame_url: undefined,
    rollouts: plan.rollouts.map((r) => ({ seed: r.seed, status: "queued" as const })),
    baseline: undefined,
    verdict: undefined,
    reason: undefined,
    referee: undefined,
  };
}

/**
 * Build a plausible SSE timeline from a final Run snapshot (used when a recording has no `events`).
 * Pre-lock events are timed from run creation; post-lock events are timed from the `locked` event.
 */
export function synthesizeTimeline(run: Run): RecordedEvent[] {
  const ev: RecordedEvent[] = [];
  const push = (t: number, type: RecordedEvent["type"], data: unknown) => ev.push({ t: +t.toFixed(2), type, data });
  const log = (t: number, message: string, plan_id?: string) => push(t, "log", plan_id ? { message, plan_id } : { message });
  const n = run.plans.length;

  push(0.1, "status", { status: "planning" });
  log(0.3, "Conceptual reasoner (Claude Opus 5.5) reading the first frame…");
  log(1.6, "Scene block frozen: style · lighting · perspective · subjects");
  if (run.predicate) {
    push(2.6, "predicate", { predicate: run.predicate });
    log(2.7, `Rule compiled → ${run.predicate.text}`);
  }
  log(3.4, `Proposing ${n} diverse ActionSpecs…`);
  push(4.6, "plans", { plans: run.plans.map(bare) });
  log(4.7, `Caption compiler: ${n}/${n} outcome-free ✓ · PAN 2 schema ✓`);
  log(5.0, "Rendering pre-push poses (Blender, contact-free reach)…");
  run.plans.forEach((p, i) => {
    if (p.first_frame_url) push(5.8 + i * 0.5, "plan_frame", { plan_id: p.plan_id, first_frame_url: p.first_frame_url });
  });
  const imagine = 6.2 + n * 0.5;
  push(imagine, "status", { status: "imagining" });
  log(imagine + 0.05, `Reactor: ${n * (run.plans[0]?.rollouts.length ?? 2)} FastPAN2 rollouts queued behind the token bucket`);

  let lastDone = imagine;
  let k = 0;
  run.plans.forEach((p, i) => {
    p.rollouts.forEach((r) => {
      // token bucket: burst of 3, then roughly one start every ~2.4 s
      const start = imagine + 0.3 + (k < 3 ? k * 0.25 : 0.75 + (k - 2) * 2.4);
      k++;
      push(start, "rollout", { plan_id: p.plan_id, rollout: { seed: r.seed, status: "running", started_at: undefined } });
      const lat = r.cached ? 0.8 : (r.latency_s ?? 13);
      const vid = start + lat;
      push(vid, "rollout", { plan_id: p.plan_id, rollout: { seed: r.seed, status: r.status === "error" ? "error" : "judging", video_url: r.video_url, latency_s: r.latency_s, cached: r.cached, error: r.error } });
      if (r.status !== "error") log(vid + 0.02, `FastPAN2 ${p.plan_id}·seed ${r.seed} ${r.cached ? "served from cache" : `imagined in ${lat.toFixed(1)} s`} → blind judge`, p.plan_id);
      else log(vid + 0.02, `FastPAN2 ${p.plan_id}·seed ${r.seed} failed: ${r.error ?? "error"}`, p.plan_id);
      const judged = vid + 2.2 + (k % 3) * 0.4;
      lastDone = Math.max(lastDone, judged);
      push(judged, "rollout", { plan_id: p.plan_id, rollout: r });
    });
    if (p.baseline) push(imagine + 1.5 + i * 0.4, "baseline", { plan_id: p.plan_id, baseline: p.baseline });
  });
  push(lastDone + 0.2, "status", { status: "judging" });
  const gateT = lastDone + 0.6;
  run.plans.forEach((p, i) => {
    if (p.verdict) push(gateT + i * 0.25, "verdict", { plan_id: p.plan_id, verdict: p.verdict, reason: p.reason });
  });
  const gated = gateT + n * 0.25 + 0.2;
  log(gated - 0.1, `Gate: ${run.plans.map((p) => `${p.plan_id} ${p.verdict ?? "?"}`).join(" · ")}`);
  if (run.selected_plan_id) push(gated, "selected", { plan_id: run.selected_plan_id });
  push(gated + 0.1, "status", { status: "gated" });
  log(gated + 0.15, "Waiting for LOCK — predictions will be hashed before anything moves.");

  // ---- post-lock: replayed when the user hits ACT (t is re-based to the first post-lock event) ----
  const L = gated + 10;
  push(L, "locked", { lock: run.lock ?? { hash: "", prev_hash: "", locked_at: 0 } });
  push(L + 0.05, "status", { status: "locked" });
  const A = L + 5;
  push(A, "status", { status: "acting" });
  log(A + 0.05, "Referee (MuJoCo) executing plans from identical initial states…");
  let lastRef = A;
  run.plans.forEach((p, i) => {
    if (!p.referee) return;
    push(A + 0.2 + i * 0.1, "referee", { plan_id: p.plan_id, referee: { status: "running" } });
    push(A + 0.8 + i * 0.25, "referee", {
      plan_id: p.plan_id,
      referee: {
        status: "rendering",
        outcome: p.referee.outcome,
        passes: p.referee.passes,
        correct: p.referee.correct,
        distribution: p.referee.distribution,
      },
    });
    log(A + 0.85 + i * 0.25, `Physics settled for ${p.plan_id}: rule ${p.referee.passes ? "holds" : "breaks"} → prediction ${p.referee.correct == null ? "not scored (ASK)" : p.referee.correct ? "correct" : "WRONG"}`, p.plan_id);
    const done = A + 7 + i * 3.2;
    lastRef = Math.max(lastRef, done);
    push(done, "referee", { plan_id: p.plan_id, referee: { ...p.referee, status: "done" } });
    log(done + 0.02, `Blender rendered referee clip ${p.plan_id}`, p.plan_id);
  });
  push(lastRef + 0.3, "scored", { summary: run.summary ?? { correct: 0, total: 0 } });
  push(lastRef + 0.35, "status", { status: "scored" });
  push(lastRef + 0.4, "done", {});
  return ev.sort((a, b) => a.t - b.t);
}

/** Wilson score interval for a binomial proportion. */
export function wilson(correct: number, total: number, z = 1.96): [number, number] {
  if (total === 0) return [0, 0];
  const p = correct / total;
  const den = 1 + (z * z) / total;
  const centre = (p + (z * z) / (2 * total)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / den;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/**
 * Make a recorded timeline progressive. Some exports serialize each event with the object's *final*
 * state (e.g. the `plans` event already holds judged rollouts). We rebuild the intermediate states from
 * timestamps: rollout running → judging (video ready) → done; referee running → rendering → done.
 */
export function progressiveTimeline(events: RecordedEvent[], run: Run): RecordedEvent[] {
  const created = run.created_at;
  const out: RecordedEvent[] = [];
  const addLogs = events.filter((e) => e.type === "log").length < 8;
  const log = (t: number, message: string, plan_id?: string) => addLogs && out.push({ t, type: "log", data: plan_id ? { message, plan_id } : { message } });
  const rollouts = new Map<string, RecordedEvent[]>();
  const referees = new Map<string, RecordedEvent[]>();
  for (const e of events) {
    const d = e.data as { plan_id?: string; rollout?: { seed: number }; plans?: Plan[] } | undefined;
    if (e.type === "rollout" && d?.plan_id && d.rollout) {
      const k = `${d.plan_id}|${d.rollout.seed}`;
      if (!rollouts.has(k)) rollouts.set(k, []);
      rollouts.get(k)!.push(e);
    } else if (e.type === "referee" && d?.plan_id) {
      if (!referees.has(d.plan_id)) referees.set(d.plan_id, []);
      referees.get(d.plan_id)!.push(e);
    } else if (e.type === "plans" && d?.plans) {
      out.push({ ...e, data: { ...d, plans: d.plans.map(bare) } });
    } else {
      out.push(e);
    }
  }
  rollouts.forEach((list, k) => {
    const [plan_id] = k.split("|");
    const first = list[0];
    const last = list[list.length - 1];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = (last.data as any).rollout as Plan["rollouts"][number];
    let tRun = r.started_at && created && r.started_at - created >= 0 && r.started_at - created < first.t + 600 ? r.started_at - created : first.t;
    let tVid = r.latency_s != null ? tRun + (r.cached ? Math.min(r.latency_s, 1) : r.latency_s) : list.length > 1 ? list[list.length - 2].t : first.t + 0.5;
    // never let reconstructed states run past the last real event for this rollout
    const tDone = list.length > 1 ? last.t : Math.max(last.t, tVid + 0.6);
    if (list.length > 1) tVid = Math.min(tVid, tDone - 0.6);
    tRun = Math.min(tRun, tVid - 0.5);
    out.push({ t: tRun, type: "rollout", data: { plan_id, rollout: { seed: r.seed, status: "running", started_at: r.started_at } } });
    if (r.status === "error") {
      out.push({ t: tVid, type: "rollout", data: { plan_id, rollout: r } });
      return;
    }
    log(tVid + 0.01, `FastPAN2 ${plan_id}·seed ${r.seed} ${r.cached ? "served from cache" : `imagined in ${(r.latency_s ?? 0).toFixed(1)} s`} → blind judge`, plan_id);
    if (r.valid === false) log(tDone + 0.01, `Judge flagged ${plan_id}·seed ${r.seed} invalid: commanded push not seen or physics broke`, plan_id);
    out.push({ t: tVid, type: "rollout", data: { plan_id, rollout: { seed: r.seed, status: "judging", started_at: r.started_at, video_url: r.video_url, latency_s: r.latency_s, cached: r.cached } } });
    out.push({ t: tDone, type: "rollout", data: { plan_id, rollout: r } });
  });
  referees.forEach((list, plan_id) => {
    const last = list[list.length - 1];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ref = (last.data as any).referee as NonNullable<Plan["referee"]>;
    const withOutcome = list.find((e) => (e.data as { referee?: { outcome?: unknown } }).referee?.outcome) ?? last;
    out.push({ t: list[0].t, type: "referee", data: { plan_id, referee: { status: "running" } } });
    if (ref.outcome) {
      const { video_url: _v, ...rest } = ref;
      void _v;
      const tKnown = withOutcome === last && list.length > 1 ? list[1].t : withOutcome.t;
      out.push({ t: tKnown, type: "referee", data: { plan_id, referee: { ...rest, status: "rendering" } } });
      log(tKnown + 0.01, `Physics settled for ${plan_id}: rule ${ref.passes ? "holds" : "breaks"} → prediction ${ref.correct == null ? "not scored (ASK)" : ref.correct ? "correct" : "WRONG"}`, plan_id);
      out.push({ t: Math.max(last.t, tKnown + 0.5), type: "referee", data: { plan_id, referee: ref } });
      log(Math.max(last.t, tKnown + 0.5) + 0.01, `Blender rendered referee clip ${plan_id}`, plan_id);
    } else {
      out.push({ t: last.t, type: "referee", data: { plan_id, referee: ref } });
    }
  });
  // stable sort by time, keeping original order for ties
  return out.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i).map((x) => x.e);
}
