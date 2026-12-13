import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleExclamationPoint, Info, Keyboard, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../state/app";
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
    <div className="flex items-center gap-3 rounded-lg border border-white/8 bg-black/30 px-3 py-1.5">
      {items.map((it) => {
        const ok = health ? Boolean(health[it.k]) : false;
        const color = healthError ? "#ef4444" : !health ? "#5d6068" : ok ? "#22c55e" : "#ef4444";
        return (
          <div key={it.k} className="flex items-center gap-1.5" title={`${it.label}: ${healthError ? "unreachable" : ok ? "ok" : "down"}${api.mode === "demo" ? " (demo)" : ""}`}>
            <Dot color={color} />
            <span className="text-[11px] text-dim">{it.label}</span>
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
      <span className="inline-flex items-center gap-1.5 rounded-md border border-go/25 bg-go/10 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7ee2a1]">
        <Dot color="#22c55e" pulse /> Live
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
      className="inline-flex items-center gap-1.5 rounded-md border border-ask/30 bg-ask/10 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ask"
    >
      <span className="size-1.5 rounded-full bg-ask" /> Replay{api.mode === "demo" ? " · demo" : ""}
    </span>
  );
}

export function TopNav({ route, nav }: { route: Route; nav: (r: Route) => void }) {
  const { sound, setSound, setHelpOpen } = useApp();
  const links: { r: Route; label: string }[] = [
    { r: "/", label: "Stage" },
    { r: "/ledger", label: "Ledger" },
    { r: "/how", label: "How it works" },
  ];
  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] bg-ink/70 px-5 backdrop-blur-xl">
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
              className={cx(
                "relative rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                route === l.r ? "text-fg" : "text-faint hover:text-dim",
              )}
            >
              {route === l.r && (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 -z-10 rounded-md bg-white/[0.06]"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              {l.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="flex items-center gap-2.5">
        <HealthDots />
        <ModeBadge />
        <button
          onClick={() => setSound(!sound)}
          className="rounded-md p-2 text-faint transition-colors hover:bg-white/5 hover:text-fg"
          title={sound ? "Mute stamp sounds" : "Enable stamp sounds"}
          aria-label="Toggle sound"
        >
          {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </button>
        <button
          onClick={() => setHelpOpen(true)}
          className="rounded-md p-2 text-faint transition-colors hover:bg-white/5 hover:text-fg"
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
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
            className={cx(
              "glass pointer-events-auto flex items-center gap-3 rounded-xl bg-panel/90 pl-3 pr-2",
              t.kind === "score" ? "py-3 pl-4" : "py-2.5",
            )}
          >
            {t.kind === "score" && t.score ? (
              <>
                <div className="num text-[28px] font-semibold leading-none tracking-tight">
                  {t.score.correct}
                  <span className="text-faint">/{t.score.total}</span>
                </div>
                <div className="pr-2">
                  <div className="text-[13.5px] font-semibold">{t.title}</div>
                  <div className="mt-1 flex items-center gap-1">
                    {t.score.marks.map((m, i) => (
                      <span
                        key={i}
                        className={cx("h-1.5 w-5 rounded-full", m === true ? "bg-go" : m === false ? "bg-block" : "bg-white/20")}
                      />
                    ))}
                    <span className="ml-2 text-[11px] text-dim">{t.body}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <span
                  className={cx(
                    "grid size-6 place-items-center rounded-md",
                    t.kind === "error" ? "bg-block/15 text-block" : t.kind === "success" ? "bg-go/15 text-go" : "bg-white/8 text-dim",
                  )}
                >
                  {t.kind === "error" ? <CircleExclamationPoint className="size-3.5" /> : t.kind === "success" ? <Check className="size-3.5" /> : <Info className="size-3.5" />}
                </span>
                <div className="max-w-md">
                  <div className="text-[13px] font-medium">{t.title}</div>
                  {t.body && <div className="truncate text-[12px] text-dim">{t.body}</div>}
                </div>
              </>
            )}
            <button onClick={() => dismiss(t.id)} className="rounded p-1 text-faint hover:text-fg" aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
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
      <div className="divide-y divide-white/[0.06] px-5 py-2">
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
