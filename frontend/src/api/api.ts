import type {
  BreakItem,
  CreateRunBody,
  Health,
  HumanTruthBody,
  LedgerPayload,
  Lock,
  Metrics,
  Layout,
  Preset,
  Run,
  RunEvent,
  RunListItem,
  Scene,
} from "./types";

export type StreamState = "connecting" | "open" | "reconnecting" | "closed";

export interface Subscription {
  close(): void;
}

/** The single seam between UI and backend. Two implementations: liveApi (fetch + SSE) and demoApi (recorded replay). */
export interface Api {
  readonly mode: "live" | "demo";
  health(): Promise<Health>;
  presets(): Promise<Preset[]>;
  createScene(layout: Layout): Promise<Scene>;
  createPhotoScene(file: Blob): Promise<Scene>;
  getScene(id: string): Promise<Scene>;
  /** A scene to show on first load (demo: the recorded scene; live: the last scene this browser rendered). */
  defaultScene(hint?: string): Promise<Scene | null>;
  createRun(body: CreateRunBody): Promise<Run>;
  getRun(id: string): Promise<Run>;
  /** Recent runs (GET /api/runs) */
  listRuns(): Promise<RunListItem[]>;
  subscribe(
    runId: string,
    onEvent: (ev: RunEvent) => void,
    onState?: (s: StreamState) => void,
  ): Subscription;
  lock(runId: string): Promise<Lock>;
  act(runId: string, plans: "all" | string[]): Promise<void>;
  human(runId: string, body: HumanTruthBody): Promise<Run>;
  ledger(): Promise<LedgerPayload>;
  metrics(): Promise<Metrics>;
  breaks(): Promise<BreakItem[]>;
  /** Resolve a media URL from a payload into something a <video>/<img> can load. */
  media(url: string | undefined | null): string | undefined;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
