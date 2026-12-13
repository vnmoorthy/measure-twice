export const shortHash = (h?: string | null, n = 4) => (h ? `${h.slice(0, n)}…${h.slice(-n)}` : "—");

export function clock(epochS?: number | null): string {
  if (!epochS) return "--:--:--";
  const d = new Date(epochS * 1000);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function dateTime(epochS: number): string {
  const d = new Date(epochS * 1000);
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
export const secs = (s: number) => `${s.toFixed(1)} s`;

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export const DIST_CM = { short: 8, medium: 20, long: 40 } as const;

export const OBJ_COLORS: Record<string, string> = {
  red: "#e5484d",
  blue: "#3b82f6",
  green: "#22a55e",
  yellow: "#f5d90a",
  white: "#e8e8ea",
  black: "#2a2c31",
  orange: "#f97316",
  purple: "#a855f7",
  teal: "#14b8a6",
  pink: "#ec4899",
};
