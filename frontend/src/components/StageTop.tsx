import { motion } from "framer-motion";
import { Check, ClipboardCheck, FastForward, LockKeyhole, Play, RotateCcw, Skull, Target } from "lucide-react";
import { useEffect, useState } from "react";
import { getDemoSpeed, onDemoSpeed, setDemoSpeed } from "../api/demo";
import { imaginationDone, scoreSummary } from "../api/reduce";
import type { Run } from "../api/types";
import { useApp } from "../state/app";
import { isActed, useRun } from "../state/run";
import { clock, cx, shortHash } from "../lib/format";
import { useNow } from "../lib/hooks";
import { ModeBadge } from "./Chrome";
import { Button } from "./ui";

export function PredicateChips({ run }: { run: Run | null }) {
  if (!run?.predicate?.text) {
    return (
      <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-faint">
        <Target className="size-3.5 text-real/70" />
        {run ? (
          <>
            Compiling rule → predicate<span className="animate-blink">_</span>
          </>
        ) : (
          "The rule you type becomes a checkable predicate"
        )}
      </div>
    );
  }
  const parts = run.predicate.text.split(/\s+(AND|OR|∧|∨)\s+/);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5" title={JSON.stringify(run.predicate.json)}>
      <span className="label-xs mr-1 text-real/80">Rule ▸</span>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="font-mono text-[10px] font-semibold tracking-[0.2em] text-real">
            {p === "∧" ? "AND" : p === "∨" ? "OR" : p}
          </span>
        ) : (
          <motion.span
            key={i}
            initial={{ opacity: 0, y: 4, filter: "blur(3px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ delay: i * 0.06 }}
            className={cx(
              "rounded-[2px] border px-2 py-[3px] font-mono text-[12px]",
              /^(NOT|not)\b|nothing|none/.test(p) ? "border-block/35 bg-block/[0.08] text-[#ffc2cb]" : "border-[rgba(150,200,255,0.18)] bg-[rgba(150,200,255,0.05)] text-fg",
            )}
          >
            {p}
          </motion.span>
        ),
      )}
    </div>
  );
}

export function DeliberationMeter({ run }: { run: Run | null }) {
  const { health } = useApp();
  const { startedAt, imaginedAt } = useRun();
  const active = !!run && !imaginedAt && run.status !== "error";
  const now = useNow(active, 100);
  const elapsed = startedAt ? ((imaginedAt ?? now) - startedAt) / 1000 : 0;
  const b = health?.bucket;
  const cap = Math.max(1, Math.round(b?.capacity ?? 8));
  const total = run?.plans.reduce((n, p) => n + p.rollouts.length, 0) ?? 0;
  const done = run?.plans.reduce((n, p) => n + p.rollouts.filter((r) => r.status === "done" || r.status === "error").length, 0) ?? 0;
  const running = run?.plans.reduce((n, p) => n + p.rollouts.filter((r) => r.status === "running").length, 0) ?? 0;
  return (
    <div className="flex shrink-0 items-center gap-5">
      <div title={`Reactor token bucket: ${b ? b.tokens.toFixed(2) : "?"} / ${cap} tokens · refill every ${b?.refill_s ?? "?"} s · ${b?.queued ?? 0} queued`}>
        <div className="label-xs mb-1.5 flex items-center justify-between gap-3">
          <span>Reactor bucket</span>
          <span className="num normal-case tracking-normal text-dim">
            {b ? b.tokens.toFixed(1) : "–"}/{cap}
            {b?.queued ? <span className="text-dream-soft"> · {b.queued} queued</span> : null}
          </span>
        </div>
        <div className="flex gap-[3px]">
          {Array.from({ length: cap }).map((_, i) => {
            const fill = Math.max(0, Math.min(1, (b?.tokens ?? 0) - i));
            return (
              <div key={i} className="relative h-[10px] w-6 overflow-hidden rounded-[1px] border border-dream/20 bg-dream/[0.05]">
                <motion.div
                  className="absolute inset-y-0 left-0 bg-[repeating-linear-gradient(90deg,#ff5a1f_0_3px,#ff8a5c_3px_4px)]"
                  animate={{ width: `${fill * 100}%` }}
                  transition={{ duration: 0.4 }}
                  style={{ boxShadow: "0 0 10px rgba(255,90,31,0.8)" }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="h-9 w-px bg-gradient-to-b from-transparent via-white/15 to-transparent" />
      <div>
        <div className="label-xs mb-1">Futures</div>
        <div className="num text-[20px] font-medium leading-none">
          <span className={running ? "glow-dream" : ""}>{done}</span>
          <span className="text-[13px] text-faint">/{total || "–"}</span>
          {running > 0 && <span className="ml-1.5 align-middle font-mono text-[9.5px] uppercase tracking-[0.14em] text-dream-soft">{running} live</span>}
        </div>
      </div>
      <div className="min-w-[86px]">
        <div className="label-xs mb-1">Deliberation</div>
        <div className={cx("num text-[20px] font-medium leading-none", active ? "chroma text-fg" : "text-dim")}>
          {elapsed ? elapsed.toFixed(1) : "0.0"}
          <span className="ml-0.5 text-[12px] text-faint">s</span>
        </div>
      </div>
    </div>
  );
}

function DemoSpeed() {
  const { api } = useApp();
  const [s, setS] = useState(getDemoSpeed());
  useEffect(() => onDemoSpeed(setS), []);
  if (api.mode !== "demo") return null;
  const opts = [1, 4, 12];
  return (
    <div className="flex items-center gap-0.5 rounded-[3px] border border-[rgba(150,200,255,0.12)] bg-black/40 p-0.5" title="Replay speed (demo mode)">
      <FastForward className="mx-1 size-3 text-faint" />
      {opts.map((o) => (
        <button
          key={o}
          onClick={() => setDemoSpeed(o)}
          aria-pressed={s === o}
          className={cx("rounded-[2px] px-1.5 py-0.5 font-mono text-[10px]", s === o ? "bg-real/15 text-real" : "text-faint hover:text-dim")}
        >
          {o}×
        </button>
      ))}
    </div>
  );
}

const STEPS = ["Plan", "Imagine", "Gate", "Lock", "Act", "Score"] as const;

/** Six-stage pipeline rail: the whole loop at a glance (readable from the back of the room). */
function PhaseRail({ step, error }: { step: number; error?: boolean }) {
  return (
    <div className="flex shrink-0 items-center" aria-label={`Phase: ${STEPS[Math.max(0, step - 1)] ?? "ready"}`}>
      {STEPS.map((s, i) => {
        const n = i + 1;
        const state = n < step ? "done" : n === step ? "now" : "todo";
        const dream = i <= 2;
        const col = error && state === "now" ? "#ff3d5a" : dream ? "#ff5a1f" : "#5ce1ff";
        return (
          <div key={s} className="flex items-center">
            {i > 0 && <span className="h-px w-3 xl:w-4" style={{ background: state === "todo" ? "rgba(150,200,255,0.15)" : col, boxShadow: state === "todo" ? "none" : `0 0 6px ${col}` }} />}
            <span
              className={cx(
                "relative flex h-6 items-center gap-1 rounded-[2px] border px-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] transition-colors",
                state === "todo" && "border-[rgba(150,200,255,0.12)] text-faint",
              )}
              style={
                state === "todo"
                  ? undefined
                  : {
                      borderColor: state === "now" ? col : `${col}55`,
                      color: state === "now" ? "#03050a" : col,
                      background: state === "now" ? col : `${col}14`,
                      boxShadow: state === "now" ? `0 0 16px -2px ${col}` : "none",
                    }
              }
            >
              {state === "now" && !error && step < 6 && <span className="absolute -inset-[3px] animate-pulse rounded-[2px] border" style={{ borderColor: `${col}88` }} />}
              <span className={state === "now" ? "opacity-60" : ""}>{n}</span>
              {state === "done" && <Check className="size-2.5" strokeWidth={3.5} />}
              <span className={state === "now" ? "" : "hidden 2xl:inline"}>{s}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ActionBar({ onTruth }: { onTruth: () => void }) {
  const { api } = useApp();
  const { run, canLock, lock, act, busy, reset, rehearse, setObjective, actedIds } = useRun();
  const done = imaginationDone(run);
  const plans = run?.plans ?? [];
  const unacted = plans.filter((p) => !isActed(p, actedIds)).map((p) => p.plan_id as string);
  const acted = plans.filter((p) => isActed(p, actedIds));
  const refDone = acted.filter((p) => p.referee?.status === "error" || (p.referee?.outcome && p.referee.status !== "pending" && p.referee.status !== "running")).length;
  const doomed = plans.find((p) => p.verdict === "BLOCK" && !isActed(p, actedIds));
  const selected = plans.find((p) => p.plan_id === run?.selected_plan_id && !isActed(p, actedIds));
  const isPhoto = run?.scene.kind === "photo";
  const score = run?.summary?.total ? run.summary : scoreSummary(run);
  const totalRollouts = plans.reduce((n, p) => n + p.rollouts.length, 0);
  const doneRollouts = plans.reduce((n, p) => n + p.rollouts.filter((r) => r.status === "done" || r.status === "error").length, 0);

  let step = 0;
  let phase: React.ReactNode;
  if (!run) phase = <span className="text-dim">Ready. Type an objective and rehearse — nothing moves until you lock.</span>;
  else if (run.status === "error") {
    step = !plans.length ? 1 : !done ? 2 : 3;
    phase = <span className="text-[#ff9aa9]">Run failed: {run.error ?? "unknown error"}</span>;
  } else if (!plans.length) {
    step = 1;
    phase = <PhaseText label="Planning" sub="reasoner proposing diverse ActionSpecs" />;
  } else if (!done) {
    step = 2;
    phase = (
      <div className="flex min-w-0 items-center gap-3">
        <PhaseText label="Imagining" sub={`${doneRollouts}/${totalRollouts} judged`} />
        <div className="h-[3px] w-28 shrink-0 overflow-hidden bg-white/8">
          <motion.div className="h-full bg-dream" animate={{ width: `${totalRollouts ? (doneRollouts / totalRollouts) * 100 : 0}%` }} style={{ boxShadow: "0 0 10px #FF5A1F" }} />
        </div>
      </div>
    );
  } else if (!run.lock) {
    step = 3;
    phase = (
      <span className="text-fg">
        All futures judged. <span className="text-dim">Lock predictions before anything moves.</span>
      </span>
    );
  } else if (!acted.length) {
    step = 4;
    phase = (
      <span className="flex items-center gap-2 font-mono text-[11.5px] text-real">
        <LockKeyhole className="size-3.5" /> locked {clock(run.lock.locked_at)} · {shortHash(run.lock.hash, 6)}
      </span>
    );
  } else if (refDone < acted.length) {
    step = 5;
    phase = <PhaseText label="Acting" sub={`referee ${refDone}/${acted.length} settled`} real />;
  } else {
    step = 6;
    phase = (
      <span className="flex items-center gap-2">
        <span className="num chroma text-[22px] font-semibold leading-none">
          {score.correct}
          <span className="text-[14px] text-faint">/{score.total}</span>
        </span>
        <span className="text-dim">
          correct{unacted.length ? ` · ${unacted.length} not run` : ""}
          {acted.some((p) => p.referee?.status === "rendering") && <span className="text-faint"> · rendering clips…</span>}
        </span>
      </span>
    );
  }

  return (
    <div className="flex min-h-[44px] items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <PhaseRail step={step} error={run?.status === "error"} />
        <div className="min-w-0 truncate text-[13px]">{phase}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <DemoSpeed />
        {run?.replay && api.mode === "live" && <ModeBadge replay />}
        {run && !run.lock && (
          <motion.div animate={canLock ? { scale: [1, 1.03, 1] } : {}} transition={{ repeat: Infinity, duration: 1.8 }}>
            <Button variant="primary" onClick={lock} disabled={!canLock} loading={busy === "lock"} icon={<LockKeyhole className="size-4" />} kbd="L">
              Lock predictions
            </Button>
          </motion.div>
        )}
        {run?.lock && isPhoto && (
          <Button variant="primary" onClick={onTruth} icon={<ClipboardCheck className="size-4" />}>
            Enter ground truth
          </Button>
        )}
        {run?.lock && !isPhoto && unacted.length > 0 && (
          <>
            {doomed && (
              <Button variant="danger" onClick={() => act([doomed.plan_id])} disabled={busy === "act"} icon={<Skull className="size-3.5" />} title={`Run the doomed one (${doomed.plan_id})`}>
                Run doomed ({doomed.plan_id})
              </Button>
            )}
            {selected && unacted.length > 1 && (
              <Button onClick={() => act([selected.plan_id])} disabled={busy === "act"} title={`Run selected only (${selected.plan_id})`}>
                Selected only ({selected.plan_id})
              </Button>
            )}
            <Button variant="real" onClick={() => act(acted.length ? unacted : "all")} loading={busy === "act"} icon={<Play className="size-4" />} kbd="A">
              {acted.length ? `Run remaining ${unacted.length}` : plans.length === 1 ? "Run reality" : `Run all ${plans.length === 4 ? "four" : plans.length}`}
            </Button>
          </>
        )}
        {run && (run.status === "scored" || run.status === "error" || (run.lock && !unacted.length && refDone === acted.length)) && (
          <Button
            onClick={() => {
              const o = run.objective;
              reset();
              setObjective(o);
            }}
            icon={<RotateCcw className="size-3.5" />}
          >
            New rehearsal
          </Button>
        )}
        {run && !run.lock && run.status === "error" && (
          <Button variant="primary" onClick={() => rehearse()} icon={<RotateCcw className="size-3.5" />}>
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}

function PhaseText({ label, sub, real }: { label: string; sub: string; real?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="relative flex size-2 shrink-0">
        <span className={cx("absolute inset-0 animate-ping rounded-full opacity-60", real ? "bg-real" : "bg-dream")} />
        <span className={cx("relative size-2 rounded-full", real ? "bg-real" : "bg-dream")} />
      </span>
      <span className={cx("font-mono text-[11.5px] font-semibold uppercase tracking-[0.16em]", real ? "text-real" : "text-dream-soft")}>{label}</span>
      <span className="truncate font-mono text-[11px] text-dim">{sub}</span>
    </span>
  );
}
