import type { Api } from "./api";
import { demoApi } from "./demo";
import { liveApi } from "./live";

export type { Api } from "./api";
export { ApiError } from "./api";

export interface ApiChoice {
  api: Api;
  reason: "env" | "query" | "fallback" | "live";
}

/**
 * Pick the API implementation:
 *  - VITE_DEMO=1 at build time → demo
 *  - ?demo=1 → demo, ?live=1 → live (forced)
 *  - otherwise probe /api/health; if unreachable → demo (auto-fallback)
 */
export async function resolveApi(): Promise<ApiChoice> {
  const q = new URLSearchParams(window.location.search);
  if (import.meta.env.VITE_DEMO === "1" || import.meta.env.VITE_DEMO === "true") return { api: demoApi, reason: "env" };
  if (q.get("demo") === "1") return { api: demoApi, reason: "query" };
  if (q.get("live") === "1") return { api: liveApi, reason: "query" };
  try {
    await liveApi.health();
    return { api: liveApi, reason: "live" };
  } catch {
    return { api: demoApi, reason: "fallback" };
  }
}
