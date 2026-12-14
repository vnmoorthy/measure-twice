import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../api";
import type { StreamState } from "../api/api";
import { applyEvent, imaginationDone, scoreSummary } from "../api/reduce";
import type { HumanTruthBody, Layout, Run, RunEvent, Scene } from "../api/types";
import { playSeal } from "../lib/sound";
import { useApp } from "./app";

type Busy = null | "scene" | "photo" | "rehearse" | "lock" | "act" | "human";

/** A plan counts as "acted" once the referee is doing anything, or once we asked for it. */
export function isActed(plan: { plan_id: string; referee?: { status: string } }, actedIds: Set<string>): boolean {
  return !!plan.referee && (plan.referee.status !== "pending" || actedIds.has(plan.plan_id));
}

export const SUGGESTIONS = [
  "Clear the red cup off the center without knocking anything off the table",
  "Topple the tower but keep the bottle standing",
  "Move the ball to the far side gently",
  "Push the box toward the camera without touching the cup",
];

interface RunCtx {
  objective: string;
  setObjective: (s: string) => void;
  preflight: boolean;
  setPreflight: (v: boolean) => void;
  scene: Scene | null;
  run: Run | null;
  stream: StreamState;
  logs: { at: number; message: string }[];
  busy: Busy;
  startedAt: number | null;
  imaginedAt: number | null;
  rolloutStart: Record<string, number>;
  lockFlash: number;
  focus: string | null;
  setFocus: (id: string | null) => void;
  setScene: (s: Scene) => void;
  renderScene: (layout: Layout) => Promise<Scene | null>;
  capturePhoto: (blob: Blob) => Promise<Scene | null>;
  rehearse: (opts?: { objective?: string; preflight?: boolean }) => Promise<void>;
  lock: () => Promise<void>;
  act: (plans: "all" | string[]) => Promise<void>;
  human: (body: HumanTruthBody) => Promise<boolean>;
  reset: () => void;
  attach: (runId: string) => Promise<void>;
  actedIds: Set<string>;
  canLock: boolean;
}

const Ctx = createContext<RunCtx | null>(null);

function errMsg(e: unknown) {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e);
}

export function RunProvider({ children }: { children: ReactNode }) {
  const { api, toast, setFastHealth } = useApp();
  const [scene, setSceneState] = useState<Scene | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [stream, setStream] = useState<StreamState>("closed");
  const [busy, setBusy] = useState<Busy>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [imaginedAt, setImaginedAt] = useState<number | null>(null);
  const [rolloutStart, setRolloutStart] = useState<Record<string, number>>({});
  const [lockFlash, setLockFlash] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [objective, setObjective] = useState(SUGGESTIONS[0]);
  const [preflight, setPreflight] = useState(false);
  const [actedIds, setActedIds] = useState<Set<string>>(() => new Set());
  const [logs, setLogs] = useState<{ at: number; message: string }[]>([]);
  const runRef = useRef<Run | null>(null);
  runRef.current = run;

  // initial scene
  useEffect(() => {
    let alive = true;
    api
      .defaultScene(SUGGESTIONS[0])
      .then((s) => alive && s && setSceneState((cur) => cur ?? s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);

  const setScene = useCallback(
    (s: Scene) => {
      setSceneState(s);
      if (api.mode === "live") localStorage.setItem("mt.scene", s.id);
    },
    [api],
  );

  // ---- SSE subscription ----
  const runId = run?.id;
  useEffect(() => {
    if (!runId) return;
    let refetchTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefetch = () => {
      if (api.mode !== "live") return;
      if (refetchTimer) clearTimeout(refetchTimer);
      refetchTimer = setTimeout(() => {
        api
          .getRun(runId)
          .then((r) => setRun((cur) => (cur && cur.id === r.id ? r : cur)))
          .catch(() => undefined);
      }, 350);
    };
    const onEvent = (ev: RunEvent) => {
      if (ev.type === "log" && ev.data?.message) {
        setLogs((l) => [...l.slice(-60), { at: Date.now(), message: String(ev.data.message) }]);
      }
      if (ev.type === "rollout" && ev.data?.rollout?.status === "running") {
        const key = `${ev.data.plan_id}-${ev.data.rollout.seed}`;
        const sa = ev.data.rollout.started_at as number | undefined;
        const at = sa && Math.abs(sa * 1000 - Date.now()) < 120000 ? sa * 1000 : Date.now();
        setRolloutStart((m) => (m[key] ? m : { ...m, [key]: at }));
      }
      if (ev.type === "snapshot") {
        // seed start times for rollouts already running when we connected
        const snap = (ev.data?.run ?? ev.data) as Run;
        snap?.plans?.forEach((p) =>
          p.rollouts.forEach((r) => {
            if (r.status === "running") {
              const key = `${p.plan_id}-${r.seed}`;
              const at = r.started_at && Math.abs(r.started_at * 1000 - Date.now()) < 120000 ? r.started_at * 1000 : Date.now();
              setRolloutStart((m) => (m[key] ? m : { ...m, [key]: at }));
            }
          }),
        );
      }
      setRun((cur) => {
        if (cur && cur.id !== runId) return cur;
        return applyEvent(cur, ev);
      });
      if (ev.type === "scored") {
        setTimeout(() => {
          const r = runRef.current;
          const s = ev.data?.summary?.total ? ev.data.summary : r?.summary?.total ? r.summary : scoreSummary(r);
          toast(
            {
              kind: "score",
              title: `${s.correct}/${s.total} predictions correct`,
              body: "Locked predictions vs. physics referee",
              score: { ...s, marks: r?.plans.filter((p) => p.referee?.status === "done" || p.referee?.status === "rendering").map((p) => p.referee?.correct ?? null) ?? [] },
            },
            7000,
          );
        }, 900);
      }
      if (ev.type === "error") toast({ kind: "error", title: "Run error", body: ev.data?.message ?? "Unknown error" });
      if (ev.type !== "log") scheduleRefetch();
    };
    const sub = api.subscribe(runId, onEvent, setStream);
    return () => {
      if (refetchTimer) clearTimeout(refetchTimer);
      sub.close();
    };
  }, [runId, api, toast]);

  const done = imaginationDone(run);
  useEffect(() => {
    if (done && !imaginedAt) setImaginedAt(Date.now());
  }, [done, imaginedAt]);

  const imagining = !!run && !done && run.status !== "error";
  useEffect(() => {
    setFastHealth(imagining);
  }, [imagining, setFastHealth]);

  const renderScene = useCallback(
    async (layout: Layout) => {
      setBusy("scene");
      try {
        const s = await api.createScene(layout);
        setScene(s);
        toast({ kind: "success", title: "Scene rendered", body: `${s.objects.length} objects · Blender twin` });
        return s;
      } catch (e) {
        toast({ kind: "error", title: "Render failed", body: errMsg(e) });
        return null;
      } finally {
        setBusy(null);
      }
    },
    [api, setScene, toast],
  );

  const capturePhoto = useCallback(
    async (blob: Blob) => {
      setBusy("photo");
      try {
        const s = await api.createPhotoScene(blob);
        setScene(s);
        toast({ kind: "success", title: "Photo scene ready", body: `${s.objects.length} objects detected` });
        return s;
      } catch (e) {
        toast({ kind: "error", title: "Photo upload failed", body: errMsg(e) });
        return null;
      } finally {
        setBusy(null);
      }
    },
    [api, setScene, toast],
  );

  const rehearse = useCallback(
    async (opts?: { objective?: string; preflight?: boolean }) => {
      const pf = opts?.preflight ?? preflight;
      const obj = opts?.objective ?? objective;
      if (!scene) {
        toast({ kind: "error", title: "No scene yet", body: "Render a scene or capture a photo first." });
        return;
      }
      const text = obj.trim();
      if (!text) {
        toast({ kind: "error", title: pf ? "Type a command" : "Type an objective" });
        return;
      }
      if (busy === "rehearse") return;
      setBusy("rehearse");
      try {
        const body = pf
          ? { scene_id: scene.id, objective: text, command: text, n_plans: 1, n_seeds: 2 }
          : { scene_id: scene.id, objective: text, n_plans: 4, n_seeds: 2 };
        setRolloutStart({});
        setLogs([]);
        setActedIds(new Set());
        setImaginedAt(null);
        setFocus(null);
        const r = await api.createRun(body);
        setStartedAt(Date.now());
        setRun(r);
        if (r.scene && r.scene.id !== scene.id) setSceneState(r.scene);
        if (api.mode === "demo" && r.objective !== text && !pf) {
          toast({ kind: "info", title: "Replaying closest recording", body: `“${r.objective}”` }, 5000);
        }
      } catch (e) {
        toast({ kind: "error", title: "Could not start rehearsal", body: errMsg(e) });
      } finally {
        setBusy(null);
      }
    },
    [api, scene, busy, toast, objective, preflight],
  );

  const lock = useCallback(async () => {
    const r = runRef.current;
    if (!r || r.lock) return;
    if (!imaginationDone(r)) {
      toast({ kind: "error", title: "Still imagining", body: "LOCK unlocks when every future is judged." });
      return;
    }
    setBusy("lock");
    try {
      const l = await api.lock(r.id);
      setRun((cur) => (cur && cur.id === r.id ? { ...cur, lock: l, status: cur.status === "gated" ? "locked" : cur.status } : cur));
      setLockFlash(Date.now());
      playSeal();
    } catch (e) {
      toast({ kind: "error", title: "Lock failed", body: errMsg(e) });
    } finally {
      setBusy(null);
    }
  }, [api, toast]);

  const act = useCallback(
    async (plans: "all" | string[]) => {
      const r = runRef.current;
      if (!r) return;
      if (!r.lock) {
        toast({ kind: "error", title: "Lock first", body: "Predictions must be hash-locked before anything happens." });
        return;
      }
      setBusy("act");
      try {
        await api.act(r.id, plans);
        const ids = plans === "all" ? r.plans.map((p) => p.plan_id as string) : plans;
        setActedIds((cur) => new Set([...cur, ...ids]));
        // optimistic: mark as pending so cards flip immediately
        setRun((cur) =>
          cur && cur.id === r.id
            ? {
                ...cur,
                status: "acting",
                plans: cur.plans.map((p) => (ids.includes(p.plan_id) && !p.referee ? { ...p, referee: { status: "pending" } } : p)),
              }
            : cur,
        );
      } catch (e) {
        toast({ kind: "error", title: "Act failed", body: errMsg(e) });
      } finally {
        setBusy(null);
      }
    },
    [api, toast],
  );

  const human = useCallback(
    async (body: HumanTruthBody) => {
      const r = runRef.current;
      if (!r) return false;
      setBusy("human");
      try {
        const updated = await api.human(r.id, body);
        setRun((cur) => (cur && cur.id === updated.id ? updated : cur));
        toast({ kind: "success", title: `Ground truth recorded for plan ${body.plan_id}` });
        return true;
      } catch (e) {
        toast({ kind: "error", title: "Could not save truth", body: errMsg(e) });
        return false;
      } finally {
        setBusy(null);
      }
    },
    [api, toast],
  );

  const attach = useCallback(
    async (runId: string) => {
      try {
        const r = await api.getRun(runId);
        setRolloutStart({});
        setLogs([]);
        setActedIds(new Set());
        setFocus(null);
        // reopened run: deliberation = when the last imagined future finished, not "now"
        const ends = (r.plans ?? []).flatMap((p) => (p.rollouts ?? []).map((ro) => {
          const x = ro as { started_at?: number; latency_s?: number };
          return x.started_at && x.latency_s ? (x.started_at + x.latency_s) * 1000 : 0;
        }));
        const lastEnd = Math.max(0, ...ends);
        setImaginedAt(imaginationDone(r) ? (lastEnd > 0 ? lastEnd : Date.now()) : null);
        setStartedAt(r.created_at ? r.created_at * 1000 : Date.now());
        setRun(r);
        if (r.scene) setSceneState(r.scene);
        setObjective(r.objective);
      } catch (e) {
        toast({ kind: "error", title: "Could not open run", body: errMsg(e) });
      }
    },
    [api, toast],
  );

  // deep link: ?run=<id> opens a recorded/live run directly (used for sharing and README screenshots)
  useEffect(() => {
    const rid = new URLSearchParams(window.location.search).get("run");
    if (rid) void attach(rid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const reset = useCallback(() => {
    setRun(null);
    setLogs([]);
    setActedIds(new Set());
    setStartedAt(null);
    setImaginedAt(null);
    setRolloutStart({});
    setFocus(null);
  }, []);

  const value = useMemo<RunCtx>(
    () => ({
      objective,
      setObjective,
      preflight,
      setPreflight,
      scene,
      run,
      stream,
      logs,
      busy,
      startedAt,
      imaginedAt,
      rolloutStart,
      lockFlash,
      focus,
      setFocus,
      setScene,
      renderScene,
      capturePhoto,
      rehearse,
      lock,
      act,
      human,
      reset,
      attach,
      actedIds,
      canLock: !!run && done && !run.lock,
    }),
    [objective, preflight, scene, run, stream, logs, busy, startedAt, imaginedAt, rolloutStart, lockFlash, focus, setScene, renderScene, capturePhoto, rehearse, lock, act, human, reset, attach, actedIds, done],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRun(): RunCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useRun outside RunProvider");
  return c;
}
