import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Api } from "../api";
import type { Health } from "../api/types";
import { setSoundEnabled } from "../lib/sound";

export type ToastKind = "info" | "success" | "error" | "score";
export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  body?: string;
  score?: { correct: number; total: number; marks: (boolean | null)[] };
}

interface AppCtx {
  api: Api;
  apiReason: "env" | "query" | "fallback" | "live";
  health: Health | null;
  healthError: boolean;
  setFastHealth: (fast: boolean) => void;
  toasts: Toast[];
  toast: (t: Omit<Toast, "id">, ms?: number) => void;
  dismiss: (id: number) => void;
  sound: boolean;
  setSound: (on: boolean) => void;
  helpOpen: boolean;
  setHelpOpen: (v: boolean) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ api, apiReason, children }: { api: Api; apiReason: AppCtx["apiReason"]; children: ReactNode }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [fast, setFastHealth] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sound, setSoundState] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const nextId = useRef(1);

  useEffect(() => {
    let alive = true;
    let failures = 0;
    const poll = async () => {
      try {
        const h = await api.health();
        failures = 0;
        if (alive) {
          setHealth(h);
          setHealthError(false);
        }
      } catch {
        // a single slow poll while the server renders must not flash red on stage
        failures += 1;
        if (alive && failures >= 3) setHealthError(true);
      }
    };
    void poll();
    const id = setInterval(poll, fast ? 1000 : 8000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [api, fast]);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (t: Omit<Toast, "id">, ms = 4200) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), ms);
    },
    [dismiss],
  );

  const setSound = useCallback((on: boolean) => {
    setSoundEnabled(on);
    setSoundState(on);
  }, []);

  const value = useMemo(
    () => ({ api, apiReason, health, healthError, setFastHealth, toasts, toast, dismiss, sound, setSound, helpOpen, setHelpOpen }),
    [api, apiReason, health, healthError, toasts, toast, dismiss, sound, setSound, helpOpen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
