import { ApiError, type Api, type StreamState } from "./api";
import type { RunEvent, RunEventType } from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "";

async function req<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctrl = new AbortController();
  const timer = init?.timeoutMs ? setTimeout(() => ctrl.abort(), init.timeoutMs) : undefined;
  try {
    const res = await fetch(API_BASE + path, { ...init, signal: ctrl.signal });
    const text = await res.text();
    let body: unknown = undefined;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = text;
    }
    if (!res.ok) {
      const detail =
        (body && typeof body === "object" && "detail" in body
          ? String((body as { detail: unknown }).detail)
          : typeof body === "string" && body
            ? body.slice(0, 200)
            : res.statusText) || `HTTP ${res.status}`;
      throw new ApiError(detail, res.status);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error).name === "AbortError") throw new ApiError(`Request timed out: ${path}`, 0);
    throw new ApiError(`Network error: ${(e as Error).message}`, 0);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const EVENT_TYPES: RunEventType[] = [
  "snapshot",
  "status",
  "predicate",
  "plans",
  "plan_frame",
  "rollout",
  "baseline",
  "verdict",
  "selected",
  "locked",
  "referee",
  "scored",
  "log",
  "error",
  "done",
];

export const liveApi: Api = {
  mode: "live",
  health: () => req("/api/health", { timeoutMs: 4000 }),
  presets: () => req("/api/presets"),
  createScene: (layout) => req("/api/scenes", json({ layout })),
  createPhotoScene: (file) => {
    const fd = new FormData();
    fd.append("file", file, "capture.jpg");
    return req("/api/scenes/photo", { method: "POST", body: fd });
  },
  getScene: (id) => req(`/api/scenes/${encodeURIComponent(id)}`),
  defaultScene: async () => {
    const id = localStorage.getItem("mt.scene");
    if (!id) return null;
    try {
      return await req(`/api/scenes/${encodeURIComponent(id)}`, { timeoutMs: 4000 });
    } catch {
      return null;
    }
  },
  createRun: (body) => req("/api/runs", json(body)),
  listRuns: () => req("/api/runs"),
  getRun: (id) => req(`/api/runs/${encodeURIComponent(id)}`),
  lock: (id) => req(`/api/runs/${encodeURIComponent(id)}/lock`, { method: "POST" }),
  act: async (id, plans) => {
    await req(`/api/runs/${encodeURIComponent(id)}/act`, json({ plans }));
  },
  human: (id, body) => req(`/api/runs/${encodeURIComponent(id)}/human`, json(body)),
  ledger: () => req("/api/ledger"),
  metrics: () => req("/api/metrics"),
  breaks: () => req("/api/breaks"),
  media: (url) => {
    if (!url) return undefined;
    if (/^(https?:|data:|blob:)/.test(url)) return url;
    return API_BASE + (url.startsWith("/") ? url : "/" + url);
  },

  subscribe(runId, onEvent, onState) {
    let es: EventSource | null = null;
    let closed = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const setState = (s: StreamState) => onState?.(s);

    const connect = () => {
      if (closed) return;
      setState(attempt === 0 ? "connecting" : "reconnecting");
      es = new EventSource(`${API_BASE}/api/runs/${encodeURIComponent(runId)}/events`);
      es.onopen = () => {
        attempt = 0;
        setState("open");
      };
      const handler = (type: RunEventType) => (msg: MessageEvent) => {
        let data: unknown = {};
        try {
          data = msg.data ? JSON.parse(msg.data) : {};
        } catch {
          data = { message: msg.data };
        }
        onEvent({ type, data } as RunEvent);
      };
      for (const t of EVENT_TYPES) es.addEventListener(t, handler(t) as EventListener);
      // Untyped "message" events: allow {type, data} envelopes too.
      es.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data);
          if (parsed && typeof parsed.type === "string") onEvent(parsed as RunEvent);
        } catch {
          /* ignore */
        }
      };
      es.onerror = () => {
        // EventSource retries on its own while CONNECTING; if it gave up, back off and reconnect.
        if (closed) return;
        if (es && es.readyState === EventSource.CLOSED) {
          es.close();
          attempt += 1;
          const delay = Math.min(8000, 500 * 2 ** Math.min(attempt, 4));
          setState("reconnecting");
          retryTimer = setTimeout(connect, delay);
        } else {
          setState("reconnecting");
        }
      };
    };
    connect();
    return {
      close() {
        closed = true;
        if (retryTimer) clearTimeout(retryTimer);
        es?.close();
        setState("closed");
      },
    };
  },
};
