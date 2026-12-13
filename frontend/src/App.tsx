import { AnimatePresence, motion } from "framer-motion";
import { lazy, Suspense, useEffect, useState } from "react";
import { resolveApi, type ApiChoice } from "./api";
import { ShortcutHelp, Toasts, TopNav, useHashRoute, type Route } from "./components/Chrome";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LogoMark } from "./components/Logo";
import Stage from "./pages/Stage";
import { AppProvider, useApp } from "./state/app";
import { RunProvider, isActed, useRun } from "./state/run";

const Ledger = lazy(() => import("./pages/Ledger"));
const HowItWorks = lazy(() => import("./pages/HowItWorks"));

export default function App() {
  const [choice, setChoice] = useState<ApiChoice | null>(null);
  useEffect(() => {
    void resolveApi().then(setChoice);
  }, []);
  if (!choice) return <Boot />;
  return (
    <ErrorBoundary>
      <AppProvider api={choice.api} apiReason={choice.reason}>
        <RunProvider>
          <Shell />
        </RunProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}

function Boot() {
  return (
    <div className="grid h-full place-items-center">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-3">
        <LogoMark size={40} />
        <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">connecting to the lab…</div>
      </motion.div>
    </div>
  );
}

function Shell() {
  const [route, nav] = useHashRoute();
  const { apiReason, api, toast } = useApp();
  useShortcuts(route, nav);
  useEffect(() => {
    if (api.mode === "demo" && apiReason === "fallback")
      toast({ kind: "info", title: "Backend unreachable — demo mode", body: "Replaying recorded runs. Start the backend on :8000 for live imagination." }, 6500);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative flex h-full flex-col">
      <TopNav route={route} nav={nav} />
      <AnimatePresence mode="wait">
        <motion.div
          key={route}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.22 }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <Suspense fallback={<div className="p-8 font-mono text-[11px] text-faint">loading…</div>}>
            {route === "/" ? <Stage /> : route === "/ledger" ? <Ledger /> : <HowItWorks />}
          </Suspense>
        </motion.div>
      </AnimatePresence>
      <Toasts />
      <ShortcutHelp />
    </div>
  );
}

function useShortcuts(route: Route, nav: (r: Route) => void) {
  const { setHelpOpen } = useApp();
  const { rehearse, lock, act, run, setFocus, focus, actedIds } = useRun();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = e.key;
      if (k === "?") {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (k === "Escape") {
        setHelpOpen(false);
        setFocus(null);
        return;
      }
      const lower = k.toLowerCase();
      if (lower === "r") {
        e.preventDefault();
        if (route !== "/") nav("/");
        if (!run || run.status === "scored" || run.status === "error" || (run.lock && run.plans.every((p) => isActed(p, actedIds)))) void rehearse();
        return;
      }
      if (route !== "/") return;
      if (lower === "l") {
        e.preventDefault();
        void lock();
      } else if (lower === "a") {
        e.preventDefault();
        if (run?.lock) {
          const unacted = run.plans.filter((p) => !isActed(p, actedIds)).map((p) => p.plan_id as string);
          if (unacted.length) void act(unacted.length === run.plans.length ? "all" : unacted);
        } else if (run) void lock();
      } else if (/^[1-4]$/.test(k)) {
        const p = run?.plans[Number(k) - 1];
        if (p) setFocus(focus === p.plan_id ? null : p.plan_id);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [route, nav, rehearse, lock, act, run, setFocus, focus, setHelpOpen, actedIds]);
}
