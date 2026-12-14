import { motion } from "framer-motion";
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, Check, LockKeyhole, Move, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Approach, Outcome, Verdict } from "../api/types";
import { clock, cx, shortHash } from "../lib/format";

// ---------- verdict ----------
const VERDICT_STYLE: Record<Verdict, { cls: string; dot: string; sub: string }> = {
  GO: { cls: "border-go/50 bg-go/[0.12] text-go", dot: "#3dff8f", sub: "seeds agree · rule holds" },
  BLOCK: { cls: "border-block/55 bg-block/[0.13] text-[#ff8a9b]", dot: "#ff3d5a", sub: "seeds agree · rule breaks" },
  ASK: { cls: "border-ask/50 bg-ask/[0.12] text-ask", dot: "#ffb224", sub: "seeds disagree" },
};

export function VerdictChip({ verdict, size = "md", title }: { verdict: Verdict; size?: "sm" | "md" | "lg"; title?: string }) {
  const s = VERDICT_STYLE[verdict];
  return (
    <motion.span
      initial={{ scale: 0.6, opacity: 0, filter: "blur(4px)" }}
      animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
      transition={{ type: "spring", stiffness: 520, damping: 24 }}
      title={title ?? s.sub}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-[2px] border font-mono font-bold tracking-[0.18em]",
        s.cls,
        size === "sm" && "px-1.5 py-0.5 text-[10px]",
        size === "md" && "px-2.5 py-1 text-[13px]",
        size === "lg" && "px-3.5 py-1.5 text-[15px]",
      )}
      style={{ boxShadow: `0 0 16px -4px ${s.dot}88, inset 0 0 12px -6px ${s.dot}`, textShadow: `0 0 10px ${s.dot}aa` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: s.dot, boxShadow: `0 0 8px ${s.dot}` }} />
      {verdict}
      {verdict === "ASK" && size !== "sm" && <span className="font-sans text-[10px] font-medium tracking-normal opacity-75">seeds disagree</span>}
    </motion.span>
  );
}

export const verdictColor = (v?: Verdict | null) => (v === "GO" ? "#3dff8f" : v === "BLOCK" ? "#ff3d5a" : v === "ASK" ? "#ffb224" : "#4a5465");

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
      ? "border-block/35 bg-block/10 text-[#ff9aa9]"
      : e.kind === "topple"
        ? "border-ask/35 bg-ask/10 text-[#ffd27a]"
        : "border-[rgba(150,200,255,0.16)] bg-[rgba(150,200,255,0.05)] text-fg/90";
  return (
    <span
      title={`${e.label}: ${e.kind === "off" ? "off the table" : e.kind === "topple" ? "toppled" : "moved"}${e.cm ? ` · ${e.cm.toFixed(0)} cm` : ""}`}
      className={cx("inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-[2px] text-[11px] leading-4", cls, muted && "opacity-60")}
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
      background: pass === true ? "#3dff8f" : pass === false ? "#ff3d5a" : "rgba(255,255,255,0.18)",
      boxShadow: pass === true ? "0 0 6px #3dff8f" : pass === false ? "0 0 6px #ff3d5a" : "none",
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
/** Per-card seal shown after LOCK until reality arrives. */
export function LockStamp({ lock, delay = 0, compact }: { lock: { hash: string; locked_at: number }; delay?: number; compact?: boolean }) {
  return (
    <motion.div
      className="pointer-events-none absolute inset-0 z-20 grid place-items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.25 } }}
      transition={{ delay: delay + 1.2 }}
    >
      <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(255,90,31,0.06)_0_2px,transparent_2px_10px)]" />
      <motion.div
        initial={{ scale: 1.8, opacity: 0, filter: "blur(8px)" }}
        animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
        transition={{ delay: delay + 1.2, type: "spring", stiffness: 520, damping: 22 }}
        className={cx("hud hud-dream relative bg-[#0a0603]/80 text-center text-dream", compact ? "px-3 py-1.5" : "px-5 py-2.5")}
        style={{ ["--hl" as string]: "8px" }}
      >
        <div className={cx("flex items-center justify-center gap-2 font-mono font-bold uppercase tracking-[0.26em]", compact ? "text-[10.5px]" : "text-[13px]")} style={{ textShadow: "0 0 12px rgba(255,90,31,0.8)" }}>
          <LockKeyhole className={compact ? "size-3.5" : "size-4"} strokeWidth={2.5} />
          Locked
        </div>
        <div className={cx("mt-1 font-mono tracking-[0.12em] text-dream-soft/90", compact ? "text-[9px]" : "text-[10.5px]")}>
          {clock(lock.locked_at)} · {shortHash(lock.hash, 4)}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** ✓ / ✗ seal: lands big in the middle after the reality wipe, then docks in the corner. */
export function RealityStamp({ correct, pass, delay = 0.7 }: { correct: boolean | null | undefined; pass?: boolean; delay?: number }) {
  const decided = correct === true || correct === false;
  const color = correct === true ? "#3dff8f" : correct === false ? "#ff3d5a" : "#a1acbd";
  const text = correct === true ? "Predicted" : correct === false ? "Missed" : pass ? "Reality: pass" : "Reality: fail";
  const Icon = correct === true ? Check : correct === false ? X : null;
  return (
    <motion.div
      className="pointer-events-none absolute z-30"
      initial={{ left: "50%", top: "50%", x: "-50%", y: "-50%", scale: 2.2, opacity: 0 }}
      animate={{
        left: ["50%", "50%", "50%", "100%"],
        top: ["50%", "50%", "50%", "100%"],
        x: ["-50%", "-50%", "-50%", "-106%"],
        y: ["-50%", "-50%", "-50%", "-114%"],
        scale: [2.2, 1, 1, 0.66],
        opacity: [0, 1, 1, 1],
      }}
      transition={{ duration: 2.6, delay, times: [0, 0.12, 0.72, 1], ease: ["backOut", "linear", "easeInOut"] }}
    >
      <div className="relative flex items-center gap-2.5 whitespace-nowrap rounded-[3px] border bg-[#03050a]/80 py-1.5 pl-1.5 pr-4 backdrop-blur-[3px]" style={{ borderColor: color, boxShadow: `0 0 30px -4px ${color}, inset 0 0 16px -8px ${color}` }}>
        <span className="relative grid size-9 place-items-center rounded-full border-2" style={{ borderColor: color, color, boxShadow: `0 0 14px ${color}` }}>
          <svg viewBox="0 0 36 36" className="absolute -inset-[5px] size-[46px] animate-[spin_8s_linear_infinite]">
            {Array.from({ length: 24 }).map((_, i) => (
              <line key={i} x1="18" y1="0.5" x2="18" y2={i % 3 ? "2" : "3.5"} stroke={color} strokeOpacity="0.7" strokeWidth="0.8" transform={`rotate(${i * 15} 18 18)`} />
            ))}
          </svg>
          {Icon ? <Icon className="size-5" strokeWidth={3.2} /> : <span className="font-mono text-[12px] font-bold">?</span>}
        </span>
        <span className="font-mono text-[17px] font-bold uppercase tracking-[0.22em]" style={{ color, textShadow: `0 0 14px ${color}` }}>
          {text}
        </span>
      </div>
      {!decided && <div className="mt-1 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-dim">gate asked · not scored</div>}
    </motion.div>
  );
}

/** Cyan scan line that wipes left→right, uncovering whatever sits beneath (the referee clip). */
export function RealityWipe({ duration = 0.9 }: { duration?: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
      <motion.div
        className="absolute inset-0 bg-[#03050a]"
        initial={{ clipPath: "inset(0 0 0 0%)" }}
        animate={{ clipPath: "inset(0 0 0 100%)" }}
        transition={{ duration, ease: [0.65, 0, 0.35, 1] }}
      >
        <div className="absolute inset-0 bg-[linear-gradient(rgba(92,225,255,0.12)_1px,transparent_1px),linear-gradient(90deg,rgba(92,225,255,0.12)_1px,transparent_1px)] bg-[size:16px_16px]" />
      </motion.div>
      <motion.div
        className="absolute inset-y-0 w-[3px] bg-real"
        style={{ boxShadow: "0 0 18px 4px rgba(92,225,255,0.8), 0 0 60px 10px rgba(92,225,255,0.35)" }}
        initial={{ left: "0%", opacity: 1 }}
        animate={{ left: "100%", opacity: [1, 1, 0] }}
        transition={{ duration, ease: [0.65, 0, 0.35, 1] }}
      />
    </div>
  );
}
