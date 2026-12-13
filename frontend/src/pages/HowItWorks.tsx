import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { cx } from "../lib/format";
import { Card } from "../components/ui";

interface Node {
  id: string;
  x: number;
  y: number;
  w?: number;
  title: string;
  sub: string;
  accent?: boolean;
  detail: string;
}

const NODES: Node[] = [
  { id: "scene", x: 30, y: 60, title: "Scene", sub: "twin render | webcam", detail: "A tabletop layout (rendered by Blender as a first frame, 1248×704) or a webcam still. For each plan the robot first makes a contact-free reach, so PAN 2 starts from a frame with the paddle already touching the target." },
  { id: "claude", x: 230, y: 60, title: "Claude Opus 5.5", sub: "conceptual reasoner", detail: "Writes a frozen scene block (style, lighting, perspective, subjects), proposes 4 diverse ActionSpecs {target, approach, distance, speed}, and compiles your plain-English rule into a predicate over the Outcome schema." },
  { id: "compiler", x: 430, y: 60, title: "Caption compiler", sub: "outcome-free linter", detail: "Deterministic: ActionSpec → PAN 2 structured caption (events, contained_actions, static camera). The linter rejects outcome words like ‘falls’ or ‘topples’ — PAN 2 is told what the robot does, never what happens." },
  { id: "pan2", x: 630, y: 52, w: 200, title: "FastPAN2 ×8", sub: "Reactor · token bucket", accent: true, detail: "4 plans × 2 seeds, 5-second first-frame-conditioned rollouts, scheduled behind Reactor's rate limit (burst 3, ~10/min). Identical (frame, caption, seed) requests hit a content-addressed cache." },
  { id: "judge", x: 870, y: 60, title: "gpt-6.3-astra", sub: "blind vision judge", detail: "Watches sampled frames of each imagined clip without seeing the caption or the goal. Returns an Outcome per object plus action_fidelity and physics_break flags." },
  { id: "gate", x: 1040, y: 195, title: "Gate", sub: "GO · BLOCK · ASK", detail: "Seeds agree and the predicate holds → GO. Agree and it breaks → BLOCK. Seeds disagree, or a future is invalid → ASK (the system abstains rather than guessing)." },
  { id: "lock", x: 870, y: 330, title: "LOCK", sub: "sha256 hash chain", accent: true, detail: "Every prediction is hashed with the previous entry's hash and timestamped before anything moves. Rewriting a past prediction breaks every later link." },
  { id: "referee", x: 630, y: 330, w: 200, title: "MuJoCo referee", sub: "all plans + Blender render", detail: "Executes every plan from the identical initial state — including blocked ones — so each verdict is graded counterfactually. Physics outcomes land in under a second; Blender renders the clip." },
  { id: "ledger", x: 430, y: 330, title: "Ledger", sub: "accuracy vs baselines", detail: "Running scoreboard: PAN 2 + judge vs a photo-only VLM, majority class and random — with Wilson intervals, confusion matrix, seed-consensus reliability and judge validity." },
];

const EDGES: [string, string][] = [
  ["scene", "claude"],
  ["claude", "compiler"],
  ["compiler", "pan2"],
  ["pan2", "judge"],
  ["judge", "gate"],
  ["gate", "lock"],
  ["lock", "referee"],
  ["referee", "ledger"],
];

const NW = 160;
const NH = 66;

function anchor(n: Node, side: "l" | "r" | "t" | "b") {
  const w = n.w ?? NW;
  const h = n.id === "pan2" ? NH + 16 : NH;
  if (side === "l") return [n.x, n.y + h / 2];
  if (side === "r") return [n.x + w, n.y + h / 2];
  if (side === "t") return [n.x + w / 2, n.y];
  return [n.x + w / 2, n.y + h];
}

function edgePath(a: Node, b: Node): string {
  if (b.id === "gate") {
    const [x1, y1] = anchor(a, "r");
    const [x2, y2] = anchor(b, "t");
    return `M${x1},${y1} C${x2},${y1} ${x2},${y1} ${x2},${y2}`;
  }
  if (a.id === "gate") {
    const [x1, y1] = anchor(a, "b");
    const [x2, y2] = anchor(b, "r");
    return `M${x1},${y1} C${x1},${y2} ${x1},${y2} ${x2},${y2}`;
  }
  if (a.y > 200) {
    const [x1, y1] = anchor(a, "l");
    const [x2, y2] = anchor(b, "r");
    return `M${x1},${y1} L${x2},${y2}`;
  }
  const [x1, y1] = anchor(a, "r");
  const [x2, y2] = anchor(b, "l");
  return `M${x1},${y1} L${x2},${y2}`;
}

const CYCLE = 7.2;

function Diagram() {
  const [sel, setSel] = useState<string>("pan2");
  const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));
  const active = byId[sel];
  const seg = CYCLE / (EDGES.length + 1);
  return (
    <Card className="overflow-hidden">
      <div className="relative">
        <svg viewBox="0 0 1240 440" className="block w-full">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="rgba(255,255,255,0.35)" />
            </marker>
            <radialGradient id="pulse">
              <stop offset="0" stopColor="#FF5A1F" stopOpacity="1" />
              <stop offset="1" stopColor="#FF5A1F" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* feedback loop: ledger → scene */}
          <path d={`M${byId.ledger.x},${byId.ledger.y + NH / 2} C 120,${byId.ledger.y + NH / 2} 110,${byId.scene.y + NH + 40} ${byId.scene.x + NW / 2},${byId.scene.y + NH}`} fill="none" stroke="rgba(255,255,255,0.14)" strokeDasharray="4 6" markerEnd="url(#arrow)" />
          <text x={150} y={300} className="fill-white/35 font-mono" fontSize={10}>
            next rehearsal · learn where PAN 2 breaks
          </text>
          {EDGES.map(([a, b], i) => {
            const d = edgePath(byId[a], byId[b]);
            const t0 = (i * seg) / CYCLE;
            const t1 = ((i + 1) * seg) / CYCLE;
            return (
              <g key={`${a}-${b}`}>
                <path d={d} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={1.2} markerEnd="url(#arrow)" />
                <path d={d} fill="none" stroke="#FF5A1F" strokeWidth={1.5} strokeDasharray="2 10" opacity={0.45}>
                  <animate attributeName="stroke-dashoffset" from="24" to="0" dur="1.2s" repeatCount="indefinite" />
                </path>
                <circle r={6} fill="url(#pulse)">
                  <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" path={d} keyPoints="0;0;1;1" keyTimes={`0;${t0.toFixed(3)};${t1.toFixed(3)};1`} calcMode="linear" />
                  <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes={`0;${t0.toFixed(3)};${(t0 + 0.005).toFixed(3)};${t1.toFixed(3)};${(t1 + 0.005).toFixed(3)};1`} />
                </circle>
              </g>
            );
          })}
          {NODES.map((n, i) => {
            const w = n.w ?? NW;
            const h = n.id === "pan2" ? NH + 16 : NH;
            const on = sel === n.id;
            return (
              <motion.g
                key={n.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.07 }}
                onClick={() => setSel(n.id)}
                onMouseEnter={() => setSel(n.id)}
                className="cursor-pointer"
              >
                <rect
                  x={n.x}
                  y={n.y}
                  width={w}
                  height={h}
                  rx={12}
                  fill={on ? "rgba(255,90,31,0.10)" : "rgba(255,255,255,0.03)"}
                  stroke={on ? "#FF5A1F" : n.accent ? "rgba(255,90,31,0.45)" : "rgba(255,255,255,0.14)"}
                  strokeWidth={on ? 1.5 : 1}
                />
                <text x={n.x + 14} y={n.y + 27} fontSize={14} fontWeight={600} className="fill-[#ececee]" style={{ letterSpacing: "-0.01em" }}>
                  {n.title}
                </text>
                <text x={n.x + 14} y={n.y + 46} fontSize={10.5} className="fill-white/45 font-mono">
                  {n.sub}
                </text>
                {n.id === "pan2" &&
                  Array.from({ length: 8 }).map((_, k) => (
                    <rect key={k} x={n.x + 14 + k * 21.5} y={n.y + 58} width={17} height={9} rx={2} fill="#FF5A1F">
                      <animate attributeName="opacity" values="0.15;0.95;0.15" dur="2.4s" begin={`${k * 0.3}s`} repeatCount="indefinite" />
                    </rect>
                  ))}
                {n.id === "gate" && (
                  <g>
                    {[
                      ["#22c55e", 0],
                      ["#ef4444", 1],
                      ["#f5a524", 2],
                    ].map(([c, k]) => (
                      <circle key={String(c)} cx={n.x + w - 40 + Number(k) * 11} cy={n.y + 22} r={3.5} fill={String(c)} />
                    ))}
                  </g>
                )}
              </motion.g>
            );
          })}
        </svg>
      </div>
      <div className="border-t border-white/[0.06] px-6 py-4">
        <AnimatePresence mode="wait">
          <motion.div key={active.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="flex gap-6">
            <div className="w-48 shrink-0">
              <div className="text-[15px] font-semibold">{active.title}</div>
              <div className="font-mono text-[11px] text-faint">{active.sub}</div>
            </div>
            <p className="max-w-3xl text-[13.5px] leading-relaxed text-dim">{active.detail}</p>
          </motion.div>
        </AnimatePresence>
      </div>
    </Card>
  );
}

function TwoRenderings() {
  return (
    <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_0.9fr_auto_1fr]">
      <Card className="p-5">
        <div className="label-xs mb-3">Rendering 1 · the dream</div>
        <div className="mb-2 text-[13px] font-medium">PAN 2 caption event</div>
        <pre className="whitespace-pre-wrap rounded-lg border border-white/8 bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-fg/80">
          <span className="json-key">"time_range_sec"</span>: <span className="json-str">"0.6 to 2.6"</span>,{"\n"}
          <span className="json-key">"action"</span>: <span className="json-str">"&lt;|Subject1|&gt; pushes &lt;|Subject2|&gt; slowly and steadily toward the left side of the table"</span>
        </pre>
        <p className="mt-3 text-[12px] leading-relaxed text-faint">What the robot does — never what happens. The linter enforces it.</p>
      </Card>
      <Arrow />
      <Card className="relative flex flex-col justify-center p-5" >
        <div className="absolute inset-0 rounded-2xl" style={{ boxShadow: "inset 0 0 0 1px rgba(255,90,31,0.35), 0 0 40px -16px rgba(255,90,31,0.6)" }} />
        <div className="label-xs mb-3 text-accent">One ActionSpec</div>
        <pre className="font-mono text-[12.5px] leading-[1.8]">
          <span className="json-punc">{"{"}</span>
          {"\n  "}
          <span className="json-key">target</span>: <span className="json-str">"cup"</span>,{"\n  "}
          <span className="json-key">approach</span>: <span className="json-str">"right"</span>,{"\n  "}
          <span className="json-key">distance</span>: <span className="json-str">"medium"</span>,{"\n  "}
          <span className="json-key">speed</span>: <span className="json-str">"gentle"</span>
          {"\n"}
          <span className="json-punc">{"}"}</span>
        </pre>
      </Card>
      <Arrow />
      <Card className="p-5">
        <div className="label-xs mb-3">Rendering 2 · the act</div>
        <div className="mb-2 text-[13px] font-medium">Paddle trajectory (referee)</div>
        <MiniTrajectory />
        <p className="mt-3 text-[12px] leading-relaxed text-faint">Same spec → keyframes for the MuJoCo pusher. The dream is of the exact action that executes.</p>
      </Card>
    </div>
  );
}

function Arrow() {
  return (
    <div className="hidden items-center justify-center lg:flex">
      <svg width="34" height="20" viewBox="0 0 34 20">
        <path d="M2 10 H30 M24 4 L30 10 L24 16" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" fill="none" />
      </svg>
    </div>
  );
}

function MiniTrajectory() {
  return (
    <svg viewBox="0 0 240 110" className="w-full rounded-lg border border-white/8 bg-[#2a1f15]">
      <rect x="6" y="6" width="228" height="98" rx="5" fill="#6b4a2b" opacity="0.6" />
      <line x1="200" y1="55" x2="110" y2="55" stroke="rgba(255,90,31,0.6)" strokeDasharray="3 4" />
      <motion.circle
        r="11"
        cy="55"
        fill="#e5484d"
        initial={{ cx: 170 }}
        animate={{ cx: [170, 170, 92, 92] }}
        transition={{ duration: 3.2, times: [0, 0.25, 0.7, 1], repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.rect
        width="6"
        height="26"
        y="42"
        rx="2"
        fill="#FF5A1F"
        initial={{ x: 184 }}
        animate={{ x: [184, 184, 106, 106, 184] }}
        transition={{ duration: 3.2, times: [0, 0.25, 0.7, 0.85, 1], repeat: Infinity, ease: "easeInOut" }}
      />
      <text x="12" y="20" className="fill-white/50 font-mono" fontSize="8">
        t=0.6 s → 2.6 s · 20 cm · gentle
      </text>
    </svg>
  );
}

const LIMITS: [string, string][] = [
  ["The referee is a simulator.", "MuJoCo is ground truth for the twin, not for the real world. Photo mode exists to close that gap with human-labelled outcomes."],
  ["The judge is a model too.", "We measure it: the same blind judge is run on referee clips and scored against exact physics (judge validity). Its errors are reported, not hidden."],
  ["Two seeds is a small committee.", "Seed agreement is a cheap uncertainty signal, not a calibrated probability. Disagreement routes to ASK rather than a guess."],
  ["Small n, wide intervals.", "Every number ships with a Wilson interval and n. A few dozen runs can't prove much — the ledger makes that visible."],
  ["Imagination is slow and rate-limited.", "Each 5 s FastPAN2 rollout takes ~15–25 s through Reactor, behind a token bucket. Caching and replay are always labelled in the UI."],
  ["Outcome-free captions are a heuristic.", "The linter bans outcome vocabulary, but subtle phrasing can still leak intent. Captions are shown verbatim on every card so you can check."],
];

const LADDER: [string, string, string][] = [
  ["1", "Live FastPAN2", "Reactor, first-frame conditioned, streamed"],
  ["2", "Cached rollout", "identical (frame hash, caption, seed) → content-addressed cache, badge “cached”"],
  ["3", "Full replay", "a recorded run replayed on its original timeline, badge “REPLAY”"],
];

export default function HowItWorks() {
  return (
    <div className="relative z-10 min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-[1280px] space-y-10 px-6 py-8">
        <div className="max-w-3xl">
          <div className="label-xs mb-2 text-accent">How it works</div>
          <h1 className="text-[34px] font-semibold leading-[1.1] tracking-[-0.035em]">
            Imagine every push. Commit to a prediction. <span className="text-dim">Then let physics grade it.</span>
          </h1>
          <p className="mt-3 text-[14.5px] leading-relaxed text-dim">
            Measure Twice wraps IFM's PAN 2 world model in a loop that makes its imagination accountable: diverse plans, blind judging, a gate that is allowed to abstain, a hash-locked ledger, and a referee that runs every plan — even the ones we refused.
          </p>
        </div>

        <Diagram />

        <section className="space-y-4">
          <div>
            <h2 className="text-[20px] font-semibold tracking-tight">One ActionSpec, two renderings</h2>
            <p className="mt-1 max-w-3xl text-[13.5px] text-dim">
              The plan is a tiny structured object. It deterministically becomes both the PAN 2 caption and the referee's pusher keyframes, so the world model dreams of exactly the action that is executed.
            </p>
          </div>
          <TwoRenderings />
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
          <Card className="p-5">
            <h3 className="text-[15px] font-semibold">Fallback ladder</h3>
            <p className="mt-1 text-[12.5px] text-faint">Always labelled in the UI — nothing is passed off as live.</p>
            <div className="mt-4 space-y-3">
              {LADDER.map(([n, t, d]) => (
                <div key={n} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-md border border-white/12 font-mono text-[11px]">{n}</span>
                  <div>
                    <div className="text-[13px] font-medium">{t}</div>
                    <div className="text-[12px] text-dim">{d}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="text-[15px] font-semibold">Honest limitations</h3>
            <div className="mt-4 grid gap-x-6 gap-y-4 md:grid-cols-2">
              {LIMITS.map(([t, d], i) => (
                <motion.div key={t} initial={{ opacity: 0, y: 6 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }}>
                  <div className={cx("text-[13px] font-medium")}>{t}</div>
                  <div className="mt-0.5 text-[12.5px] leading-relaxed text-dim">{d}</div>
                </motion.div>
              ))}
            </div>
          </Card>
        </section>
        <footer className="flex items-center justify-between border-t border-white/[0.06] pt-5 font-mono text-[10.5px] text-faint">
          <span>Measure Twice · IFM PAN 2 World Model Build Day</span>
          <span>Simulate twice. Act once.</span>
        </footer>
      </div>
    </div>
  );
}
