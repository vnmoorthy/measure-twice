import { motion } from "framer-motion";
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, Check, LockKeyhole, Move, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Approach, Outcome, Verdict } from "../api/types";
import { clock, cx, shortHash } from "../lib/format";

// ---------- verdict ----------
const VERDICT_STYLE: Record<Verdict, { cls: string; dot: string; sub: string }> = {
  GO: { cls: "border-go/40 bg-go/12 text-[#86efac]", dot: "#22c55e", sub: "seeds agree · rule holds" },
  BLOCK: { cls: "border-block/40 bg-block/12 text-[#fca5a5]", dot: "#ef4444", sub: "seeds agree · rule breaks" },
  ASK: { cls: "border-ask/40 bg-ask/12 text-[#fcd34d]", dot: "#f5a524", sub: "seeds disagree" },
};

export function VerdictChip({ verdict, size = "md", title }: { verdict: Verdict; size?: "sm" | "md" | "lg"; title?: string }) {
  const s = VERDICT_STYLE[verdict];
  return (
    <motion.span
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 520, damping: 24 }}
      title={title ?? s.sub}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-md border font-mono font-bold tracking-[0.12em]",
        s.cls,
        size === "sm" && "px-1.5 py-0.5 text-[10px]",
        size === "md" && "px-2.5 py-1 text-[12px]",
        size === "lg" && "px-3.5 py-1.5 text-[15px]",
      )}
    >
      <span className="size-1.5 rounded-full" style={{ background: s.dot, boxShadow: `0 0 8px ${s.dot}` }} />
      {verdict}
      {verdict === "ASK" && size !== "sm" && <span className="font-sans text-[10px] font-medium tracking-normal opacity-75">seeds disagree</span>}
    </motion.span>
  );
}

export const verdictColor = (v?: Verdict | null) => (v === "GO" ? "#22c55e" : v === "BLOCK" ? "#ef4444" : v === "ASK" ? "#f5a524" : "#5d6068");

// ---------- approach ----------
export const APPROACH_ICON: Record<Approach, typeof ArrowRight> = {
  left: ArrowRight, // paddle comes from the left, pushes toward +x (screen right)
  right: ArrowLeft,
  front: ArrowUp, // away from camera
  back: ArrowDown,
};

// ---------- outcomes ----------
export interface Effect {
  id: string;
  label: string;
  kind: "off" | "topple" | "move";
  cm: number;
}

export function effectsOf(outcome: Outcome | undefined, labels: Record<string, string>): Effect[] {
  if (!outcome) return [];
  const out: Effect[] = [];
  for (const [id, o] of Object.entries(outcome.objects ?? {})) {
    const label = labels[id] ?? id;
    if (o.off_table) out.push({ id, label, kind: "off", cm: o.displacement_cm });
    else if (o.toppled) out.push({ id, label, kind: "topple", cm: o.displacement_cm });
    else if (o.moved) out.push({ id, label, kind: "move", cm: o.displacement_cm });
  }
  const rank = { off: 0, topple: 1, move: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}

export function summarize(outcome: Outcome | undefined, labels: Record<string, string>): string {
  const fx = effectsOf(outcome, labels);
  if (!outcome) return "—";
  if (!fx.length) return "nothing moves";
  return fx
    .slice(0, 3)
    .map((e) => `${e.label} ${e.kind === "off" ? "falls off" : e.kind === "topple" ? "topples" : "moves"}`)
    .join(", ");
}

export function EffectChip({ e, muted }: { e: Effect; muted?: boolean }) {
  const Icon = e.kind === "off" ? ArrowDownToLine : e.kind === "topple" ? RotateCcw : Move;
  const cls =
    e.kind === "off"
      ? "border-block/30 bg-block/10 text-[#fca5a5]"
      : e.kind === "topple"
        ? "border-ask/30 bg-ask/10 text-[#fcd34d]"
        : "border-white/10 bg-white/[0.04] text-fg/85";
  return (
    <span
      title={`${e.label}: ${e.kind === "off" ? "off the table" : e.kind === "topple" ? "toppled" : "moved"}${e.cm ? ` · ${e.cm.toFixed(0)} cm` : ""}`}
      className={cx("inline-flex items-center gap-1 rounded-md border px-1.5 py-[2px] text-[11px] leading-4", cls, muted && "opacity-60")}
    >
      <Icon className="size-3" strokeWidth={2.2} />
      <span className="max-w-[110px] truncate">{e.label}</span>
    </span>
  );
}

export function OutcomeChips({ outcome, labels, max = 3, empty = "nothing moves" }: { outcome?: Outcome; labels: Record<string, string>; max?: number; empty?: string }) {
  const fx = effectsOf(outcome, labels);
  if (!outcome) return <span className="text-[11px] text-faint">—</span>;
  if (!fx.length) return <span className="text-[11px] text-dim">{empty}</span>;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {fx.slice(0, max).map((e) => (
        <EffectChip key={e.id} e={e} />
      ))}
      {fx.length > max && <span className="text-[11px] text-faint">+{fx.length - max}</span>}
    </span>
  );
}

export const PassDot = ({ pass, size = 8 }: { pass?: boolean | null; size?: number }) => (
  <span
    className="inline-block shrink-0 rounded-full"
    style={{
      width: size,
      height: size,
      background: pass === true ? "#22c55e" : pass === false ? "#ef4444" : "rgba(255,255,255,0.18)",
    }}
  />
);

// ---------- JSON ----------
const TOKEN = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],])/g;

export function JsonView({ value, className }: { value: unknown; className?: string }) {
  const text = JSON.stringify(value, null, 2) ?? "null";
  const nodes: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    let cls = "json-num";
    if (tok.startsWith('"')) cls = tok.trimEnd().endsWith(":") ? "json-key" : "json-str";
    else if (/true|false|null/.test(tok)) cls = "json-bool";
    else if (/[{}[\],]/.test(tok)) cls = "json-punc";
    nodes.push(
      <span key={i++} className={cls}>
        {tok}
      </span>,
    );
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <pre className={cx("whitespace-pre-wrap break-words font-mono text-[11px] leading-[1.6] text-fg/80", className)}>{nodes}</pre>;
}

// ---------- synced video ----------
/** Keep a group of <video> elements in lock-step. Index 0 is the leader. */
export function useSyncedVideos(key: string) {
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  useEffect(() => {
    const vids = () => refs.current.filter((v): v is HTMLVideoElement => !!v);
    const start = () => {
      for (const v of vids()) {
        try {
          v.currentTime = 0;
        } catch {
          /* not ready */
        }
        v.play().catch(() => undefined);
      }
    };
    start();
    const sync = () => {
      const all = vids();
      const leader = all[0];
      if (!leader) return;
      for (const v of all.slice(1)) {
        if (leader.readyState < 2 || v.readyState < 2) continue;
        const target = Math.min(leader.currentTime, (v.duration || 99) - 0.05);
        if (Math.abs(v.currentTime - target) > 0.15) v.currentTime = target;
        if (!leader.paused && v.paused) v.play().catch(() => undefined);
      }
    };
    const id = setInterval(sync, 200);
    return () => clearInterval(id);
  }, [key]);
  return (i: number) => (el: HTMLVideoElement | null) => {
    refs.current[i] = el;
  };
}

/** Muted looping clip; pauses while off-screen so galleries with dozens of clips stay smooth. */
export function Clip({ src, register, className, poster }: { src?: string; register?: (el: HTMLVideoElement | null) => void; className?: string; poster?: string }) {
  const local = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = local.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) el.play().catch(() => undefined);
        else el.pause();
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [src]);
  if (!src) return null;
  return (
    <video
      ref={(el) => {
        local.current = el;
        register?.(el);
      }}
      src={src}
      poster={poster}
      muted
      loop
      autoPlay
      playsInline
      preload="metadata"
      className={cx("h-full w-full object-cover", className)}
    />
  );
}

// ---------- stamps ----------
export function LockStamp({ lock, delay = 0, compact }: { lock: { hash: string; locked_at: number }; delay?: number; compact?: boolean }) {
  return (
    <motion.div
      className="pointer-events-none absolute inset-0 z-20 grid place-items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.25 } }}
      transition={{ delay }}
    >
      <motion.div
        initial={{ scale: 2.6, rotate: -18, opacity: 0, filter: "blur(6px)" }}
        animate={{ scale: 1, rotate: -9, opacity: 1, filter: "blur(0px)" }}
        transition={{ delay, type: "spring", stiffness: 520, damping: 20, mass: 0.9 }}
        className={cx(
          "relative rounded-lg border-[3px] border-accent bg-ink/75 text-center text-accent backdrop-blur-[2px]",
          compact ? "px-3 py-1.5" : "px-5 py-2.5",
        )}
        style={{ boxShadow: "0 0 0 1px rgba(255,90,31,0.25), 0 0 40px -6px rgba(255,90,31,0.55), inset 0 0 0 2px rgba(7,8,10,0.6)" }}
      >
        <div className="absolute inset-[3px] rounded-[5px] border border-accent/40" />
        <div className={cx("flex items-center justify-center gap-2 font-mono font-bold uppercase tracking-[0.2em]", compact ? "text-[11px]" : "text-[15px]")}>
          <LockKeyhole className={compact ? "size-3.5" : "size-4"} strokeWidth={2.5} />
          Predictions locked
        </div>
        <div className={cx("mt-1 font-mono tracking-[0.12em] text-accent/80", compact ? "text-[9px]" : "text-[11px]")}>
          {clock(lock.locked_at)} · sha256 {shortHash(lock.hash, 4)}
        </div>
      </motion.div>
    </motion.div>
  );
}

export function RealityStamp({ correct, pass }: { correct: boolean | null | undefined; pass?: boolean }) {
  const decided = correct === true || correct === false;
  const color = correct === true ? "#22c55e" : correct === false ? "#ef4444" : "#9a9ca3";
  const text = correct === true ? "Predicted" : correct === false ? "Missed" : pass ? "Reality: pass" : "Reality: fail";
  const Icon = correct === true ? Check : correct === false ? X : null;
  return (
    <motion.div
      className="pointer-events-none absolute z-30"
      initial={{ left: "50%", top: "50%", x: "-50%", y: "-50%", scale: 2.4, opacity: 0, rotate: 14 }}
      animate={{
        left: ["50%", "50%", "50%", "100%"],
        top: ["50%", "50%", "50%", "100%"],
        x: ["-50%", "-50%", "-50%", "-108%"],
        y: ["-50%", "-50%", "-50%", "-118%"],
        scale: [2.4, 1, 1, 0.62],
        opacity: [0, 1, 1, 1],
        rotate: [14, 6, 6, 6],
      }}
      transition={{ duration: 2.6, times: [0, 0.12, 0.72, 1], ease: ["backOut", "linear", "easeInOut"] }}
    >
      <div
        className="flex items-center gap-2 whitespace-nowrap rounded-lg border-[3px] bg-ink/70 px-4 py-2 font-mono text-[18px] font-bold uppercase tracking-[0.18em] backdrop-blur-[2px]"
        style={{ borderColor: color, color, boxShadow: `0 0 36px -6px ${color}` }}
      >
        {Icon && <Icon className="size-5" strokeWidth={3} />}
        {text}
      </div>
      {!decided && <div className="mt-1 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-dim">gate asked · not scored</div>}
    </motion.div>
  );
}
