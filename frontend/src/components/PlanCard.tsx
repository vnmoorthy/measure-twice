import { AnimatePresence, motion } from "framer-motion";
import { Braces, Check, CircleSlash, Crown, Maximize2, ScanEye, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Plan, Rollout, Run } from "../api/types";
import { useApp } from "../state/app";
import { isActed, useRun } from "../state/run";
import { DIST_CM, cx } from "../lib/format";
import { useNow } from "../lib/hooks";
import { playChime, playSweep } from "../lib/sound";
import {
  APPROACH_ICON,
  Clip,
  JsonView,
  LockStamp,
  OutcomeChips,
  PassDot,
  RealityStamp,
  RealityWipe,
  VerdictChip,
  summarize,
  useSyncedVideos,
} from "./bits";

export function labelMap(run: Run): Record<string, string> {
  return Object.fromEntries(run.scene.objects.map((o) => [o.id, o.label]));
}

export function SpecChips({ plan, labels, compact }: { plan: Plan; labels: Record<string, string>; compact?: boolean }) {
  const s = plan.spec;
  const Arrow = APPROACH_ICON[s.approach] ?? CircleSlash;
  const chip = "inline-flex items-center gap-1 rounded-[2px] border border-[rgba(150,200,255,0.12)] bg-[rgba(150,200,255,0.04)] px-1.5 py-[3px] text-[11px] leading-none text-fg/90 whitespace-nowrap";
  return (
    <div className={cx("flex min-w-0 items-center gap-1", compact ? "flex-nowrap overflow-hidden" : "flex-wrap")}>
      <span className={cx(chip, "font-medium text-fg")} title="target">
        <span className="max-w-[120px] truncate">{labels[s.target] ?? s.target}</span>
      </span>
      <span className={chip} title={`paddle comes from the ${s.approach}`}>
        <Arrow className="size-3 text-dream" strokeWidth={2.4} />
        from {s.approach}
      </span>
      <span className={cx(chip, "num")} title={`distance: ${s.distance}`}>
        {DIST_CM[s.distance] ?? "?"} cm
      </span>
      <span className={cx(chip, s.speed === "fast" ? "text-[#ffb08f]" : "")} title="speed">
        {s.speed}
      </span>
    </div>
  );
}

export function rolloutKey(plan: Plan, r: Rollout) {
  return `${plan.plan_id}-${r.seed}`;
}

function SeedStatus({ r, startedAt }: { r: Rollout; startedAt?: number }) {
  const now = useNow(r.status === "running", 100);
  if (r.status === "running") {
    const el = startedAt ? Math.max(0, (now - startedAt) / 1000) : 0;
    return <span className="num text-dream-soft">{el.toFixed(1)} s</span>;
  }
  if (r.status === "judging") return <span className="text-real">judging</span>;
  if (r.status === "queued") return <span className="text-faint">queued</span>;
  if (r.status === "error") return <span className="text-block">error</span>;
  return r.cached ? <span className="text-dim">cached</span> : <span className="num text-dim">{r.latency_s?.toFixed(1)} s</span>;
}

/** Placeholder while PAN 2 is imagining: plan's pre-push pose frame + shimmer + live counter. */
function Imagining({ plan, poster, startTimes }: { plan: Plan; poster?: string; startTimes: Record<string, number> }) {
  const running = plan.rollouts.some((r) => r.status === "running");
  const judging = plan.rollouts.some((r) => r.status === "judging");
  const allQueued = plan.rollouts.length === 0 || plan.rollouts.every((r) => r.status === "queued");
  const first = plan.rollouts.find((r) => r.status === "running");
  const now = useNow(running, 100);
  const el = first && startTimes[rolloutKey(plan, first)] ? (now - startTimes[rolloutKey(plan, first)]) / 1000 : 0;
  return (
    <div className="absolute inset-0 overflow-hidden">
      {poster ? (
        <img
          src={poster}
          alt=""
          className={cx("h-full w-full object-cover transition-all duration-700", allQueued ? "opacity-30 grayscale" : "opacity-45 saturate-[0.4] sepia-[0.5] hue-rotate-[-15deg]")}
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-white/[0.03] to-transparent" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/30 to-ink/50" />
      {!allQueued && (
        <>
          <div className="holo-grid" />
          <div className="holo-lines" />
          <div className="holo-noise" />
          <div className="shimmer-sweep dream" />
        </>
      )}
      {running && <div className="holo-sweep" />}
      {/* reticle */}
      {!allQueued && (
        <svg className="pointer-events-none absolute left-1/2 top-1/2 size-[132px] -translate-x-1/2 -translate-y-1/2 opacity-60" viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="46" fill="none" stroke={judging ? "#5ce1ff" : "#ff5a1f"} strokeOpacity="0.35" strokeDasharray="2 4" className="origin-center animate-[spin_12s_linear_infinite]" />
          <circle cx="50" cy="50" r="38" fill="none" stroke={judging ? "#5ce1ff" : "#ff5a1f"} strokeOpacity="0.5" strokeDasharray="30 12" className="origin-center animate-[spin_5s_linear_infinite_reverse]" />
        </svg>
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center">
        {allQueued ? (
          <>
            <div className="label-xs">{plan.rollouts.length ? "Queued · Reactor token bucket" : "Compiling caption"}</div>
            <div className="font-mono text-[11px] text-dim">waiting for a FastPAN2 slot<span className="animate-blink">_</span></div>
          </>
        ) : running ? (
          <>
            <div className="label-xs text-dream-soft">◉ Imagining in PAN 2</div>
            <div className="num chroma text-[34px] font-medium leading-none tracking-tight text-[#ffe9df]">
              {el.toFixed(1)}
              <span className="ml-1 text-[14px] text-dream-soft/80">s</span>
            </div>
            <div className="flex items-end gap-[2px]" aria-hidden>
              {Array.from({ length: 10 }).map((_, i) => (
                <span key={i} className="w-[3px] animate-pulse bg-dream" style={{ height: 4 + ((i * 7) % 11), animationDelay: `${i * 90}ms`, opacity: 0.8 }} />
              ))}
            </div>
          </>
        ) : judging ? (
          <>
            <div className="label-xs text-real">Blind judge watching</div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-real/80">
              <ScanEye className="size-3.5 animate-pulse-soft" /> gpt-6.3-astra
            </div>
          </>
        ) : (
          <div className="label-xs text-dream-soft">Gating<span className="animate-blink">_</span></div>
        )}
      </div>
    </div>
  );
}

function RealityPending({ poster }: { poster?: string }) {
  return (
    <div className="absolute inset-0">
      {poster && <img src={poster} alt="" className="h-full w-full object-cover opacity-25 grayscale" />}
      <div className="absolute inset-0 bg-[#020814]/50" />
      <div className="absolute inset-0 bg-[linear-gradient(rgba(92,225,255,0.10)_1px,transparent_1px),linear-gradient(90deg,rgba(92,225,255,0.10)_1px,transparent_1px)] bg-[size:20px_20px]" />
      <div className="holo-sweep real" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
        <div className="label-xs text-real">Rendering reality</div>
        <div className="font-mono text-[10.5px] text-real/70">MuJoCo → Blender<span className="animate-blink">_</span></div>
      </div>
    </div>
  );
}

export function PlanCard({ plan, index, run }: { plan: Plan; index: number; run: Run }) {
  const { api } = useApp();
  const { rolloutStart, setFocus, actedIds } = useRun();
  const labels = useMemo(() => labelMap(run), [run]);
  const [seedIdx, setSeedIdx] = useState(0);
  const [captionOpen, setCaptionOpen] = useState(false);
  const chosen = run.selected_plan_id === plan.plan_id;
  const acted = isActed(plan, actedIds);
  const ref = acted ? plan.referee : undefined;
  const refKnown = !!ref && ref.outcome != null && ref.status !== "pending" && ref.status !== "running";
  const reality = !!ref;
  const poster = api.media(plan.first_frame_url) ?? api.media(run.scene.first_frame_url);

  // auto-select a seed with a video when the selected one has none
  const vids = plan.rollouts.map((r) => !!r.video_url && (r.status === "done" || r.status === "judging"));
  useEffect(() => {
    if (!vids[seedIdx]) {
      const i = vids.findIndex(Boolean);
      if (i >= 0) setSeedIdx(i);
    }
  }, [vids.join(","), seedIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const ro = plan.rollouts[seedIdx] ?? plan.rollouts[0];
  const hasVideo = !!ro?.video_url && (ro.status === "done" || ro.status === "judging");
  const dreamSrcs = plan.rollouts.map((r) => (r.video_url ? api.media(r.video_url) : undefined));
  const refSrc = ref?.video_url && ref.status === "done" ? api.media(ref.video_url) : undefined;
  const syncKey = [...dreamSrcs, reality ? refSrc ?? "pending" : "none"].join("|");
  const register = useSyncedVideos(syncKey);

  // chime when reality lands
  const prevCorrect = useRef(ref?.correct);
  useEffect(() => {
    if (refKnown && prevCorrect.current === undefined && ref?.correct != null) setTimeout(() => playChime(!!ref?.correct), 700);
    prevCorrect.current = refKnown ? ref?.correct : undefined;
  }, [refKnown, ref?.correct]);

  useEffect(() => {
    if (reality) playSweep();
  }, [reality]);

  const showLock = !!run.lock && !reality;
  const judgeOutcome = ro?.outcome;
  const lintOk = plan.lint?.ok && !(plan.lint.banned?.length);
  const schemaOk = !plan.lint?.schema_errors?.length;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: index * 0.07, type: "spring", stiffness: 300, damping: 30 }}
      className={cx("hud group/card relative flex min-h-0 flex-col overflow-hidden", chosen && "hud-dream")}
      style={chosen ? { ["--hl" as string]: "16px", boxShadow: "0 0 0 1px rgba(255,90,31,0.55), 0 0 46px -10px rgba(255,90,31,0.6), inset 0 0 60px -30px rgba(255,90,31,0.5)" } : { ["--hl" as string]: "14px" }}
    >
      {/* header */}
      <div className="flex h-12 shrink-0 items-center gap-2.5 px-3">
        <div
          className={cx(
            "grid size-8 shrink-0 place-items-center rounded-[2px] font-mono text-[16px] font-bold",
            chosen ? "bg-dream text-[#140600] shadow-[0_0_18px_-2px_rgba(255,90,31,0.9)]" : "border border-[rgba(150,200,255,0.25)] bg-[rgba(150,200,255,0.05)] text-fg",
          )}
        >
          {plan.plan_id}
        </div>
        <SpecChips plan={plan} labels={labels} compact />
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {plan.verdict ? (
            <VerdictChip verdict={plan.verdict} title={plan.reason} />
          ) : (
            <span className="rounded-[2px] border border-dashed border-[rgba(150,200,255,0.2)] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-faint">gate pending</span>
          )}
          <button
            onClick={() => setFocus(plan.plan_id)}
            className="rounded-[2px] border border-transparent p-1.5 text-faint opacity-70 transition hover:border-real/40 hover:text-real group-hover/card:opacity-100"
            title={`Focus plan ${plan.plan_id} (${index + 1})`}
            aria-label={`Focus plan ${plan.plan_id}`}
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>
      </div>

      {/* media */}
      <div className="ticks-bottom relative mx-2 min-h-[140px] flex-1 overflow-hidden rounded-[2px] border border-[rgba(150,200,255,0.10)] bg-black">
        <div className={cx("absolute inset-0 grid gap-[2px]", reality ? "grid-cols-2 bg-[linear-gradient(180deg,rgba(255,90,31,0.5),rgba(92,225,255,0.6))]" : "grid-cols-1 bg-black")}>
          {/* dream */}
          <div className="relative overflow-hidden bg-black">
            {plan.rollouts.map((r, i) =>
              r.video_url ? (
                <div key={r.seed} className={cx("absolute inset-0 transition-opacity duration-300", i === seedIdx ? "opacity-100" : "opacity-0")}>
                  <Clip src={dreamSrcs[i]} register={register(i)} poster={poster} />
                </div>
              ) : null,
            )}
            {!hasVideo && <Imagining plan={plan} poster={poster} startTimes={rolloutStart} />}
            {hasVideo && (
              <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5">
                <span className="flex items-center whitespace-nowrap gap-1.5 rounded-[2px] border border-dream/40 bg-black/65 px-1.5 py-[3px] font-mono text-[10px] uppercase tracking-[0.1em] text-dream-soft backdrop-blur">
                  <span className="size-1.5 rounded-full bg-dream shadow-[0_0_6px_#ff5a1f]" />
                  {reality ? "Dream · " : ""}
                  {ro.cached ? "cached" : `FastPAN2 · ${ro.latency_s?.toFixed(1) ?? "–"} s`}
                </span>
                {ro.status === "judging" && (
                  <span className="rounded-[2px] bg-real/15 px-1.5 py-[3px] font-mono text-[10px] text-real backdrop-blur">judging…</span>
                )}
                {ro.valid === false && (
                  <span className="whitespace-nowrap rounded-[2px] bg-ask/20 px-1.5 py-[3px] font-mono text-[10px] text-ask backdrop-blur" title="Judge: commanded push did not happen or physics broke">
                    {reality ? "invalid" : "invalid future"}
                  </span>
                )}
              </div>
            )}
            {/* seed toggle */}
            {plan.rollouts.length > 1 && (
              <div className={cx("absolute z-10 flex gap-1 rounded-[2px] border border-white/10 bg-black/65 p-0.5 backdrop-blur", reality ? "bottom-2 left-2" : "right-2 top-2")}>
                {plan.rollouts.map((r, i) => (
                  <button
                    key={r.seed}
                    onClick={() => setSeedIdx(i)}
                    className={cx(
                      "flex items-center gap-1.5 rounded-[2px] px-1.5 py-[3px] font-mono text-[10px] transition",
                      i === seedIdx ? "bg-dream/20 text-fg" : "text-dim hover:text-fg",
                    )}
                    title={`seed ${r.seed}: ${r.status}${r.valid === false ? " (invalid)" : ""}`}
                  >
                    <PassDot pass={r.status === "done" ? (r.valid === false ? null : r.passes) : null} size={6} />
                    s{r.seed}
                    <span className={reality ? "hidden" : "hidden xl:inline"}>
                      <SeedStatus r={r} startedAt={rolloutStart[rolloutKey(plan, r)]} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* reality */}
          {reality && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.15 }}
              className="relative overflow-hidden bg-black"
            >
              {refSrc ? (
                <>
                  <Clip src={refSrc} register={register(plan.rollouts.length)} />
                  <RealityWipe key={refSrc} />
                </>
              ) : ref?.status === "error" ? (
                <div className="absolute inset-0 grid place-items-center px-3 text-center">
                  <div>
                    <div className="label-xs text-block">Referee error</div>
                    <div className="mt-1 line-clamp-3 text-[11px] text-dim">{ref.error ?? "simulation failed"}</div>
                  </div>
                </div>
              ) : (
                <RealityPending poster={poster} />
              )}
              <span className="pointer-events-none absolute left-2 top-2 z-[16] flex items-center whitespace-nowrap gap-1.5 rounded-[2px] border border-real/40 bg-black/65 px-1.5 py-[3px] font-mono text-[10px] uppercase tracking-[0.1em] text-real backdrop-blur">
                <span className="size-1.5 rounded-full bg-real shadow-[0_0_6px_#5ce1ff]" />
                Reality · referee
              </span>
              {!refSrc && <RealityWipe duration={0.7} />}
            </motion.div>
          )}
        </div>

        {chosen && !reality && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="pointer-events-none absolute left-1/2 top-0 z-30 -translate-x-1/2 rounded-b-[2px] bg-dream px-2.5 py-[2px] font-mono text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#140600] shadow-[0_4px_18px_-2px_rgba(255,90,31,0.9)]"
          >
            <span className="inline-flex items-center gap-1">
              <Crown className="size-2.5" strokeWidth={3} /> Chosen
            </span>
          </motion.div>
        )}
        <AnimatePresence>{showLock && run.lock && <LockStamp key="lock" lock={run.lock} delay={index * 0.07} compact={run.plans.length > 1 && typeof window !== "undefined" && window.innerWidth < 1400} />}</AnimatePresence>
        {refKnown && <RealityStamp key={`reality-${ref?.correct}`} correct={ref?.correct} pass={ref?.passes} />}

        {/* caption drawer */}
        <AnimatePresence>
          {captionOpen && (
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="absolute inset-0 z-40 flex flex-col border-t border-dream/40 bg-[#05080f]/95 backdrop-blur-xl"
            >
              <div className="flex items-center gap-2 border-b border-[rgba(150,200,255,0.1)] px-3 py-2">
                <Braces className="size-3.5 text-dream" />
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em]">PAN 2 caption</span>
                <LintBadges lintOk={lintOk} schemaOk={schemaOk} banned={plan.lint?.banned} schema={plan.lint?.schema_errors} />
                <button onClick={() => setCaptionOpen(false)} className="ml-auto rounded p-1 text-faint hover:text-fg" aria-label="Close caption">
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
                {plan.spec.rationale && <p className="mb-2 text-[11.5px] italic leading-relaxed text-dim">“{plan.spec.rationale}”</p>}
                <JsonView value={plan.caption} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* footer */}
      <div className="shrink-0 space-y-1.5 px-3 pb-2.5 pt-2">
        <div className="flex min-h-[22px] items-center gap-2">
          <span className={cx("label-xs w-[46px] shrink-0", refKnown ? "text-real" : "text-dream-soft/80")}>{refKnown ? "Truth" : "Judge"}</span>
          <div className="min-w-0 flex-1">
            {refKnown ? (
              <OutcomeChips outcome={ref?.outcome} labels={labels} />
            ) : judgeOutcome && ro.status === "done" ? (
              <OutcomeChips outcome={judgeOutcome} labels={labels} />
            ) : (
              <span className="text-[11px] text-faint">{plan.rollouts.some((r) => r.status === "judging") ? "judge watching the imagined clip…" : "awaiting imagined future"}</span>
            )}
          </div>
          <button
            onClick={() => setCaptionOpen((v) => !v)}
            className={cx(
              "inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-[3px] font-mono text-[10px] uppercase tracking-[0.1em] transition",
              captionOpen ? "border-dream/50 bg-dream/10 text-dream" : "border-[rgba(150,200,255,0.14)] text-dim hover:border-real/40 hover:text-fg",
            )}
            title="Show the structured PAN 2 caption"
          >
            <Braces className="size-3" /> caption
            {lintOk && schemaOk ? <Check className="size-3 text-go" strokeWidth={3} /> : <X className="size-3 text-block" strokeWidth={3} />}
          </button>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className={cx("label-xs w-[46px] shrink-0", refKnown && "text-dream-soft/80")}>{refKnown ? "Pred." : "Photo"}</span>
          <span className="min-w-0 flex-1 truncate text-faint">
            {refKnown ? (
              <>
                PAN 2 said <span className="text-dim">{summarize(judgeOutcome, labels)}</span>
              </>
            ) : plan.baseline ? (
              <>
                photo-only VLM: <span className="text-dim">{summarize(plan.baseline.outcome, labels)}</span> ·{" "}
                <span className={plan.baseline.passes ? "text-go/80" : "text-[#ff8a9b]"}>{plan.baseline.passes ? "pass" : "fail"}</span>
              </>
            ) : (
              "photo-only baseline pending"
            )}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

export function LintBadges({ lintOk, schemaOk, banned, schema }: { lintOk: boolean; schemaOk: boolean; banned?: string[]; schema?: string[] }) {
  return (
    <span className="flex items-center gap-1">
      <span
        className={cx(
          "rounded-[2px] border px-1.5 py-[2px] font-mono text-[10px]",
          lintOk ? "border-go/30 bg-go/10 text-go" : "border-block/30 bg-block/10 text-[#ff9aa9]",
        )}
        title={lintOk ? "No outcome words in the caption — PAN 2 is never told what happens" : `Banned words: ${banned?.join(", ")}`}
      >
        outcome-free {lintOk ? "✓" : `✗ ${banned?.join(", ")}`}
      </span>
      <span
        className={cx(
          "rounded-[2px] border px-1.5 py-[2px] font-mono text-[10px]",
          schemaOk ? "border-go/30 bg-go/10 text-go" : "border-block/30 bg-block/10 text-[#ff9aa9]",
        )}
        title={schemaOk ? "Validates against the PAN 2 caption schema" : schema?.join("; ")}
      >
        schema {schemaOk ? "✓" : `✗ ${schema?.length}`}
      </span>
    </span>
  );
}
