import { motion } from "framer-motion";
import { ClipboardCheck, FastForward, LockKeyhole, Play, RotateCcw, Skull, Target } from "lucide-react";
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
      <div className="flex items-center gap-2 text-[12px] text-faint">
        <Target className="size-3.5" />
        {run ? "Compiling rule → predicate…" : "The rule you type becomes a checkable predicate."}
      </div>
    );
  }
  const parts = run.predicate.text.split(/\s+(AND|OR|∧|∨)\s+/);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5" title={JSON.stringify(run.predicate.json)}>
      <span className="label-xs mr-1">Rule</span>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="font-mono text-[10px] font-semibold tracking-[0.14em] text-accent">
            {p === "∧" ? "AND" : p === "∨" ? "OR" : p}
          </span>
        ) : (
          <motion.span
            key={i}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            className={cx(
              "rounded-md border px-2 py-[3px] font-mono text-[11.5px]",
              /^(NOT|not)\b|nothing|none/.test(p) ? "border-block/25 bg-block/[0.07] text-[#fecaca]" : "border-white/10 bg-white/[0.04] text-fg",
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
    <div className="flex items-center gap-4">
      <div title={`Reactor token bucket: ${b ? b.tokens.toFixed(2) : "?"} / ${cap} tokens · refill every ${b?.refill_s ?? "?"} s · ${b?.queued ?? 0} queued`}>
        <div className="label-xs mb-1 flex items-center justify-between gap-3">
          <span>Reactor bucket</span>
          <span className="num normal-case tracking-normal text-dim">
            {b ? b.tokens.toFixed(1) : "–"}/{cap}
            {b?.queued ? <span className="text-accent-soft"> · {b.queued} queued</span> : null}
          </span>
        </div>
        <div className="flex gap-[3px]">
          {Array.from({ length: cap }).map((_, i) => {
            const fill = Math.max(0, Math.min(1, (b?.tokens ?? 0) - i));
            return (
              <div key={i} className="relative h-2 w-5 overflow-hidden rounded-[3px] bg-white/[0.07]">
                <motion.div className="absolute inset-y-0 left-0 bg-accent" animate={{ width: `${fill * 100}%` }} transition={{ duration: 0.4 }} style={{ boxShadow: "0 0 8px rgba(255,90,31,0.7)" }} />
              </div>
            );
          })}
        </div>
      </div>
      <div className="h-8 w-px bg-white/8" />
      <div>
        <div className="label-xs mb-0.5">Futures</div>
        <div className="num text-[15px] leading-none">
          {done}
          <span className="text-faint">/{total || "–"}</span>
          {running > 0 && <span className="ml-1.5 text-[10px] text-accent-soft">{running} live</span>}
        </div>
      </div>
      <div>
        <div className="label-xs mb-0.5">Deliberation</div>
        <div className={cx("num text-[15px] leading-none", active ? "text-fg" : "text-dim")}>
          {elapsed ? elapsed.toFixed(1) : "0.0"}
          <span className="ml-0.5 text-[11px] text-faint">s</span>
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
    <div className="flex items-center gap-0.5 rounded-lg border border-white/8 bg-black/30 p-0.5" title="Replay speed (demo mode)">
      <FastForward className="mx-1 size-3 text-faint" />
      {opts.map((o) => (
        <button
          key={o}
          onClick={() => setDemoSpeed(o)}
          className={cx("rounded-md px-1.5 py-0.5 font-mono text-[10px]", s === o ? "bg-white/10 text-fg" : "text-faint hover:text-dim")}
        >
          {o}×
        </button>
      ))}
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

  let phase: React.ReactNode;
  if (!run) phase = <span className="text-dim">Ready. Type an objective and rehearse — nothing moves until you lock.</span>;
  else if (run.status === "error") phase = <span className="text-[#fca5a5]">Run failed: {run.error ?? "unknown error"}</span>;
  else if (!plans.length) phase = <PhaseText label="Planning" sub="Conceptual reasoner proposing diverse ActionSpecs" />;
  else if (!done)
    phase = (
      <div className="flex min-w-0 items-center gap-3">
        <PhaseText label="Imagining" sub={`${doneRollouts}/${totalRollouts} futures judged`} />
        <div className="h-1 w-40 overflow-hidden rounded-full bg-white/8">
          <motion.div className="h-full bg-accent" animate={{ width: `${totalRollouts ? (doneRollouts / totalRollouts) * 100 : 0}%` }} style={{ boxShadow: "0 0 10px #FF5A1F" }} />
        </div>
      </div>
    );
  else if (!run.lock) phase = <span className="text-fg">All futures judged. <span className="text-dim">Lock the predictions before anything happens.</span></span>;
  else if (!acted.length)
    phase = (
      <span className="flex items-center gap-2 font-mono text-[11.5px] text-accent-soft">
        <LockKeyhole className="size-3.5" /> locked {clock(run.lock.locked_at)} · sha256 {shortHash(run.lock.hash, 6)}
        <span className="text-faint">prev {shortHash(run.lock.prev_hash, 4)}</span>
      </span>
    );
  else if (refDone < acted.length) phase = <PhaseText label="Acting" sub={`referee ${refDone}/${acted.length} settled · rendering clips`} />;
  else
    phase = (
      <span className="flex items-center gap-2">
        <span className="num text-[18px] font-semibold">
          {score.correct}
          <span className="text-faint">/{score.total}</span>
        </span>
        <span className="text-dim">
          predictions correct{unacted.length ? ` · ${unacted.length} not run` : ""}
          {acted.some((p) => p.referee?.status === "rendering") && <span className="text-faint"> · rendering referee clips…</span>}
        </span>
      </span>
    );

  return (
    <div className="flex min-h-[44px] items-center justify-between gap-3">
      <div className="min-w-0 truncate text-[13px]">{phase}</div>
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
              <Button variant="danger" onClick={() => act([doomed.plan_id])} disabled={busy === "act"} icon={<Skull className="size-3.5" />}>
                Run the doomed one ({doomed.plan_id})
              </Button>
            )}
            {selected && unacted.length > 1 && (
              <Button onClick={() => act([selected.plan_id])} disabled={busy === "act"}>
                Run selected only ({selected.plan_id})
              </Button>
            )}
            <Button variant="primary" onClick={() => act(acted.length ? unacted : "all")} loading={busy === "act"} icon={<Play className="size-4" />} kbd="A">
              {acted.length ? `Run remaining ${unacted.length}` : plans.length === 1 ? "Run reality" : `Run all ${plans.length === 4 ? "four" : plans.length} realities`}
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

function PhaseText({ label, sub }: { label: string; sub: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="relative flex size-2">
        <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" />
        <span className="relative size-2 rounded-full bg-accent" />
      </span>
      <span className="font-medium">{label}</span>
      <span className="text-dim">{sub}</span>
    </span>
  );
}
