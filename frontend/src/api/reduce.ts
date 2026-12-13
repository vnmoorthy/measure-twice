import type { Plan, Run, RunEvent, RunStatus } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

function patchPlan(run: Run, planId: string, fn: (p: Plan) => Plan): Run {
  return { ...run, plans: run.plans.map((p) => (p.plan_id === planId ? fn(p) : p)) };
}

/** Merge one SSE event into a Run. Tolerant of both `{key: value}` envelopes and bare payloads. */
export function applyEvent(run: Run | null, ev: RunEvent): Run | null {
  const d: any = ev.data ?? {};
  if (ev.type === "snapshot") {
    const snap = (d.run ?? d) as Run;
    return snap && snap.id ? snap : run;
  }
  if (!run) return run;
  switch (ev.type) {
    case "status": {
      const status = (typeof d === "string" ? d : d.status) as RunStatus | undefined;
      return status ? { ...run, status, error: d.error ?? run.error } : run;
    }
    case "predicate": {
      const predicate = d.predicate ?? d;
      return predicate && (predicate.text || predicate.json) ? { ...run, predicate } : run;
    }
    case "plans": {
      const plans = (Array.isArray(d) ? d : d.plans) as Plan[] | undefined;
      if (!plans) return run;
      // keep any richer local state for plans we already know
      const merged = plans.map((np) => {
        const old = run.plans.find((p) => p.plan_id === np.plan_id);
        return old ? { ...old, ...np, rollouts: np.rollouts?.length ? np.rollouts : old.rollouts } : np;
      });
      return { ...run, plans: merged };
    }
    case "rollout": {
      const r = d.rollout;
      if (!d.plan_id || !r) return run;
      return patchPlan(run, d.plan_id, (p) => {
        const exists = p.rollouts.some((x) => x.seed === r.seed);
        return {
          ...p,
          rollouts: exists
            ? p.rollouts.map((x) => (x.seed === r.seed ? { ...x, ...r } : x))
            : [...p.rollouts, r].sort((a, b) => a.seed - b.seed),
        };
      });
    }
    case "plan_frame":
      return d.plan_id ? patchPlan(run, d.plan_id, (p) => ({ ...p, first_frame_url: d.first_frame_url })) : run;
    case "scored":
      return d.summary ? { ...run, summary: d.summary } : run;
    case "baseline":
      return d.plan_id ? patchPlan(run, d.plan_id, (p) => ({ ...p, baseline: d.baseline })) : run;
    case "verdict":
      return d.plan_id
        ? patchPlan(run, d.plan_id, (p) => ({ ...p, verdict: d.verdict, reason: d.reason ?? p.reason }))
        : run;
    case "selected":
      return { ...run, selected_plan_id: d.plan_id ?? null };
    case "locked": {
      const lock = d.lock ?? d;
      return lock?.hash ? { ...run, lock, status: run.status === "acting" || run.status === "scored" ? run.status : "locked" } : run;
    }
    case "referee":
      return d.plan_id
        ? patchPlan(run, d.plan_id, (p) => ({ ...p, referee: { ...(p.referee ?? { status: "pending" }), ...d.referee } }))
        : run;
    case "error":
      return { ...run, error: d.message ?? String(d) };
    default:
      return run;
  }
}

export function imaginationDone(run: Run | null): boolean {
  if (!run || run.plans.length === 0) return false;
  return run.plans.every(
    (p) => !!p.verdict && p.rollouts.length > 0 && p.rollouts.every((r) => r.status === "done" || r.status === "error"),
  );
}

export function scoreSummary(run: Run | null): { correct: number; total: number } {
  if (!run) return { correct: 0, total: 0 };
  let correct = 0;
  let total = 0;
  for (const p of run.plans) {
    if (p.referee && (p.referee.status === "done" || p.referee.status === "rendering") && p.referee.correct != null) {
      total += 1;
      if (p.referee.correct) correct += 1;
    }
  }
  return { correct, total };
}
