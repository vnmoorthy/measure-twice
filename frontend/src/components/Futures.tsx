import { motion, useAnimationControls } from "framer-motion";
import { Check, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Plan, Run } from "../api/types";
import { useApp } from "../state/app";
import { isActed, useRun } from "../state/run";
import { cx } from "../lib/format";
import { Clip, JsonView, OutcomeChips, PassDot, VerdictChip, summarize, useSyncedVideos } from "./bits";
import { LintBadges, PlanCard, SpecChips, labelMap } from "./PlanCard";
import { BrandMedia } from "./Backdrop";
import { LockCeremony } from "./LockCeremony";
import { Button, Kbd, Modal } from "./ui";

const LETTERS = ["A", "B", "C", "D"];

function GhostCard({ letter, i, planning }: { letter: string; i: number; planning: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.06 }}
      className={cx("hud relative flex min-h-0 flex-col overflow-hidden", !planning && "bg-transparent backdrop-blur-none")}
      style={{ ["--hc" as string]: planning ? "rgba(255,120,60,0.7)" : "rgba(150,210,255,0.35)", borderStyle: "dashed" }}
    >
      <div className="flex h-12 items-center gap-2.5 px-3">
        <div className="grid size-8 place-items-center rounded-[2px] border border-[rgba(150,200,255,0.18)] font-mono text-[16px] font-bold text-faint">{letter}</div>
        {planning ? (
          <div className="h-3 w-40 overflow-hidden rounded-[1px] bg-dream/[0.08]">
            <div className="shimmer-sweep dream relative h-full" />
          </div>
        ) : (
          <span className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-faint">Future {letter}</span>
        )}
      </div>
      <div className="relative mx-2 mb-2 flex-1 overflow-hidden rounded-[2px] border border-[rgba(150,200,255,0.06)] bg-black/25">
        {planning && (
          <>
            <div className="holo-grid" />
            <div className="holo-lines" />
            <div className="shimmer-sweep dream" />
          </>
        )}
        <div className={cx("absolute inset-0 grid place-items-center font-mono text-[10px] uppercase tracking-[0.2em]", planning ? "text-dream-soft" : "text-faint")}>
          {planning ? (
            <span>
              reasoner drafting plan {letter}
              <span className="animate-blink">_</span>
            </span>
          ) : (
            "not yet imagined"
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function FuturesGrid() {
  const { run, lockFlash } = useRun();
  const controls = useAnimationControls();
  useEffect(() => {
    if (!lockFlash) return;
    void controls.start({ x: [0, -9, 8, -5, 4, -2, 0], y: [0, 3, -3, 2, -1, 0, 0], transition: { duration: 0.5, delay: 0.12 } });
  }, [lockFlash, controls]);

  const plans = run?.plans ?? [];
  const single = plans.length === 1 || (run?.preflight && plans.length <= 1);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <motion.div animate={controls} className="relative min-h-0 flex-1">
      {!run && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {/* cinematic Blender backdrop behind the empty stage only */}
          <BrandMedia
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: 0.5, filter: "blur(1.5px) brightness(0.7) saturate(1.1)", maskImage: "radial-gradient(ellipse 75% 70% at 50% 50%, black 30%, transparent 100%)", WebkitMaskImage: "radial-gradient(ellipse 75% 70% at 50% 50%, black 30%, transparent 100%)" }}
          />
          <div className="absolute inset-0 grid place-items-center">
            <motion.div
              initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ delay: 0.3, duration: 0.5 }}
              className="hud ticks-top bg-[#03050a]/80 px-8 py-6 text-center"
              style={{ ["--hl" as string]: "18px" }}
            >
              <div className="label-xs text-real">Standby · awaiting objective</div>
              <div className="chroma mt-2 text-[22px] font-semibold uppercase tracking-[0.18em]">Four futures will be imagined here</div>
              <div className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-dim">
                Each plan is compiled to a PAN 2 caption, <span className="text-dream-soft">imagined twice</span>, judged blind, gated, hash-locked — then <span className="text-real">physics</span> grades it.
              </div>
              <div className="mt-4 flex items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                Press <Kbd>R</Kbd> to rehearse
              </div>
            </motion.div>
          </div>
        </div>
      )}

      <div className={cx("grid h-full min-h-[560px] gap-3", single ? "grid-cols-1 grid-rows-1" : "grid-cols-2 grid-rows-2")}>
        {plans.length
          ? plans.map((p, i) => <PlanCard key={`${run!.id}-${p.plan_id}`} plan={p} index={i} run={run!} />)
          : (run?.preflight ? ["A"] : LETTERS).map((l, i) => <GhostCard key={l} letter={l} i={i} planning={!!run} />)}
      </div>
    </motion.div>
    <LockCeremony flash={lockFlash} lock={run?.lock} />
    </div>
  );
}

export function FocusModal() {
  const { run, focus, setFocus } = useRun();
  const plan = run?.plans.find((p) => p.plan_id === focus) ?? null;
  return (
    <Modal
      open={!!plan}
      onClose={() => setFocus(null)}
      wide
      title={
        plan ? (
          <span className="flex items-center gap-2.5">
            <span className="grid size-7 place-items-center rounded-[2px] bg-dream font-mono text-[13px] font-bold text-[#140600] shadow-[0_0_14px_-2px_rgba(255,90,31,0.9)]">{plan.plan_id}</span>
            {plan.label}
          </span>
        ) : null
      }
      subtitle={plan?.spec.rationale}
    >
      {plan && run && <FocusBody plan={plan} run={run} />}
    </Modal>
  );
}

function FocusBody({ plan, run }: { plan: Plan; run: Run }) {
  const { api } = useApp();
  const labels = useMemo(() => labelMap(run), [run]);
  const { actedIds } = useRun();
  const ref = isActed(plan, actedIds) ? plan.referee : undefined;
  const srcs = [...plan.rollouts.map((r) => api.media(r.video_url)), ref?.status === "done" ? api.media(ref.video_url) : undefined];
  const register = useSyncedVideos(srcs.join("|"));
  const poster = api.media(plan.first_frame_url) ?? api.media(run.scene.first_frame_url);
  const cols = plan.rollouts.length + (ref ? 1 : 0);
  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <SpecChips plan={plan} labels={labels} />
        {plan.verdict && <VerdictChip verdict={plan.verdict} size="lg" />}
        {plan.reason && <span className="text-[12.5px] text-dim">{plan.reason}</span>}
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(1, cols)}, minmax(0, 1fr))` }}>
        {plan.rollouts.map((r, i) => (
          <div key={r.seed} className="hud hud-dream hud-flat overflow-hidden bg-black">
            <div className="relative aspect-[1248/704]">
              {r.video_url ? <Clip src={srcs[i]} register={register(i)} poster={poster} /> : poster && <img src={poster} className="h-full w-full object-cover opacity-50" alt="" />}
            </div>
            <div className="space-y-1.5 p-2.5">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="uppercase tracking-[0.1em] text-dream-soft">Dream · seed {r.seed}</span>
                <span className="text-dim">{r.cached ? "cached" : r.latency_s ? `${r.latency_s.toFixed(1)} s` : r.status}</span>
              </div>
              <OutcomeChips outcome={r.outcome} labels={labels} max={5} />
              <div className="flex items-center gap-1.5 text-[11px] text-dim">
                <PassDot pass={r.passes} /> rule {r.passes == null ? "—" : r.passes ? "holds" : "breaks"}
                {r.valid === false && <span className="text-ask">· invalid (push skipped / physics broke)</span>}
              </div>
              {r.outcome?.notes && <p className="text-[11px] leading-relaxed text-faint">{r.outcome.notes}</p>}
            </div>
          </div>
        ))}
        {ref && (
          <div className="hud hud-real hud-flat overflow-hidden bg-black">
            <div className="relative aspect-[1248/704]">
              {ref.status === "done" && ref.video_url ? (
                <Clip src={srcs[plan.rollouts.length]} register={register(plan.rollouts.length)} />
              ) : (
                <div className="relative h-full w-full">
                  {poster && <img src={poster} className="h-full w-full object-cover opacity-30 grayscale" alt="" />}
                  <div className="holo-sweep real" />
                  <div className="absolute inset-0 grid place-items-center font-mono text-[10px] uppercase tracking-[0.16em] text-real">rendering reality</div>
                </div>
              )}
            </div>
            <div className="space-y-1.5 p-2.5">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="uppercase tracking-[0.1em] text-real">Reality · MuJoCo referee</span>
                {ref.correct != null && (
                  <span className={cx("flex items-center gap-1", ref.correct ? "text-go" : "text-block")}>
                    {ref.correct ? <Check className="size-3" /> : <X className="size-3" />} {ref.correct ? "predicted" : "missed"}
                  </span>
                )}
              </div>
              <OutcomeChips outcome={ref.outcome} labels={labels} max={5} />
              <div className="flex items-center gap-1.5 text-[11px] text-dim">
                <PassDot pass={ref.passes} /> rule {ref.passes == null ? "—" : ref.passes ? "holds" : "breaks"}
                {ref.judge_passes != null && (
                  <span className="text-faint">
                    · blind judge on this clip: {ref.judge_passes ? "pass" : "fail"} {ref.judge_passes === ref.passes ? "(agrees)" : "(disagrees)"}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
        <div className="space-y-3">
          <div className="label-xs">Photo-only VLM baseline (no world model)</div>
          {plan.baseline ? (
            <div className="rounded-[2px] border border-[rgba(150,200,255,0.1)] bg-[rgba(150,200,255,0.03)] p-3 text-[12px] text-dim">
              <div className="mb-1.5 flex items-center gap-1.5">
                <PassDot pass={plan.baseline.passes} /> predicts rule {plan.baseline.passes ? "holds" : "breaks"}
              </div>
              {summarize(plan.baseline.outcome, labels)}
              {plan.baseline.outcome.notes && <p className="mt-1.5 text-[11px] text-faint">{plan.baseline.outcome.notes}</p>}
            </div>
          ) : (
            <div className="text-[12px] text-faint">pending</div>
          )}
          {ref?.distribution && (
            <>
              <div className="label-xs">Referee distribution (perturbed physics)</div>
              <div className="rounded-[2px] border border-[rgba(150,200,255,0.1)] bg-[rgba(150,200,255,0.03)] p-3">
                {Object.entries(ref.distribution).map(([id, d]) => (
                  <div key={id} className="flex items-center gap-2 py-0.5 text-[11px]">
                    <span className="w-28 truncate text-dim">{labels[id] ?? id}</span>
                    {Object.entries(d).map(([k, v]) => (
                      <span key={k} className={cx("num", v > 0.5 ? "text-fg" : "text-faint")}>
                        {k} {(v * 100).toFixed(0)}%
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="label-xs">PAN 2 caption</span>
            <LintBadges lintOk={plan.lint?.ok && !plan.lint.banned?.length} schemaOk={!plan.lint?.schema_errors?.length} banned={plan.lint?.banned} schema={plan.lint?.schema_errors} />
          </div>
          <div className="max-h-[320px] overflow-auto rounded-[2px] border border-[rgba(150,200,255,0.1)] bg-black/50 p-3">
            <JsonView value={plan.caption} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function HumanTruthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, human, busy } = useRun();
  const [planId, setPlanId] = useState<string>("A");
  const [vals, setVals] = useState<Record<string, { moved: boolean; toppled: boolean; off_table: boolean }>>({});
  const objs = run?.scene.objects ?? [];
  useEffect(() => {
    if (open && run) {
      const first = run.plans.find((p) => p.referee?.status !== "done") ?? run.plans[0];
      if (first) setPlanId(first.plan_id);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setVals(Object.fromEntries(objs.map((o) => [o.id, { moved: false, toppled: false, off_table: false }])));
  }, [planId, run?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!run) return null;
  const submit = async () => {
    const ok = await human({ plan_id: planId, outcome: { objects: vals } });
    if (ok) {
      const next = run.plans.find((p) => p.plan_id !== planId && p.referee?.status !== "done");
      if (next) setPlanId(next.plan_id);
      else onClose();
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Ground truth" subtitle="A person performed the plan on the real table. Mark what actually happened to each object.">
      <div className="space-y-4 p-5">
        <div className="flex gap-1">
          {run.plans.map((p) => (
            <button
              key={p.plan_id}
              onClick={() => setPlanId(p.plan_id)}
              className={cx(
                "flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[12px]",
                planId === p.plan_id ? "border-real/50 bg-real/10 text-fg" : "border-white/10 text-dim",
              )}
            >
              {p.plan_id}
              {p.referee?.status === "done" && <Check className="size-3 text-go" />}
            </button>
          ))}
        </div>
        <div className="text-[12px] text-dim">{run.plans.find((p) => p.plan_id === planId)?.label}</div>
        <table className="w-full text-[12px]">
          <thead>
            <tr className="label-xs text-left">
              <th className="pb-2 font-normal">Object</th>
              <th className="pb-2 text-center font-normal">Moved</th>
              <th className="pb-2 text-center font-normal">Toppled</th>
              <th className="pb-2 text-center font-normal">Off table</th>
            </tr>
          </thead>
          <tbody>
            {objs.map((o) => (
              <tr key={o.id} className="border-t border-[rgba(150,200,255,0.08)]">
                <td className="py-2">{o.label}</td>
                {(["moved", "toppled", "off_table"] as const).map((k) => (
                  <td key={k} className="text-center">
                    <input
                      type="checkbox"
                      className="size-4 accent-[#5CE1FF]"
                      checked={!!vals[o.id]?.[k]}
                      onChange={(e) => setVals((v) => ({ ...v, [o.id]: { ...v[o.id], [k]: e.target.checked } }))}
                      aria-label={`${o.label} ${k}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy === "human"}>
            Submit truth for plan {planId}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
