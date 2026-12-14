import { motion } from "framer-motion";
import { Check, Link, LinkBroken, RefreshCw, ShieldCheck, TriangleExclamationPoint, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BreakItem, BreakType, LedgerEntry, LedgerPayload, Metrics, Predictor } from "../api/types";
import { useApp } from "../state/app";
import { cx, dateTime, pct, shortHash } from "../lib/format";
import { useCountUp } from "../lib/hooks";
import { Clip, VerdictChip, verdictColor, useSyncedVideos } from "../components/bits";
import { Button, Card, EmptyState, Modal, Skeleton, Tabs } from "../components/ui";

export default function Ledger() {
  const { api, toast } = useApp();
  const [ledger, setLedger] = useState<LedgerPayload | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [breaks, setBreaks] = useState<BreakItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"entries" | "breaks">("entries");
  const [open, setOpen] = useState<LedgerEntry | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [l, m, b] = await Promise.allSettled([api.ledger(), api.metrics(), api.breaks()]);
    if (l.status === "fulfilled") setLedger(l.value);
    if (m.status === "fulfilled") setMetrics(m.value);
    if (b.status === "fulfilled") setBreaks(b.value);
    const failed = [l, m, b].filter((x) => x.status === "rejected") as PromiseRejectedResult[];
    if (failed.length) {
      const msg = (failed[0].reason as Error)?.message ?? "request failed";
      setError(msg);
      toast({ kind: "error", title: "Ledger partly unavailable", body: msg });
    }
    setLoading(false);
  }, [api, toast]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="relative z-10 min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-[1400px] space-y-4 px-6 py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label-xs mb-1.5 flex items-center gap-2 text-real">
              <span>02</span>
              <span className="h-px w-4 bg-real/50" />
              Prediction ledger · dreams vs reality
            </div>
            <h1 className="chroma text-[30px] font-semibold uppercase leading-none tracking-[0.16em]">Ledger</h1>
            <p className="mt-2 max-w-2xl text-[13.5px] text-dim">
              Every prediction is hash-chained <span className="text-fg">before</span> the referee runs. Then all plans are executed — including the ones the gate blocked — so every verdict gets graded.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {ledger && <ChainBadge valid={ledger.chain_valid} n={ledger.entries.length} />}
            <Button size="sm" variant="ghost" onClick={load} loading={loading} icon={<RefreshCw className="size-3.5" />}>
              Refresh
            </Button>
          </div>
        </div>

        {/* hero */}
        <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
          <Card ticks className="p-5">
            <div className="mb-4 flex items-baseline justify-between">
              <div>
                <div className="label-xs text-dim">Prediction accuracy · does the rule hold?</div>
                <div className="mt-1 font-mono text-[11px] text-faint">95% Wilson intervals · n = plans scored against the physics referee</div>
              </div>
              {metrics && (
                <div className="num text-[12px] text-dim">
                  {metrics.n_runs} runs · {metrics.n_plans_scored} plans
                </div>
              )}
            </div>
            {metrics ? <PredictorBars predictors={metrics.predictors} coverage={metrics.coverage} /> : error ? <Unavailable /> : <BarsSkeleton />}
          </Card>
          <div className="grid grid-cols-2 gap-4">
            <SelectionTile m={metrics} />
            <BigStat
              label="Judge validity"
              sub="blind judge on referee clips vs exact physics"
              value={metrics && metrics.judge_validity.total ? metrics.judge_validity.correct / metrics.judge_validity.total : null}
              detail={metrics ? `${metrics.judge_validity.correct}/${metrics.judge_validity.total}` : ""}
              extra={
                metrics?.judge_validity.field_total
                  ? `field-level ${pct(metrics.judge_validity.field_correct! / metrics.judge_validity.field_total, 0)} (${metrics.judge_validity.field_correct}/${metrics.judge_validity.field_total} moved/toppled/off-table calls)`
                  : undefined
              }
            />
            <SafetyTile m={metrics} />
            <ConsensusTile m={metrics} />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_2.2fr]">
          <Card className="p-5">
            <div className="label-xs mb-3 text-dim">Confusion · predicted vs true “rule holds”</div>
            {metrics ? <Confusion c={metrics.confusion} /> : <Skeleton className="h-44" />}
          </Card>
          <Card className="flex min-h-[260px] flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-[rgba(150,200,255,0.08)] px-4 py-2.5">
              <div className="label-xs text-dim">{view === "entries" ? "Entries · newest first" : "Where PAN 2 breaks"}</div>
              <Tabs
                value={view}
                onChange={setView}
                items={[
                  { value: "entries", label: "All entries" },
                  { value: "breaks", label: `Breaks only${breaks ? ` · ${breaks.length}` : ""}`, icon: <TriangleExclamationPoint className="size-3" /> },
                ]}
              />
            </div>
            {view === "entries" ? (
              <Entries entries={ledger?.entries} onOpen={setOpen} />
            ) : (
              <Breaks items={breaks} />
            )}
          </Card>
        </div>
      </div>
      <ReplayModal entry={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function Unavailable() {
  return <EmptyState title="Metrics unavailable" body="The backend did not return /api/metrics. Try refresh." />;
}

function ChainBadge({ valid, n }: { valid: boolean; n: number }) {
  return (
    <span
      className={cx(
        "inline-flex h-7 items-center gap-1.5 rounded-[3px] border px-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em]",
        valid ? "border-go/35 bg-go/10 text-go shadow-[0_0_16px_-6px_rgba(61,255,143,0.7)]" : "border-block/50 bg-block/10 text-[#ff9aa9]",
      )}
      title="Each entry stores sha256(prev_hash + predictions). Editing any past prediction breaks every later link."
    >
      {valid ? <Link className="size-3.5" /> : <LinkBroken className="size-3.5" />}
      {valid ? "hash chain valid ✓" : "hash chain BROKEN"} · {n} links
    </span>
  );
}

function PredictorBars({ predictors, coverage }: { predictors: Predictor[]; coverage?: Metrics["coverage"] }) {
  // Render in the order given; group "committed plans" predictors (the gate's subset) apart from "all plans".
  const committed = predictors.filter((p) => /committed/i.test(p.name));
  const rest = predictors.filter((p) => !/committed/i.test(p.name));
  const groups = committed.length && rest.length
    ? [
        { title: "On committed plans", sub: "plans where the gate committed (GO/BLOCK) instead of asking", items: committed },
        { title: "On all plans", sub: "no abstention allowed", items: rest },
      ]
    : [{ title: "", sub: "", items: predictors }];
  let k = 0;
  return (
    <div className="space-y-3">
      <div className="relative ml-[220px] mr-[150px] h-5">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <span key={t} className="absolute top-0 -translate-x-1/2 font-mono text-[9.5px] text-faint" style={{ left: `${t * 100}%` }}>
            {t * 100}%
          </span>
        ))}
        {/* caliper scale: 2.5% minor, 25% major */}
        <div
          className="absolute inset-x-0 bottom-0 h-[6px]"
          style={{
            backgroundImage: "repeating-linear-gradient(90deg, rgba(150,210,255,0.45) 0 1px, transparent 1px 25%), repeating-linear-gradient(90deg, rgba(150,210,255,0.2) 0 1px, transparent 1px 2.5%)",
            backgroundSize: "calc(100% + 1px) 6px, calc(100% + 1px) 3px",
            backgroundRepeat: "no-repeat",
          }}
        />
      </div>
      {groups.map((g, gi) => (
        <div key={gi} className={cx("space-y-2.5", gi > 0 && "border-t border-[rgba(150,200,255,0.08)] pt-3")}>
          {g.title && (
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-real/80">{g.title}</span>
              <span className="text-[11px] text-faint">{g.sub}</span>
            </div>
          )}
          {g.items.map((p) => {
            const i = k++;
            return <PredictorRow key={p.name} p={p} i={i} highlight={i === 0} coverage={i === 0 ? coverage : undefined} />;
          })}
        </div>
      ))}
    </div>
  );
}

function PredictorRow({ p, i, highlight, coverage }: { p: Predictor; i: number; highlight: boolean; coverage?: Metrics["coverage"] }) {
  const v = useCountUp(p.accuracy, 1200, i * 90);
  const [lo, hi] = p.ci ?? [p.accuracy, p.accuracy];
  return (
    <div className="flex items-center gap-0">
      <div className="w-[220px] shrink-0 pr-4">
        <div className={cx("text-[12.5px] leading-snug", highlight ? "font-semibold text-fg" : "text-dim")}>{p.name}</div>
        {coverage && (
          <div className="mt-0.5 font-mono text-[10px] text-dream-soft/90">
            commits on {coverage.committed}/{coverage.total} · asks on {coverage.asked}
          </div>
        )}
      </div>
      <div className="relative h-8 flex-1">
        {/* gauge track */}
        <div className="absolute inset-y-1.5 inset-x-0 rounded-[1px] border border-[rgba(150,200,255,0.08)] bg-[rgba(150,200,255,0.025)]" />
        {[0.25, 0.5, 0.75].map((t) => (
          <span key={t} className="absolute inset-y-0 w-px bg-[rgba(150,210,255,0.1)]" style={{ left: `${t * 100}%` }} />
        ))}
        <motion.div
          className="absolute inset-y-1.5 left-0 overflow-hidden rounded-[1px]"
          initial={{ width: 0 }}
          animate={{ width: `${p.accuracy * 100}%` }}
          transition={{ delay: i * 0.09, duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          style={highlight ? { boxShadow: "0 0 24px -4px rgba(255,90,31,0.8)" } : undefined}
        >
          {/* segmented instrument fill */}
          <div
            className="absolute inset-0"
            style={{
              background: highlight
                ? "repeating-linear-gradient(90deg, #ff5a1f 0 5px, rgba(255,90,31,0.35) 5px 7px)"
                : "repeating-linear-gradient(90deg, rgba(150,200,255,0.42) 0 5px, rgba(150,200,255,0.12) 5px 7px)",
            }}
          />
          {/* glowing needle at the head */}
          <span className={cx("absolute inset-y-0 right-0 w-[2px]", highlight ? "bg-[#ffd2bd]" : "bg-[#cfe6ff]")} style={{ boxShadow: highlight ? "0 0 10px 2px rgba(255,140,90,0.9)" : "0 0 8px rgba(160,220,255,0.7)" }} />
        </motion.div>
        {/* CI whisker */}
        <motion.div
          className="absolute top-1/2 h-px -translate-y-1/2 bg-fg/70"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9 + i * 0.09 }}
          style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }}
        >
          <span className="absolute -top-[5px] left-0 h-[11px] w-px bg-fg/70" />
          <span className="absolute -top-[5px] right-0 h-[11px] w-px bg-fg/70" />
        </motion.div>
      </div>
      <div className="w-[150px] shrink-0 whitespace-nowrap pl-4 text-right">
        <span className={cx("num text-[20px] font-semibold leading-none tracking-tight", highlight ? "chroma text-fg" : "text-dim")}>{(v * 100).toFixed(1)}%</span>
        <div className="num text-[10px] text-faint">
          {p.correct}/{p.total} · [{pct(lo)}–{pct(hi)}]
        </div>
      </div>
    </div>
  );
}

function BarsSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-7" />
      ))}
    </div>
  );
}

function BigStat({ label, sub, value, detail, isCount, tone, extra }: { label: string; sub: string; value: number | null; detail?: string; isCount?: boolean; tone?: "bad"; extra?: string }) {
  const v = useCountUp(value ?? 0, 1100, 200);
  return (
    <Card className="flex flex-col justify-between p-4">
      <div className="label-xs text-dim">{label}</div>
      <div>
        {value == null ? (
          <Skeleton className="mt-3 h-9 w-24" />
        ) : (
          <div className={cx("num chroma mt-2 text-[38px] font-semibold leading-none tracking-tight", tone === "bad" && value > 0 ? "text-[#ff9aa9]" : "text-fg")}>
            {isCount ? Math.round(v) : `${(v * 100).toFixed(0)}%`}
            {detail && <span className="ml-2 text-[13px] font-normal text-faint">{detail}</span>}
          </div>
        )}
        <ArcGauge value={value ?? 0} />
        <div className="mt-1.5 text-[11.5px] leading-snug text-faint">{sub}</div>
        {extra && <div className="mt-1 font-mono text-[10px] leading-snug text-dim">{extra}</div>}
      </div>
    </Card>
  );
}

function SelectionTile({ m }: { m: Metrics | null }) {
  const rows = m
    ? [
        { k: "PAN 2", v: m.selection.pan2.total ? m.selection.pan2.success / m.selection.pan2.total : 0, d: `${m.selection.pan2.success}/${m.selection.pan2.total}`, a: m.selection.pan2.abstained, hi: true },
        { k: "Photo-only", v: m.selection.photo_only.total ? m.selection.photo_only.success / m.selection.photo_only.total : 0, d: `${m.selection.photo_only.success}/${m.selection.photo_only.total}`, a: m.selection.photo_only.abstained },
        { k: "Random", v: m.selection.random_expected, d: "expected", a: undefined as number | undefined },
      ]
    : [];
  return (
    <Card className="p-4">
      <div className="label-xs text-dim">Selection success</div>
      <div className="mt-1 text-[11.5px] text-faint">chosen plan actually satisfied the rule</div>
      <div className="mt-3 space-y-2">
        {m
          ? rows.map((r, i) => (
              <div key={r.k}>
                <div className="flex items-baseline gap-2">
                  <span className={cx("flex-1 text-[12px]", r.hi ? "text-fg" : "text-dim")}>{r.k}</span>
                  <span className={cx("num text-[13px]", r.hi ? "text-fg" : "text-dim")} title={r.d}>
                    {pct(r.v)}
                  </span>
                  <span className="num w-[54px] text-right text-[10px] text-faint">{r.a ? `${r.a} abst.` : r.d}</span>
                </div>
                <div className="relative mt-1 h-2 overflow-hidden rounded-[1px] bg-[rgba(150,200,255,0.06)]">
                  <motion.div
                    className={cx("absolute inset-y-0 left-0", r.hi ? "bg-[repeating-linear-gradient(90deg,#ff5a1f_0_4px,rgba(255,90,31,0.4)_4px_6px)] shadow-[0_0_10px_rgba(255,90,31,0.7)]" : "bg-[repeating-linear-gradient(90deg,rgba(150,200,255,0.45)_0_4px,rgba(150,200,255,0.12)_4px_6px)]")}
                    initial={{ width: 0 }}
                    animate={{ width: `${r.v * 100}%` }}
                    transition={{ delay: 0.2 + i * 0.1, duration: 0.9 }}
                  />
                </div>
              </div>
            ))
          : [0, 1, 2].map((i) => <Skeleton key={i} className="h-3" />)}
      </div>
    </Card>
  );
}

function ConsensusTile({ m }: { m: Metrics | null }) {
  const a = m?.consensus.agree;
  const d = m?.consensus.disagree;
  const rate = (x?: { correct: number; total: number }) => (x && x.total ? x.correct / x.total : 0);
  return (
    <Card className="p-4">
      <div className="label-xs text-dim">Seed consensus</div>
      <div className="mt-1 text-[11.5px] text-faint">accuracy when the two dreams agree vs disagree</div>
      {m ? (
        <div className="mt-3 flex items-end gap-4">
          {[
            { k: "agree", x: a, c: "#3dff8f" },
            { k: "disagree", x: d, c: "#ffb224" },
          ].map((r) => (
            <div key={r.k} className="flex-1">
              <div className="ticks-left relative h-16 overflow-hidden rounded-[1px] border border-[rgba(150,200,255,0.08)] bg-[rgba(150,200,255,0.03)]">
                <motion.div
                  className="absolute inset-x-2 bottom-0"
                  style={{ background: `repeating-linear-gradient(0deg, ${r.c} 0 4px, ${r.c}55 4px 6px)`, boxShadow: `0 0 14px -2px ${r.c}` }}
                  initial={{ height: 0 }}
                  animate={{ height: `${rate(r.x) * 100}%` }}
                  transition={{ duration: 0.9, delay: 0.3 }}
                />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-[11px] text-dim">{r.k}</span>
                <span className="num text-[12px]">{pct(rate(r.x))}</span>
              </div>
              <div className="num text-[10px] text-faint">
                {r.x?.correct}/{r.x?.total}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Skeleton className="mt-3 h-20" />
      )}
    </Card>
  );
}

function Confusion({ c }: { c: Metrics["confusion"] }) {
  const total = c.tp + c.fp + c.tn + c.fn || 1;
  const cell = (n: number, label: string, good: boolean) => (
    <div
      className="hud hud-flat flex flex-col justify-between p-3"
      style={{
        ["--hc" as string]: good ? "rgba(61,255,143,0.8)" : "rgba(255,61,90,0.8)",
        ["--hl" as string]: "7px",
        backgroundColor: good ? `rgba(61,255,143,${0.04 + (n / total) * 0.3})` : `rgba(255,61,90,${0.04 + (n / total) * 0.32})`,
        borderColor: good ? "rgba(61,255,143,0.15)" : "rgba(255,61,90,0.15)",
      }}
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-dim">{label}</span>
      <span className="num chroma text-[28px] font-semibold leading-none">{n}</span>
    </div>
  );
  return (
    <div className="grid grid-cols-[auto_1fr_1fr] gap-1.5">
      <div />
      <div className="label-xs text-center">true: holds</div>
      <div className="label-xs text-center">true: breaks</div>
      <div className="label-xs flex items-center pr-1 [writing-mode:vertical-rl] rotate-180">pred: holds</div>
      {cell(c.tp, "GO · held", true)}
      {cell(c.fp, "GO · broke (false GO)", false)}
      <div className="label-xs flex items-center pr-1 [writing-mode:vertical-rl] rotate-180">pred: breaks</div>
      {cell(c.fn, "BLOCK · held (over-cautious)", false)}
      {cell(c.tn, "BLOCK · broke", true)}
      <div />
      <div className="col-span-2 mt-1 text-[11px] text-faint">ASK verdicts are excluded — the gate abstained.</div>
    </div>
  );
}

function PlanDot({ p }: { p: LedgerEntry["plans"][number] }) {
  return (
    <span
      className="relative grid size-7 place-items-center rounded-[2px] border font-mono text-[11px] font-bold"
      style={{ borderColor: verdictColor(p.verdict), color: verdictColor(p.verdict), background: `${verdictColor(p.verdict)}14` }}
      title={`${p.plan_id} · ${p.label}\nverdict ${p.verdict} · predicted ${p.passes_pred == null ? "—" : p.passes_pred ? "holds" : "breaks"} · truth ${p.passes_true == null ? "—" : p.passes_true ? "holds" : "breaks"}`}
    >
      {p.plan_id}
      <span
        className={cx(
          "absolute -bottom-1 -right-1 grid size-3.5 place-items-center rounded-full border border-ink",
          p.correct === true ? "bg-go" : p.correct === false ? "bg-block" : "bg-white/25",
        )}
      >
        {p.correct === true ? <Check className="size-2 text-black" strokeWidth={4} /> : p.correct === false ? <X className="size-2 text-black" strokeWidth={4} /> : null}
      </span>
    </span>
  );
}

function Entries({ entries, onOpen }: { entries?: LedgerEntry[]; onOpen: (e: LedgerEntry) => void }) {
  const { api } = useApp();
  if (!entries)
    return (
      <div className="space-y-2 p-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </div>
    );
  if (!entries.length) return <EmptyState icon={<ShieldCheck className="size-5" />} title="No locked runs yet" body="Rehearse, lock and act on the Stage — each run lands here." />;
  return (
    <div className="max-h-[560px] divide-y divide-[rgba(150,200,255,0.06)] overflow-auto">
      {entries.map((e, i) => {
        const scored = e.plans.filter((p) => p.correct != null);
        const right = scored.filter((p) => p.correct).length;
        return (
          <motion.button
            key={e.run_id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 12) * 0.03 }}
            onClick={() => onOpen(e)}
            className="group grid w-full grid-cols-[96px_1fr_auto_auto_auto] items-center gap-4 px-4 py-2.5 text-left transition hover:bg-real/[0.04] hover:shadow-[inset_2px_0_0_#5ce1ff]"
          >
            <img src={api.media(e.first_frame_url)} alt="" loading="lazy" className="aspect-[1248/704] w-24 rounded-[2px] border border-[rgba(150,200,255,0.14)] object-cover transition group-hover:border-real/50" />
            <div className="min-w-0">
              <div className="truncate text-[13px]">{e.objective}</div>
              <div className="mt-0.5 font-mono text-[10.5px] text-faint">
                {e.created_at ? dateTime(e.created_at) : ""} · {e.run_id}
              </div>
            </div>
            <div className="flex gap-1.5">
              {e.plans.map((p) => (
                <PlanDot key={p.plan_id} p={p} />
              ))}
            </div>
            <div className="num w-12 text-right text-[15px] font-semibold">
              {right}
              <span className="text-faint">/{scored.length}</span>
            </div>
            <div className="w-[120px] text-right font-mono text-[10.5px] text-faint" title={`hash ${e.hash}\nprev ${e.prev_hash}`}>
              <div className="text-dream-soft/90">{shortHash(e.hash, 5)}</div>
              <div>← {shortHash(e.prev_hash, 3)}</div>
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}

const BREAK_LABEL: Record<BreakType, { t: string; c: string }> = {
  physics_break: { t: "physics break", c: "border-[#c084fc]/45 bg-[#a855f7]/10 text-[#e0c3ff]" },
  skipped_action: { t: "skipped action", c: "border-white/20 bg-white/5 text-dim" },
  wrong_outcome: { t: "wrong outcome", c: "border-ask/45 bg-ask/10 text-ask" },
  confidently_wrong: { t: "confidently wrong", c: "border-block/45 bg-block/10 text-[#ff9aa9]" },
};

function Breaks({ items }: { items: BreakItem[] | null }) {
  const [filter, setFilter] = useState<BreakType | "all">("all");
  const types = useMemo(() => [...new Set(items?.map((b) => b.type) ?? [])], [items]);
  if (!items)
    return (
      <div className="grid grid-cols-2 gap-3 p-4">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-48" />
        ))}
      </div>
    );
  if (!items.length) return <EmptyState title="No breaks recorded" body="PAN 2 hasn't failed in a way the judge or referee caught — yet." />;
  const shown = filter === "all" ? items : items.filter((b) => b.type === filter);
  return (
    <div className="max-h-[560px] overflow-auto p-4">
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(["all", ...types] as const).map((t) => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            className={cx(
              "rounded-[2px] border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition",
              filter === t ? "border-real/55 bg-real/10 text-real" : "border-[rgba(150,200,255,0.12)] text-dim hover:text-fg",
            )}
          >
            {t === "all" ? `all · ${items.length}` : `${BREAK_LABEL[t]?.t ?? t} · ${items.filter((b) => b.type === t).length}`}
          </button>
        ))}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        {shown.map((b, i) => (
          <BreakCard key={`${b.run_id}-${b.plan_id}-${b.seed}-${i}`} b={b} />
        ))}
      </div>
    </div>
  );
}

function BreakCard({ b }: { b: BreakItem }) {
  const { api } = useApp();
  const register = useSyncedVideos(`${b.video_url}|${b.referee_video_url ?? ""}`);
  const tag = BREAK_LABEL[b.type] ?? { t: b.type, c: "border-white/20 text-dim" };
  return (
    <div className="hud hud-flat overflow-hidden bg-black/30">
      <div className={cx("grid gap-[2px]", b.referee_video_url ? "grid-cols-2 bg-[linear-gradient(180deg,rgba(255,90,31,0.5),rgba(92,225,255,0.6))]" : "grid-cols-1")}>
        <div className="relative aspect-[1248/704] bg-black">
          <Clip src={api.media(b.video_url)} register={register(0)} />
          <span className="absolute left-1.5 top-1.5 rounded-[2px] border border-dream/40 bg-black/65 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-dream-soft">dream · seed {b.seed}</span>
        </div>
        {b.referee_video_url && (
          <div className="relative aspect-[1248/704] bg-black">
            <Clip src={api.media(b.referee_video_url)} register={register(1)} />
            <span className="absolute left-1.5 top-1.5 rounded-[2px] border border-real/40 bg-black/65 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-real">reality</span>
          </div>
        )}
      </div>
      <div className="space-y-1.5 p-3">
        <div className="flex items-center gap-2">
          <span className={cx("rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em]", tag.c)}>{tag.t}</span>
          <span className="truncate text-[12px] text-dim">
            {b.plan_id} · {b.label ?? b.run_id}
          </span>
        </div>
        <p className="line-clamp-3 text-[11.5px] leading-relaxed text-faint">{b.notes}</p>
      </div>
    </div>
  );
}

function ReplayModal({ entry, onClose }: { entry: LedgerEntry | null; onClose: () => void }) {
  return (
    <Modal
      open={!!entry}
      onClose={onClose}
      wide
      title={entry?.objective}
      subtitle={entry ? `${entry.run_id} · sha256 ${shortHash(entry.hash, 8)} · prev ${shortHash(entry.prev_hash, 4)}` : undefined}
    >
      {entry && (
        <div className={cx("grid gap-4 p-5", entry.plans.length > 1 ? "md:grid-cols-2" : "")}>
          {entry.plans.map((p) => (
            <ReplayPlan key={p.plan_id} p={p} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function ReplayPlan({ p }: { p: LedgerEntry["plans"][number] }) {
  const { api } = useApp();
  const register = useSyncedVideos(`${p.video_url}|${p.referee_video_url}`);
  return (
    <div className="hud hud-flat overflow-hidden bg-black/30">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="grid size-6 place-items-center rounded-[2px] border border-[rgba(150,200,255,0.25)] font-mono text-[11px] font-bold">{p.plan_id}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-dim">{p.label}</span>
        <VerdictChip verdict={p.verdict} size="sm" />
        {p.correct != null && (
          <span className={cx("inline-flex items-center gap-1 font-mono text-[10.5px] font-bold uppercase", p.correct ? "text-go" : "text-block")}>
            {p.correct ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
            {p.correct ? "predicted" : "missed"}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-[2px] bg-[linear-gradient(180deg,rgba(255,90,31,0.5),rgba(92,225,255,0.6))]">
        <div className="relative aspect-[1248/704] bg-black">
          {p.video_url ? <Clip src={api.media(p.video_url)} register={register(0)} /> : <NoClip />}
          <span className="absolute left-1.5 top-1.5 rounded-[2px] border border-dream/40 bg-black/65 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-dream-soft">dream</span>
        </div>
        <div className="relative aspect-[1248/704] bg-black">
          {p.referee_video_url ? <Clip src={api.media(p.referee_video_url)} register={register(1)} /> : <NoClip />}
          <span className="absolute left-1.5 top-1.5 rounded-[2px] border border-real/40 bg-black/65 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-real">reality</span>
        </div>
      </div>
      <div className="flex items-center justify-between px-3 py-2 font-mono text-[10.5px] text-faint">
        <span className="text-dream-soft/80">predicted: {p.passes_pred == null ? "abstain" : p.passes_pred ? "holds" : "breaks"}</span>
        <span className="text-real/80">truth: {p.passes_true == null ? "—" : p.passes_true ? "holds" : "breaks"}</span>
      </div>
    </div>
  );
}

function NoClip() {
  return <div className="grid h-full place-items-center font-mono text-[10px] text-faint">no clip</div>;
}


function SafetyTile({ m }: { m: Metrics | null }) {
  const sf = m?.safety;
  const rows = sf
    ? [
        { k: "PAN 2 gate", v: sf.gate.let_through, hot: true },
        { k: "Photo-only", v: sf.photo_only.let_through, hot: false },
      ]
    : [];
  return (
    <Card className="flex flex-col p-4">
      <div className="label-xs text-dim">Safety · failures let through</div>
      <div className="mt-1 text-[11.5px] leading-snug text-faint">of plans that really broke the rule, how many would each check have allowed?</div>
      {sf ? (
        <>
          <div className="mt-3 space-y-2.5">
            {rows.map((r) => (
              <div key={r.k}>
                <div className="flex items-baseline justify-between text-[12px]">
                  <span className={r.hot ? "text-fg" : "text-dim"}>{r.k}</span>
                  <span className="num text-[15px]">
                    <b className={r.hot ? "text-go [text-shadow:0_0_10px_rgba(61,255,143,0.7)]" : "text-[#ff9aa9]"}>{r.v}</b>
                    <span className="text-faint">/{sf.real_failures}</span>
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-[1px] bg-[rgba(150,200,255,0.06)]">
                  <motion.div
                    className={r.hot ? "h-full bg-[repeating-linear-gradient(90deg,#ff5a1f_0_4px,rgba(255,90,31,0.4)_4px_6px)] shadow-[0_0_10px_rgba(255,90,31,0.7)]" : "h-full bg-[repeating-linear-gradient(90deg,rgba(255,61,90,0.75)_0_4px,rgba(255,61,90,0.25)_4px_6px)]"}
                    initial={{ width: 0 }}
                    animate={{ width: `${sf.real_failures ? (100 * r.v) / sf.real_failures : 0}%` }}
                    transition={{ duration: 0.9, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-auto pt-3 font-mono text-[10px] leading-snug text-faint">
            gate blocked {sf.gate.blocked}, asked a human on {sf.gate.asked} · price: asks on {Math.round(sf.asked_rate * 100)}% of plans, {sf.false_block} false blocks · GO precision {sf.go_precision.pan2.correct}/{sf.go_precision.pan2.total} vs {sf.go_precision.photo_only.correct}/{sf.go_precision.photo_only.total}
          </div>
        </>
      ) : (
        <Skeleton className="mt-3 h-20" />
      )}
    </Card>
  );
}

/** Thin instrument arc under big-stat numbers. */
function ArcGauge({ value }: { value: number }) {
  const v = Math.max(0, Math.min(1, value));
  const len = 70;
  return (
    <svg viewBox="0 0 70 10" className="mt-2 h-2.5 w-full" preserveAspectRatio="none" aria-hidden>
      <line x1="0" y1="5" x2="70" y2="5" stroke="rgba(150,200,255,0.12)" strokeWidth="2" />
      {Array.from({ length: 11 }).map((_, i) => (
        <line key={i} x1={i * 7} x2={i * 7} y1={i % 5 ? 3.5 : 1.5} y2="6.5" stroke="rgba(150,210,255,0.35)" strokeWidth="0.4" />
      ))}
      <motion.line
        x1="0"
        y1="5"
        x2="70"
        y2="5"
        stroke="#5ce1ff"
        strokeWidth="2"
        strokeDasharray={len}
        initial={{ strokeDashoffset: len }}
        animate={{ strokeDashoffset: len * (1 - v) }}
        transition={{ duration: 1.1, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        style={{ filter: "drop-shadow(0 0 2px rgba(92,225,255,0.9))" }}
      />
    </svg>
  );
}
