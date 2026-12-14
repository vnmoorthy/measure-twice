import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleExclamationPoint, Info, Keyboard, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp, type Toast } from "../state/app";
import { cx } from "../lib/format";
import { Wordmark } from "./Logo";
import { Dot, Kbd, Modal } from "./ui";

export type Route = "/" | "/ledger" | "/how";

export function useHashRoute(): [Route, (r: Route) => void] {
  const read = (): Route => {
    const h = window.location.hash.replace(/^#/, "") || "/";
    return h === "/ledger" || h === "/how" ? h : "/";
  };
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const nav = (r: Route) => {
    window.location.hash = r;
  };
  return [route, nav];
}

export function HealthDots() {
  const { health, healthError, api } = useApp();
  const items: { k: keyof NonNullable<typeof health>; label: string }[] = [
    { k: "reactor", label: "Reactor" },
    { k: "anthropic", label: "Claude" },
    { k: "openai", label: "OpenAI" },
    { k: "blender", label: "Blender" },
  ];
  return (
    <div className="flex items-center gap-3 rounded-[3px] border border-[rgba(150,200,255,0.12)] bg-black/40 px-2.5 py-1.5">
      <span className="label-xs hidden text-[9px] xl:inline">Links</span>
      {items.map((it) => {
        const ok = health ? Boolean(health[it.k]) : false;
        const color = healthError ? "#ff3d5a" : !health ? "#4a5465" : ok ? "#3dff8f" : "#ff3d5a";
        return (
          <div key={it.k} className="flex items-center gap-1.5" title={`${it.label}: ${healthError ? "unreachable" : ok ? "ok" : "down"}${api.mode === "demo" ? " (demo)" : ""}`}>
            <span className="size-[7px] rounded-[1px]" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">{it.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ModeBadge({ replay }: { replay?: boolean }) {
  const { api, apiReason, health } = useApp();
  const isReplay = api.mode === "demo" || replay || health?.mode === "replay";
  if (!isReplay) {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-go/35 bg-go/10 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-go shadow-[0_0_16px_-6px_rgba(61,255,143,0.7)]">
        <Dot color="#3dff8f" pulse /> Live
      </span>
    );
  }
  const title =
    api.mode === "demo"
      ? apiReason === "fallback"
        ? "Backend unreachable — replaying recorded runs"
        : "Static demo build — replaying recorded runs"
      : "Served from cache / replay";
  return (
    <span
      title={title}
      className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-ask/40 bg-ask/10 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-ask shadow-[0_0_16px_-6px_rgba(255,178,36,0.7)]"
    >
      <span className="size-1.5 animate-pulse rounded-full bg-ask" /> Replay{api.mode === "demo" ? " · demo" : ""}
    </span>
  );
}

function MissionClock() {
  const [now, setNow] = useState(() => new Date());
  const [t0] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const el = Math.floor((now.getTime() - t0) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="hidden flex-col items-end leading-none 2xl:flex" aria-hidden>
      <span className="num text-[11px] text-fg">
        {pad(now.getUTCHours())}:{pad(now.getUTCMinutes())}:{pad(now.getUTCSeconds())}
        <span className="ml-1 text-[9px] text-faint">UTC</span>
      </span>
      <span className="num mt-1 text-[9px] tracking-[0.14em] text-faint">
        T+{pad(Math.floor(el / 3600))}:{pad(Math.floor(el / 60) % 60)}:{pad(el % 60)}
      </span>
    </div>
  );
}

export function TopNav({ route, nav }: { route: Route; nav: (r: Route) => void }) {
  const { sound, setSound, setHelpOpen } = useApp();
  const links: { r: Route; label: string; idx: string }[] = [
    { r: "/", label: "Stage", idx: "01" },
    { r: "/ledger", label: "Ledger", idx: "02" },
    { r: "/how", label: "How it works", idx: "03" },
  ];
  return (
    <header className="ticks-bottom relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-[rgba(150,200,255,0.10)] bg-[#03050a]/70 px-5 backdrop-blur-xl">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-real/40 to-transparent" />
      <div className="flex items-center gap-8">
        <a href="#/" className="outline-none" aria-label="Measure Twice home">
          <Wordmark />
        </a>
        <nav className="flex items-center gap-1">
          {links.map((l) => (
            <a
              key={l.r}
              href={`#${l.r}`}
              onClick={(e) => {
                e.preventDefault();
                nav(l.r);
              }}
              aria-current={route === l.r ? "page" : undefined}
              className={cx(
                "relative flex h-8 items-center gap-2 px-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] transition-colors",
                route === l.r ? "text-fg" : "text-faint hover:text-dim",
              )}
            >
              <span className={cx("text-[9px]", route === l.r ? "text-real" : "text-faint/70")}>{l.idx}</span>
              {l.label}
              {route === l.r && (
                <motion.span
                  layoutId="nav-pill"
                  className="hud absolute inset-0 -z-10 bg-real/[0.06]"
                  style={{ ["--hc" as string]: "rgba(92,225,255,0.9)", ["--hl" as string]: "6px", borderColor: "rgba(92,225,255,0.15)" }}
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                >
                  <span className="absolute inset-x-3 -bottom-[11px] h-[2px] bg-real shadow-[0_0_10px_rgba(92,225,255,0.9)]" />
                </motion.span>
              )}
            </a>
          ))}
        </nav>
      </div>
      <div className="flex items-center gap-2.5">
        <MissionClock />
        <HealthDots />
        <ModeBadge />
        <button
          onClick={() => setSound(!sound)}
          className={cx("rounded-[3px] border p-1.5 transition-colors", sound ? "border-real/40 text-real" : "border-transparent text-faint hover:border-white/10 hover:text-fg")}
          title={sound ? "Mute HUD sounds" : "Enable HUD sounds"}
          aria-label="Toggle sound"
          aria-pressed={sound}
        >
          {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </button>
        <button
          onClick={() => setHelpOpen(true)}
          className="rounded-[3px] border border-transparent p-1.5 text-faint transition-colors hover:border-white/10 hover:text-fg"
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard className="size-4" />
        </button>
      </div>
    </header>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 24, scaleX: 0.6 }}
            animate={{ opacity: 1, y: 0, scaleX: 1 }}
            exit={{ opacity: 0, y: 8, scaleX: 0.9 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
            className={cx(
              "hud pointer-events-auto flex items-center gap-3 bg-panel/90 pl-3 pr-2",
              t.kind === "score" ? "hud-real py-3 pl-4" : "py-2.5",
              t.kind === "error" && "border-block/40",
            )}
            style={t.kind === "error" ? { ["--hc" as string]: "rgba(255,61,90,0.9)" } : undefined}
          >
            {t.kind === "score" && t.score ? <ScoreReadout t={t} /> : (
              <>
                <span
                  className={cx(
                    "grid size-6 place-items-center rounded-[2px] border",
                    t.kind === "error" ? "border-block/40 bg-block/15 text-block" : t.kind === "success" ? "border-go/40 bg-go/10 text-go" : "border-real/30 bg-real/10 text-real",
                  )}
                >
                  {t.kind === "error" ? <CircleExclamationPoint className="size-3.5" /> : t.kind === "success" ? <Check className="size-3.5" /> : <Info className="size-3.5" />}
                </span>
                <div className="max-w-md">
                  <div className="text-[13px] font-medium">{t.title}</div>
                  {t.body && <div className="truncate font-mono text-[11px] text-dim">{t.body}</div>}
                </div>
              </>
            )}
            <button onClick={() => dismiss(t.id)} className="self-start rounded p-1 text-faint hover:text-fg" aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function ScoreReadout({ t }: { t: Toast }) {
  const s = t.score!;
  const ratio = s.total ? s.correct / s.total : 0;
  return (
    <div className="flex items-center gap-4">
      <div className="relative grid size-[62px] place-items-center">
        <svg viewBox="0 0 62 62" className="absolute inset-0 -rotate-90">
          <circle cx="31" cy="31" r="27" fill="none" stroke="rgba(150,200,255,0.12)" strokeWidth="3" />
          <motion.circle
            cx="31"
            cy="31"
            r="27"
            fill="none"
            stroke="#5CE1FF"
            strokeWidth="3"
            strokeLinecap="butt"
            strokeDasharray={2 * Math.PI * 27}
            initial={{ strokeDashoffset: 2 * Math.PI * 27 }}
            animate={{ strokeDashoffset: 2 * Math.PI * 27 * (1 - ratio) }}
            transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
            style={{ filter: "drop-shadow(0 0 4px rgba(92,225,255,0.8))" }}
          />
          {Array.from({ length: 24 }).map((_, i) => (
            <line key={i} x1="31" y1="1" x2="31" y2={i % 6 ? "3" : "5"} stroke="rgba(150,200,255,0.35)" strokeWidth="1" transform={`rotate(${i * 15} 31 31)`} />
          ))}
        </svg>
        <div className="num chroma text-[22px] font-semibold leading-none">
          {s.correct}
          <span className="text-[13px] text-faint">/{s.total}</span>
        </div>
      </div>
      <div className="pr-2">
        <div className="label-xs text-real">Ledger updated · score</div>
        <div className="mt-1 text-[14px] font-semibold">{t.title}</div>
        <div className="mt-1.5 flex items-center gap-1">
          {s.marks.map((m, i) => (
            <motion.span
              key={i}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: 0.3 + i * 0.08 }}
              className={cx("h-2 w-6 rounded-[1px]", m === true ? "bg-go shadow-[0_0_8px_rgba(61,255,143,0.7)]" : m === false ? "bg-block shadow-[0_0_8px_rgba(255,61,90,0.7)]" : "bg-white/20")}
            />
          ))}
          <span className="ml-2 font-mono text-[10.5px] text-dim">{t.body}</span>
        </div>
      </div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ["R", "Rehearse the objective (imagine 4 futures)"],
  ["L", "Lock predictions into the hash chain"],
  ["A", "Act: run all four realities"],
  ["1 – 4", "Focus plan A – D"],
  ["Esc", "Close focus / dialogs"],
  ["?", "Show this help"],
];

export function ShortcutHelp() {
  const { helpOpen, setHelpOpen } = useApp();
  return (
    <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Keyboard shortcuts" subtitle="Built for driving the live demo from a clicker or keyboard.">
      <div className="divide-y divide-[rgba(150,200,255,0.08)] px-5 py-2">
        {SHORTCUTS.map(([k, d]) => (
          <div key={k} className="flex items-center justify-between py-2.5 text-[13px]">
            <span className="text-dim">{d}</span>
            <Kbd>{k}</Kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
