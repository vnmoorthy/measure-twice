import { ApiError, type Api, type StreamState } from "./api";
import { applyEvent, imaginationDone, scoreSummary } from "./reduce";
import { initialRunState, progressiveTimeline, synthesizeTimeline } from "./synth";
import type {
  CreateRunBody,
  DemoIndex,
  Health,
  LedgerEntry,
  Lock,
  RecordedEvent,
  RecordedRun,
  Run,
  RunEvent,
  Scene,
} from "./types";

const BASE = import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + "/";
const DEMO_ROOT = `${BASE}demo/`;

let speed = (() => {
  const q = new URLSearchParams(window.location.search).get("speed");
  const v = q ? Number(q) : 1;
  return Number.isFinite(v) && v > 0 ? v : 1;
})();
const speedListeners = new Set<(s: number) => void>();
/** Replay speed multiplier for demo mode (1 = recorded timing). */
export const getDemoSpeed = () => speed;
export function setDemoSpeed(v: number) {
  speed = v;
  speedListeners.forEach((l) => l(v));
}
export function onDemoSpeed(l: (s: number) => void) {
  speedListeners.add(l);
  return () => void speedListeners.delete(l);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms / speed));

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(DEMO_ROOT + path, { cache: "no-cache" });
  if (!res.ok) throw new ApiError(`Demo data missing: ${path} (${res.status})`, res.status);
  return (await res.json()) as T;
}

let indexP: Promise<DemoIndex> | null = null;
const index = () => (indexP ??= getJSON<DemoIndex>("index.json"));
const recCache = new Map<string, Promise<RecordedRun>>();
const recording = (id: string) => {
  let p = recCache.get(id);
  if (!p) {
    p = getJSON<RecordedRun>(`runs/${id}.json`);
    recCache.set(id, p);
  }
  return p;
};

function words(s: string) {
  return new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2));
}
function similarity(a: string, b: string) {
  const A = words(a);
  const B = words(b);
  let n = 0;
  A.forEach((w) => B.has(w) && n++);
  return n / Math.max(1, Math.min(A.size, B.size));
}

async function sha256(text: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    // insecure context fallback (non-cryptographic, display only)
    let h = 0x811c9dc5;
    let out = "";
    for (let k = 0; k < 8; k++) {
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i) ^ k, 16777619);
      out += (h >>> 0).toString(16).padStart(8, "0");
    }
    return out;
  }
}

type Listener = { onEvent: (ev: RunEvent) => void; onState?: (s: StreamState) => void };

/**
 * Replays one recorded run on a virtual clock (so the speed can change mid-run).
 * Pre-lock events play from creation; post-lock events are queued when the user hits ACT.
 */
class ReplayEngine {
  run: Run;
  final: Run;
  listeners = new Set<Listener>();
  queue: { at: number; type: RecordedEvent["type"]; data: unknown }[] = [];
  vt = 0;
  last = performance.now();
  timer: ReturnType<typeof setInterval>;
  pre: RecordedEvent[];
  lockEvent: RecordedEvent | undefined;
  post: RecordedEvent[];
  acted = new Set<string>();

  constructor(run: Run, final: Run, events: RecordedEvent[], keep: Set<string> | null) {
    this.run = run;
    this.final = final;
    const evs = events.filter((e) => e.type !== "snapshot").filter((e) => keepEvent(e, keep));
    const li = evs.findIndex((e) => e.type === "locked");
    this.pre = li >= 0 ? evs.slice(0, li) : evs;
    this.lockEvent = li >= 0 ? evs[li] : undefined;
    this.post = li >= 0 ? evs.slice(li + 1).filter((e) => !(e.type === "status" && (e.data as { status?: string })?.status === "locked")) : [];
    this.timer = setInterval(() => this.tick(), 50);
  }

  tick() {
    const now = performance.now();
    this.vt += ((now - this.last) / 1000) * speed;
    this.last = now;
    while (this.queue.length && this.queue[0].at <= this.vt) {
      const e = this.queue.shift()!;
      this.emit({ type: e.type, data: e.data });
    }
  }

  emit(ev: RunEvent) {
    let e = ev;
    if (e.type === "scored") e = { type: "scored", data: { summary: scoreSummary(this.run) } };
    this.run = applyEvent(this.run, e) ?? this.run;
    if (e.type === "scored" && this.run.plans.every((p) => p.referee?.status === "done" || p.referee?.status === "rendering"))
      this.run = { ...this.run, status: "scored" };
    this.listeners.forEach((l) => l.onEvent(e));
  }

  /** Queue events; their times are re-based so the first fires `offsetS` from now (virtual seconds). */
  schedule(events: RecordedEvent[], offsetS = 0, rebase = true) {
    const t0 = rebase && events.length ? events[0].t : 0;
    for (const e of events) this.queue.push({ at: this.vt + (e.t - t0) + offsetS, type: e.type, data: e.data });
    this.queue.sort((a, b) => a.at - b.at);
  }

  start() {
    this.schedule(this.pre, 0, false);
  }

  /** Skip ahead to the next queued event (used by the demo fast-forward). */
  skip() {
    if (this.queue.length) this.vt = Math.max(this.vt, this.queue[0].at);
  }

  dispose() {
    clearInterval(this.timer);
    this.listeners.clear();
  }
}

function keepEvent(e: RecordedEvent, keep: Set<string> | null): boolean {
  if (!keep) return true;
  const d = e.data as { plan_id?: string; plans?: { plan_id: string }[] } | undefined;
  if (d?.plan_id && e.type !== "selected") return keep.has(d.plan_id);
  if (e.type === "plans" && d?.plans) d.plans = d.plans.filter((p) => keep.has(p.plan_id));
  if (e.type === "selected" && d) d.plan_id = [...keep][0];
  return true;
}

const engines = new Map<string, ReplayEngine>();
const scenes = new Map<string, Scene>();
let counter = 0;
let lastHash = "";

export const demoApi: Api = {
  mode: "demo",

  async health(): Promise<Health> {
    let running = 0;
    let queued = 0;
    engines.forEach((e) =>
      e.run.plans.forEach((p) =>
        p.rollouts.forEach((r) => {
          if (r.status === "running") running++;
          if (r.status === "queued") queued++;
        }),
      ),
    );
    const capacity = 8;
    return {
      reactor: true,
      anthropic: true,
      openai: true,
      blender: true,
      mode: "replay",
      bucket: { tokens: Math.max(0, capacity - running - Math.max(0, queued - 0)), capacity, refill_s: 1.5, queued },
    };
  },

  async presets() {
    return (await index()).presets;
  },

  async createScene(layout) {
    const idx = await index();
    await sleep(4800);
    const id = `demo-scene-${++counter}`;
    const scene: Scene = {
      id,
      kind: "twin",
      layout,
      objects: layout.objects.map((o) => ({
        id: o.id,
        label: o.kind === "tower" ? `${o.levels ?? 5}-block tower` : `${o.color} ${o.kind}`,
      })),
      first_frame_url: idx.runs[0]?.first_frame_url ?? "media/first_frame.jpg",
      created_at: Date.now() / 1000,
    };
    scenes.set(id, scene);
    return scene;
  },

  async createPhotoScene(file) {
    const idx = await index();
    await sleep(2200);
    const rec = idx.runs[0] ? await recording(idx.runs[0].id) : null;
    const id = `demo-photo-${++counter}`;
    const scene: Scene = {
      id,
      kind: "photo",
      layout: null,
      objects: rec?.run.scene.objects ?? [],
      first_frame_url: URL.createObjectURL(file),
      created_at: Date.now() / 1000,
    };
    scenes.set(id, scene);
    return scene;
  },

  async getScene(id) {
    const s = scenes.get(id);
    if (s) return s;
    const idx = await index();
    for (const r of idx.runs) {
      const rec = await recording(r.id);
      if (rec.run.scene.id === id) return rec.run.scene;
    }
    throw new ApiError("scene not found", 404);
  },

  async defaultScene(hint) {
    const idx = await index();
    if (!idx.runs.length) return null;
    const best = hint ? [...idx.runs].sort((a, b) => similarity(hint, b.objective) - similarity(hint, a.objective))[0] : idx.runs[0];
    return (await recording(best.id)).run.scene;
  },

  async createRun(body: CreateRunBody) {
    const idx = await index();
    if (!idx.runs.length) throw new ApiError("No recorded runs in public/demo/index.json", 500);
    const target = body.command || body.objective || "";
    const ranked = [...idx.runs].sort((a, b) => similarity(target, b.objective) - similarity(target, a.objective));
    const rec = await recording(ranked[0].id);
    const events = rec.events?.length ? progressiveTimeline(rec.events, rec.run) : synthesizeTimeline(rec.run);
    const userScene = scenes.get(body.scene_id);
    const id = `replay-${ranked[0].id}-${++counter}`;
    const base = initialRunState(rec.run);
    const run: Run = {
      ...base,
      id,
      scene: userScene?.kind === "photo" ? userScene : rec.run.scene,
      objective: body.n_plans === 1 && body.command ? body.command : rec.run.objective,
      replay: true,
      created_at: Date.now() / 1000,
    };
    const keep = body.n_plans && body.n_plans < rec.run.plans.length
      ? new Set(rec.run.plans.slice(0, body.n_plans).map((p) => p.plan_id))
      : null;
    // deep clone so filtering in keepEvent never mutates the cached recording
    const engine = new ReplayEngine(run, rec.run, JSON.parse(JSON.stringify(events)), keep);
    engines.set(id, engine);
    engine.start();
    return run;
  },

  async listRuns() {
    const idx = await index();
    const mine = [...engines.values()].map((e) => ({
      id: e.run.id,
      objective: e.run.objective,
      status: e.run.status,
      created_at: e.run.created_at,
      first_frame_url: e.run.scene.first_frame_url,
    }));
    return [...mine.reverse(), ...idx.runs.map((r) => ({ id: r.id, objective: r.objective, status: "scored" as const, created_at: 0, first_frame_url: r.first_frame_url }))];
  },

  async getRun(id) {
    let e = engines.get(id);
    if (!e) {
      // a recorded run opened directly: serve its final state (already scored)
      const idx = await index();
      if (!idx.runs.some((r) => r.id === id)) throw new ApiError("run not found", 404);
      const rec = await recording(id);
      e = new ReplayEngine({ ...rec.run, replay: true }, rec.run, [], null);
      rec.run.plans.forEach((p) => e!.acted.add(p.plan_id));
      engines.set(id, e);
    }
    return e.run;
  },

  subscribe(runId, onEvent, onState) {
    const e = engines.get(runId);
    const l: Listener = { onEvent, onState };
    onState?.("connecting");
    const t = setTimeout(() => {
      if (!e) {
        onEvent({ type: "error", data: { message: "run not found" } });
        onState?.("closed");
        return;
      }
      e.listeners.add(l);
      onState?.("open");
      onEvent({ type: "snapshot", data: e.run });
    }, 60);
    return {
      close() {
        clearTimeout(t);
        e?.listeners.delete(l);
        onState?.("closed");
      },
    };
  },

  async lock(runId): Promise<Lock> {
    const e = engines.get(runId);
    if (!e) throw new ApiError("run not found", 404);
    if (e.run.lock) return e.run.lock;
    if (!imaginationDone(e.run)) throw new ApiError("imagination not finished", 409);
    await sleep(350);
    const predictions = e.run.plans.map((p) => ({
      plan_id: p.plan_id,
      verdict: p.verdict,
      seeds: p.rollouts.map((r) => ({ seed: r.seed, passes: r.passes ?? null, outcome: r.outcome?.objects ?? null })),
    }));
    const recorded = (e.lockEvent?.data as { lock?: Lock } | undefined)?.lock;
    const prev = lastHash || recorded?.prev_hash || (await index()).ledger.entries[0]?.hash || "0".repeat(64);
    const hash = await sha256(JSON.stringify({ run: runId, prev, predictions }));
    lastHash = hash;
    const lock: Lock = { hash, prev_hash: prev, locked_at: Date.now() / 1000 };
    e.emit({ type: "locked", data: { lock } });
    e.emit({ type: "status", data: { status: "locked" } });
    return lock;
  },

  async act(runId, plans) {
    const e = engines.get(runId);
    if (!e) throw new ApiError("run not found", 404);
    if (!e.run.lock) throw new ApiError("not locked", 409);
    const all = e.run.plans.map((p) => p.plan_id as string);
    const ids = (plans === "all" ? all : plans).filter((id) => !e.acted.has(id));
    if (!ids.length) throw new ApiError("those plans already ran", 409);
    ids.forEach((id) => e.acted.add(id));
    await sleep(250);
    if (e.run.scene.kind === "photo") {
      e.emit({ type: "status", data: { status: "acting" } });
      ids.forEach((id) => e.emit({ type: "referee", data: { plan_id: id, referee: { status: "pending" } } }));
      return;
    }
    const sel = new Set(ids);
    const timeline = e.post.length ? e.post : synthesizeTimeline(e.final).filter((_x, i, arr) => i > arr.findIndex((y) => y.type === "locked"));
    const evs = timeline.filter((x) => {
      const pid = (x.data as { plan_id?: string } | undefined)?.plan_id;
      if (x.type === "referee") return pid ? sel.has(pid) : false;
      if (x.type === "log" && pid) return sel.has(pid);
      if (x.type === "done") return false;
      return true;
    });
    const isFinal = e.acted.size >= all.length;
    const filtered = isFinal ? evs : evs.filter((x) => !(x.type === "status" && (x.data as { status?: string }).status === "scored"));
    e.schedule(filtered, 0.15);
  },

  async human(runId, body) {
    const e = engines.get(runId);
    if (!e) throw new ApiError("run not found", 404);
    await sleep(400);
    const plan = e.run.plans.find((p) => p.plan_id === body.plan_id);
    if (!plan) throw new ApiError("plan not found", 404);
    const objs = Object.fromEntries(
      Object.entries(body.outcome.objects).map(([k, v]) => [k, { ...v, displacement_cm: 0 }]),
    );
    const passes = !Object.values(body.outcome.objects).some((o) => o.off_table);
    const predicted = plan.verdict === "GO" ? true : plan.verdict === "BLOCK" ? false : null;
    e.emit({
      type: "referee",
      data: {
        plan_id: plan.plan_id,
        referee: {
          status: "done",
          outcome: { objects: objs, action_fidelity: true, physics_break: false, confidence: 1, notes: "human ground truth", source: "human" },
          passes,
          correct: predicted == null ? null : predicted === passes,
        },
      },
    });
    if (e.run.plans.every((p) => p.referee?.status === "done")) {
      e.emit({ type: "scored", data: {} });
    }
    return e.run;
  },

  async ledger() {
    const idx = await index();
    const session: LedgerEntry[] = [];
    engines.forEach((e) => {
      if (!e.run.lock || !e.run.plans.some((p) => p.referee?.status === "done")) return;
      if (idx.runs.some((r) => r.id === e.run.id)) return;
      session.push({
        run_id: e.run.id,
        created_at: e.run.created_at,
        objective: e.run.objective,
        first_frame_url: e.run.scene.first_frame_url,
        hash: e.run.lock.hash,
        prev_hash: e.run.lock.prev_hash,
        plans: e.run.plans.map((p) => ({
          plan_id: p.plan_id,
          label: p.label,
          verdict: p.verdict ?? "ASK",
          passes_pred: p.verdict === "GO" ? true : p.verdict === "BLOCK" ? false : null,
          passes_true: p.referee?.passes ?? null,
          correct: p.referee?.correct ?? null,
          video_url: p.rollouts[0]?.video_url,
          referee_video_url: p.referee?.video_url,
        })),
      });
    });
    return { chain_valid: idx.ledger.chain_valid, entries: [...session.reverse(), ...idx.ledger.entries] };
  },

  async metrics() {
    return (await index()).metrics;
  },

  async breaks() {
    return (await index()).breaks;
  },

  media(url) {
    if (!url) return undefined;
    if (/^(https?:|data:|blob:)/.test(url)) return url;
    if (url.startsWith(DEMO_ROOT)) return url;
    if (url.startsWith("/media/")) return DEMO_ROOT + url.slice(1);
    if (url.startsWith("/")) return BASE + url.slice(1);
    return DEMO_ROOT + url;
  },
};
