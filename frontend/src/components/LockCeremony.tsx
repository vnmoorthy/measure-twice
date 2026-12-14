import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { LockKeyhole } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Lock } from "../api/types";
import { clock } from "../lib/format";
import { useRun } from "../state/run";

const HEX = "0123456789abcdef";
const DURATION = 2300;

/**
 * Full-width "PREDICTIONS LOCKED" seal: screen flash + shockwave rings + a band whose
 * sha256 glyphs cascade through random hex before resolving left→right to the real hash.
 * Keyed by `flash` (a timestamp from the run store); renders nothing between locks.
 */
export function LockCeremony({ flash, lock }: { flash: number; lock?: Lock | null }) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(false);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!flash || !lock) return;
    setActive(true);
    const start = performance.now();
    const id = setInterval(() => {
      const e = performance.now() - start;
      setT(e);
      if (e > DURATION) {
        setActive(false);
        clearInterval(id);
      }
    }, 40);
    return () => clearInterval(id);
  }, [flash]); // eslint-disable-line react-hooks/exhaustive-deps

  const hash = (lock?.hash ?? "").padEnd(64, "0").slice(0, 64);
  const resolved = Math.floor(Math.max(0, Math.min(1, (t - 350) / 900)) * 64);
  const glyphs = reduced
    ? hash
    : hash
        .split("")
        .map((c, i) => (i < resolved ? c : HEX[(Math.random() * 16) | 0]))
        .join("");

  return (
    <AnimatePresence>
      {active && lock && (
        <motion.div key={flash} className="pointer-events-none absolute inset-0 z-50 overflow-hidden" exit={{ opacity: 0, transition: { duration: 0.3 } }}>
          {/* screen flash, portalled so it hits the whole viewport */}
          {createPortal(
            <motion.div
              className="pointer-events-none fixed inset-0 z-[80]"
              style={{ background: "radial-gradient(circle at 60% 55%, rgba(255,230,210,0.9), rgba(255,90,31,0.45) 40%, rgba(255,90,31,0) 75%)" }}
              initial={{ opacity: reduced ? 0 : 0.85 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />,
            document.body,
          )}
          {/* dim the grid */}
          <motion.div className="absolute inset-0 bg-[#03050a]/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} />
          {/* shockwave rings */}
          {!reduced &&
            [0, 0.14, 0.3].map((d, i) => (
              <motion.div
                key={i}
                className="absolute left-1/2 top-1/2 size-40 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                style={{ borderColor: i === 2 ? "rgba(92,225,255,0.7)" : "rgba(255,120,60,0.9)", boxShadow: "0 0 30px rgba(255,90,31,0.6), inset 0 0 30px rgba(255,90,31,0.4)" }}
                initial={{ scale: 0.1, opacity: 1 }}
                animate={{ scale: 9, opacity: 0 }}
                transition={{ duration: 1.1, delay: d, ease: [0.16, 1, 0.3, 1] }}
              />
            ))}
          {/* the seal band */}
          <motion.div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2"
            initial={{ scaleY: 0.02, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            transition={{ delay: 0.08, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <motion.div className="h-px bg-dream" style={{ boxShadow: "0 0 16px 2px rgba(255,90,31,0.9)" }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} />
            <div className="relative bg-[linear-gradient(90deg,rgba(10,5,2,0.4),rgba(14,7,3,0.92)_20%,rgba(14,7,3,0.92)_80%,rgba(10,5,2,0.4))] px-6 py-5 text-center backdrop-blur-md">
              <div className="absolute inset-0 bg-[repeating-linear-gradient(90deg,rgba(255,90,31,0.12)_0_1px,transparent_1px_12px)] [mask-image:linear-gradient(90deg,transparent,black_30%,black_70%,transparent)]" />
              <div className="relative flex items-center justify-center gap-4">
                <motion.span
                  className="grid size-12 place-items-center rounded-full border-2 border-dream text-dream"
                  style={{ boxShadow: "0 0 26px rgba(255,90,31,0.8), inset 0 0 14px rgba(255,90,31,0.5)" }}
                  initial={{ scale: 2.2, rotate: -90, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 420, damping: 18, delay: 0.12 }}
                >
                  <LockKeyhole className="size-6" strokeWidth={2.4} />
                </motion.span>
                <motion.div
                  className="font-mono text-[30px] font-bold uppercase text-[#ffe3d4] xl:text-[36px]"
                  style={{ textShadow: "0 0 24px rgba(255,90,31,0.95), -1.5px 0 rgba(255,90,31,0.8), 1.5px 0 rgba(92,225,255,0.7)" }}
                  initial={{ letterSpacing: "0.9em", opacity: 0 }}
                  animate={{ letterSpacing: "0.34em", opacity: 1 }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
                >
                  Predictions locked
                </motion.div>
              </div>
              <div className="relative mt-3 font-mono text-[12.5px] tracking-[0.18em] xl:text-[14px]">
                <span className="mr-3 text-dream-soft/70">SHA-256</span>
                {glyphs.split("").map((c, i) => (
                  <span key={i} className={i < resolved || reduced ? "text-[#ffd2bd]" : "text-dream/45"}>
                    {c}
                  </span>
                ))}
              </div>
              <div className="relative mt-1.5 font-mono text-[10.5px] uppercase tracking-[0.24em] text-dream-soft/70">
                {clock(lock.locked_at)} · chained to {lock.prev_hash.slice(0, 10)}… · nothing has moved yet
              </div>
            </div>
            <motion.div className="h-px bg-dream" style={{ boxShadow: "0 0 16px 2px rgba(255,90,31,0.9)" }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Persistent sha256 ticker shown under the action bar once predictions are locked. */
export function HashTicker({ lock }: { lock: Lock }) {
  const { lockFlash } = useRun();
  const [delay] = useState(() => (Date.now() - lockFlash < 3000 ? 1.9 : 0));
  const item = (
    <span className="flex shrink-0 items-center gap-3 pr-10">
      <span className="text-dream-soft/70">SHA-256</span>
      <span className="text-[#ffd2bd]">{lock.hash}</span>
      <span className="text-faint">◂ PREV</span>
      <span className="text-dim">{lock.prev_hash}</span>
      <span className="text-faint">· SEALED {clock(lock.locked_at)}</span>
    </span>
  );
  return (
    <motion.div
      initial={{ opacity: 0, scaleX: 0.4 }}
      animate={{ opacity: 1, scaleX: 1 }}
      transition={{ delay, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="hud hud-dream flex h-[26px] shrink-0 items-center overflow-hidden"
      style={{ ["--hl" as string]: "6px" }}
      title={`sha256 ${lock.hash}\nprev ${lock.prev_hash}`}
    >
      <span className="flex h-full shrink-0 items-center gap-1.5 border-r border-dream/30 bg-dream/15 px-2.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.22em] text-dream">
        <LockKeyhole className="size-3" strokeWidth={2.6} /> Locked
      </span>
      <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_4%,black_96%,transparent)]">
        <div className="mt-ticker flex w-max font-mono text-[10.5px] tracking-[0.1em]">
          {item}
          {item}
        </div>
      </div>
      <style>{`
        @keyframes mt-ticker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .mt-ticker { animation: mt-ticker 28s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .mt-ticker { animation: none; } }
      `}</style>
    </motion.div>
  );
}
