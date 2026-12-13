import { useEffect, useRef, useState } from "react";

/** Re-render every `ms` while `active`; returns Date.now(). */
export function useNow(active: boolean, ms = 100): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [active, ms]);
  return active ? now : Date.now();
}

/** Ease-out count-up from 0 to target (timer-based so it finishes even when rAF is throttled). */
export function useCountUp(target: number, duration = 1100, delay = 0): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const start = performance.now() + delay;
    const id = setInterval(() => {
      const p = Math.min(1, Math.max(0, (performance.now() - start) / duration));
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p >= 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [target, duration, delay]);
  return v;
}

export function usePrevious<T>(v: T): T | undefined {
  const r = useRef<T | undefined>(undefined);
  useEffect(() => {
    r.current = v;
  }, [v]);
  return r.current;
}
