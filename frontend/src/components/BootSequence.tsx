import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { playBoot } from "../lib/sound";
import { BrandMedia } from "./Backdrop";
import { LogoMark } from "./Logo";

const KEY = "mt.booted";
const TOTAL_MS = 1550;

function shouldBoot() {
  try {
    if (sessionStorage.getItem(KEY)) return false;
    if (new URLSearchParams(window.location.search).has("noboot")) return false;
  } catch {
    /* storage blocked */
  }
  return true;
}

/** ≤1.6 s cinematic boot, once per browser session; any key or click skips it. */
export function BootSequence({ mode }: { mode?: "live" | "demo" }) {
  const reduced = useReducedMotion();
  const [show, setShow] = useState(() => shouldBoot());
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!show) return;
    if (reduced) {
      setShow(false);
      return;
    }
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    playBoot();
    const start = performance.now();
    const id = setInterval(() => {
      const e = performance.now() - start;
      setT(e);
      if (e >= TOTAL_MS) setShow(false);
    }, 40);
    const skip = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      setShow(false);
    };
    window.addEventListener("keydown", skip, { capture: true, once: true });
    window.addEventListener("pointerdown", skip, { capture: true, once: true });
    return () => {
      clearInterval(id);
      window.removeEventListener("keydown", skip, { capture: true });
      window.removeEventListener("pointerdown", skip, { capture: true });
    };
  }, [show, reduced]);

  const lines: [number, string, string][] = [
    [80, "INITIALIZING WORLD MODEL…", "OK"],
    [380, mode === "demo" ? "PAN 2 LINK · REPLAY CACHE MOUNTED" : "PAN 2 LINK ESTABLISHED", mode === "demo" ? "REPLAY" : "LIVE"],
    [640, "MUJOCO REFEREE ONLINE", "OK"],
    [880, "SHA-256 LEDGER CHAIN VERIFIED", "OK"],
  ];
  const progress = Math.min(1, t / (TOTAL_MS - 250));

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="boot"
          className="fixed inset-0 z-[95] grid cursor-pointer place-items-center bg-[#02040a]"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, filter: "blur(6px)", transition: { duration: 0.35 } }}
          role="status"
          aria-label="Starting Measure Twice"
        >
          <BrandMedia className="absolute inset-0 h-full w-full object-cover" style={{ opacity: 0.6, filter: "blur(1.5px) brightness(0.85)" }} />
          <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 50% 45% at 50% 50%, rgba(2,4,10,0.88), rgba(2,4,10,0.45) 70%, rgba(2,4,10,0.7))" }} />
          <div
            className="absolute inset-0 opacity-40"
            style={{
              backgroundImage: "linear-gradient(rgba(92,225,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(92,225,255,0.08) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
              maskImage: "radial-gradient(ellipse 60% 50% at 50% 50%, black, transparent)",
              WebkitMaskImage: "radial-gradient(ellipse 60% 50% at 50% 50%, black, transparent)",
            }}
          />
          <motion.div
            className="absolute left-0 right-0 h-px bg-real/60"
            style={{ boxShadow: "0 0 18px 2px rgba(92,225,255,0.6)" }}
            initial={{ top: "0%" }}
            animate={{ top: "100%" }}
            transition={{ duration: 1.3, ease: "easeInOut" }}
          />
          <div className="relative w-[440px] max-w-[90vw]">
            <motion.div className="mb-6 flex items-center gap-3" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
              <LogoMark size={34} />
              <div>
                <div className="chroma text-[20px] font-semibold uppercase tracking-[0.32em]">Measure Twice</div>
                <div className="label-xs mt-1 text-real/80">Imagination control · v2.0</div>
              </div>
            </motion.div>
            <div className="space-y-1.5 font-mono text-[11.5px] tracking-[0.12em]">
              {lines.map(([at, txt, tag]) =>
                t >= at ? (
                  <motion.div key={txt} className="flex items-center gap-3" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.15 }}>
                    <span className="text-faint">{String(Math.round(at / 10)).padStart(3, "0")}</span>
                    <span className="flex-1 text-fg">{txt}</span>
                    <span className={tag === "LIVE" ? "text-go" : tag === "REPLAY" ? "text-ask" : "text-real"}>[{tag}]</span>
                  </motion.div>
                ) : null,
              )}
            </div>
            <div className="mt-5 h-[3px] w-full overflow-hidden bg-white/[0.06]">
              <div className="h-full bg-gradient-to-r from-dream via-[#ffb38f] to-real" style={{ width: `${progress * 100}%`, boxShadow: "0 0 12px rgba(92,225,255,0.7)" }} />
            </div>
            <div className="mt-2 flex justify-between font-mono text-[9.5px] uppercase tracking-[0.2em] text-faint">
              <span>Simulate twice · act once</span>
              <span>press any key to skip</span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
