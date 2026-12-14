import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
const REAL_NODES = new Set(["lock", "referee", "ledger"]);
const nodeColor = (id: string) => (REAL_NODES.has(id) ? "#5CE1FF" : "#FF5A1F");

function Brackets({ x, y, w, h, c, l = 9 }: { x: number; y: number; w: number; h: number; c: string; l?: number }) {
  return (
    <path
      d={`M${x},${y + l} V${y} H${x + l} M${x + w - l},${y} H${x + w} V${y + l} M${x + w},${y + h - l} V${y + h} H${x + w - l} M${x + l},${y + h} H${x} V${y + h - l}`}
      fill="none"
      stroke={c}
      strokeWidth={1.6}
    />
  );
}

function Diagram() {
  const [sel, setSel] = useState<string>("pan2");
  const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));
  const active = byId[sel];
  const seg = CYCLE / (EDGES.length + 1);
  const reduced = useReducedMotion();
  return (
    <Card ticks className="overflow-hidden">
      <div className="relative">
        <svg viewBox="0 0 1240 440" className="block w-full">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="rgba(150,210,255,0.5)" />
            </marker>
            <radialGradient id="pulse">
              <stop offset="0" stopColor="#fff2ea" stopOpacity="1" />
              <stop offset="0.35" stopColor="#FF5A1F" stopOpacity="0.9" />
              <stop offset="1" stopColor="#FF5A1F" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="pulse-real">
              <stop offset="0" stopColor="#effcff" stopOpacity="1" />
              <stop offset="0.35" stopColor="#5CE1FF" stopOpacity="0.9" />
              <stop offset="1" stopColor="#5CE1FF" stopOpacity="0" />
            </radialGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <pattern id="pcb" width="20" height="20" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="rgba(150,210,255,0.14)" />
            </pattern>
          </defs>
          <rect width="1240" height="440" fill="url(#pcb)" />
          {/* dream / reality zones */}
          <text x={30} y={34} className="font-mono" fontSize={10} fill="rgba(255,138,92,0.75)" letterSpacing="3">
            ◂ IMAGINATION · PAN 2
          </text>
          <text x={1210} y={420} textAnchor="end" className="font-mono" fontSize={10} fill="rgba(92,225,255,0.75)" letterSpacing="3">
            REALITY · PHYSICS ▸
          </text>
          {/* feedback loop: ledger → scene */}
          <path d={`M${byId.ledger.x},${byId.ledger.y + NH / 2} C 120,${byId.ledger.y + NH / 2} 110,${byId.scene.y + NH + 40} ${byId.scene.x + NW / 2},${byId.scene.y + NH}`} fill="none" stroke="rgba(150,210,255,0.22)" strokeDasharray="4 6" markerEnd="url(#arrow)" />
          <text x={150} y={300} className="font-mono" fontSize={10} fill="rgba(150,210,255,0.55)">
            next rehearsal · learn where PAN 2 breaks
          </text>
          {EDGES.map(([a, b], i) => {
            const d = edgePath(byId[a], byId[b]);
            const t0 = (i * seg) / CYCLE;
            const t1 = ((i + 1) * seg) / CYCLE;
            const real = REAL_NODES.has(a);
            const c = real ? "#5CE1FF" : "#FF5A1F";
            return (
              <g key={`${a}-${b}`}>
                <path d={d} fill="none" stroke={c} strokeOpacity={0.18} strokeWidth={6} />
                <path d={d} fill="none" stroke={c} strokeOpacity={0.55} strokeWidth={1.3} markerEnd="url(#arrow)" />
                {!reduced && (
                  <>
                    <path d={d} fill="none" stroke={c} strokeWidth={1.8} strokeDasharray="2 10" opacity={0.8} filter="url(#glow)">
                      <animate attributeName="stroke-dashoffset" from="24" to="0" dur="1.2s" repeatCount="indefinite" />
                    </path>
                    <circle r={9} fill={real ? "url(#pulse-real)" : "url(#pulse)"}>
                      <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" path={d} keyPoints="0;0;1;1" keyTimes={`0;${t0.toFixed(3)};${t1.toFixed(3)};1`} calcMode="linear" />
                      <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes={`0;${t0.toFixed(3)};${(t0 + 0.005).toFixed(3)};${t1.toFixed(3)};${(t1 + 0.005).toFixed(3)};1`} />
                    </circle>
                  </>
                )}
              </g>
            );
          })}
          {NODES.map((n, i) => {
            const w = n.w ?? NW;
            const h = n.id === "pan2" ? NH + 16 : NH;
            const on = sel === n.id;
            const c = nodeColor(n.id);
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
                  rx={3}
                  fill={on ? `${c}1f` : "rgba(6,12,24,0.85)"}
                  stroke={on ? c : n.accent ? `${c}88` : "rgba(150,210,255,0.16)"}
                  strokeWidth={on ? 1.4 : 1}
                  style={on ? { filter: `drop-shadow(0 0 10px ${c})` } : undefined}
                />
                <Brackets x={n.x - 3} y={n.y - 3} w={w + 6} h={h + 6} c={on || n.accent ? c : "rgba(150,210,255,0.45)"} />
                <circle cx={n.x + w - 12} cy={n.y + 12} r={2.2} fill={c} opacity={on ? 1 : 0.5} />
                <text x={n.x + 14} y={n.y + 27} fontSize={13} fontWeight={600} className="fill-[#e8eef7] uppercase" style={{ letterSpacing: "0.08em" }}>
                  {n.title}
                </text>
                <text x={n.x + 14} y={n.y + 46} fontSize={10.5} className="font-mono" fill={on ? c : "rgba(170,190,215,0.7)"}>
                  {n.sub}
                </text>
                {n.id === "pan2" &&
                  Array.from({ length: 8 }).map((_, k) => (
                    <rect key={k} x={n.x + 14 + k * 21.5} y={n.y + 58} width={17} height={9} rx={1} fill="#FF5A1F" opacity={reduced ? 0.6 : undefined}>
                      {!reduced && <animate attributeName="opacity" values="0.15;0.95;0.15" dur="2.4s" begin={`${k * 0.3}s`} repeatCount="indefinite" />}
                    </rect>
                  ))}
                {n.id === "gate" && (
                  <g>
                    {[
                      ["#3dff8f", 0],
                      ["#ff3d5a", 1],
                      ["#ffb224", 2],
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
      <div className="border-t border-[rgba(150,200,255,0.08)] px-6 py-4">
        <AnimatePresence mode="wait">
          <motion.div key={active.id} initial={{ opacity: 0, y: 4, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="flex gap-6">
            <div className="w-48 shrink-0">
              <div className="text-[14px] font-semibold uppercase tracking-[0.12em]" style={{ color: nodeColor(active.id), textShadow: `0 0 12px ${nodeColor(active.id)}88` }}>
                {active.title}
              </div>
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
      <Card className="p-5" tone="dream">
        <div className="label-xs mb-3 text-dream-soft">Rendering 1 · the dream</div>
        <div className="mb-2 text-[13px] font-medium">PAN 2 caption event</div>
        <pre className="whitespace-pre-wrap rounded-[2px] border border-[rgba(150,200,255,0.1)] bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-fg/80">
          <span className="json-key">"time_range_sec"</span>: <span className="json-str">"0.6 to 2.6"</span>,{"\n"}
          <span className="json-key">"action"</span>: <span className="json-str">"&lt;|Subject1|&gt; pushes &lt;|Subject2|&gt; slowly and steadily toward the left side of the table"</span>
        </pre>
        <p className="mt-3 text-[12px] leading-relaxed text-faint">What the robot does — never what happens. The linter enforces it.</p>
      </Card>
      <Arrow />
      <Card className="relative flex flex-col justify-center p-5" ticks>
        <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08), 0 0 50px -16px rgba(150,210,255,0.5)" }} />
        <div className="label-xs mb-3 text-fg">One ActionSpec</div>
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
      <Card className="p-5" tone="real">
        <div className="label-xs mb-3 text-real">Rendering 2 · the act</div>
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
        <path d="M2 10 H30 M24 4 L30 10 L24 16" stroke="rgba(150,210,255,0.55)" strokeWidth="1.5" fill="none" style={{ filter: "drop-shadow(0 0 4px rgba(92,225,255,0.8))" }} />
      </svg>
    </div>
  );
}

function MiniTrajectory() {
  return (
    <svg viewBox="0 0 240 110" className="w-full rounded-[2px] border border-real/25 bg-[#040a14]">
      <defs>
        <pattern id="mt-bp" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M12 0H0V12" fill="none" stroke="rgba(92,225,255,0.12)" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect x="6" y="6" width="228" height="98" rx="2" fill="url(#mt-bp)" stroke="rgba(92,225,255,0.5)" strokeWidth="0.8" />
      {Array.from({ length: 23 }).map((_, i) => (
        <line key={i} x1={6 + i * 10} x2={6 + i * 10} y1="104" y2={i % 5 ? 101 : 98} stroke="rgba(92,225,255,0.6)" strokeWidth="0.6" />
      ))}
      <line x1="200" y1="55" x2="110" y2="55" stroke="rgba(92,225,255,0.7)" strokeDasharray="3 4" />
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
      <text x="12" y="20" className="font-mono" fill="rgba(92,225,255,0.8)" fontSize="8">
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
          <div className="label-xs mb-3 flex items-center gap-2 text-real">
            <span>03</span>
            <span className="h-px w-4 bg-real/50" />
            How it works · system schematic
          </div>
          <h1 className="text-[34px] font-semibold leading-[1.1] tracking-[-0.02em]">
            <span className="glow-dream">Imagine</span> every push. Commit to a prediction. <span className="glow-real">Then let physics grade it.</span>
          </h1>
          <p className="mt-3 text-[14.5px] leading-relaxed text-dim">
            Measure Twice wraps IFM's PAN 2 world model in a loop that makes its imagination accountable: diverse plans, blind judging, a gate that is allowed to abstain, a hash-locked ledger, and a referee that runs every plan — even the ones we refused.
          </p>
        </div>

        <Diagram />

        <section className="space-y-4">
          <div>
            <h2 className="text-[16px] font-semibold uppercase tracking-[0.16em]">One ActionSpec, two renderings</h2>
            <p className="mt-1 max-w-3xl text-[13.5px] text-dim">
              The plan is a tiny structured object. It deterministically becomes both the PAN 2 caption and the referee's pusher keyframes, so the world model dreams of exactly the action that is executed.
            </p>
          </div>
          <TwoRenderings />
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
          <Card className="p-5">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.16em]">Fallback ladder</h3>
            <p className="mt-1 text-[12.5px] text-faint">Always labelled in the UI — nothing is passed off as live.</p>
            <div className="mt-4 space-y-3">
              {LADDER.map(([n, t, d]) => (
                <div key={n} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-[2px] border border-real/40 font-mono text-[11px] text-real">{n}</span>
                  <div>
                    <div className="text-[13px] font-medium">{t}</div>
                    <div className="text-[12px] text-dim">{d}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.16em]">Honest limitations</h3>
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
        <footer className="flex items-center justify-between border-t border-[rgba(150,200,255,0.1)] pt-5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-faint">
          <span>Measure Twice · IFM PAN 2 World Model Build Day</span>
          <span>Simulate twice. Act once.</span>
        </footer>
      </div>
    </div>
  );
}
