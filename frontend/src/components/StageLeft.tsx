import { AnimatePresence, motion } from "framer-motion";
import { Aperture, Camera, Image as ImageIcon, PencilRuler, Sparkles, Terminal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Layout } from "../api/types";
import { useApp } from "../state/app";
import { SUGGESTIONS, useRun } from "../state/run";
import { cx } from "../lib/format";
import { DEFAULT_LAYOUT, SceneBuilder } from "./SceneBuilder";
import { Button, Card, EmptyState, Tabs } from "./ui";

type Tab = "scene" | "builder" | "webcam";

export function SceneCard() {
  const { api } = useApp();
  const { scene, renderScene, busy, run } = useRun();
  const [tab, setTab] = useState<Tab>("scene");
  const [layout, setLayout] = useState<Layout>(() => structuredClone(scene?.layout ?? DEFAULT_LAYOUT));
  const [revealKey, setRevealKey] = useState(0);
  const locked = !!run && run.status !== "scored" && run.status !== "error";

  useEffect(() => {
    if (scene?.layout) setLayout(structuredClone(scene.layout));
  }, [scene?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const doRender = async () => {
    const s = await renderScene(layout);
    if (s) {
      setRevealKey((k) => k + 1);
      setTab("scene");
    }
  };

  return (
    <Card className="flex shrink-0 flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
        <div className="label-xs">Scene</div>
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "scene", label: "Frame", icon: <ImageIcon className="size-3" /> },
            { value: "builder", label: "Builder", icon: <PencilRuler className="size-3" /> },
            { value: "webcam", label: "Webcam", icon: <Camera className="size-3" /> },
          ]}
        />
      </div>
      {tab === "scene" && (
        <div className="relative aspect-[1248/704] w-full overflow-hidden bg-black">
          {scene ? (
            <>
              <motion.img
                key={`${scene.id}-${revealKey}`}
                src={api.media(scene.first_frame_url)}
                alt="First frame"
                className="h-full w-full object-cover"
                initial={{ clipPath: revealKey ? "inset(0 100% 0 0)" : "inset(0 0% 0 0)", filter: revealKey ? "blur(8px)" : "blur(0px)" }}
                animate={{ clipPath: "inset(0 0% 0 0)", filter: "blur(0px)" }}
                transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/80 to-transparent px-2.5 pb-2 pt-8">
                <span className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[10px] text-fg/80 backdrop-blur">
                  {scene.kind === "twin" ? "Blender twin · first frame" : "Photo · webcam still"}
                </span>
                <span className="font-mono text-[10px] text-dim">{scene.objects.length} objects</span>
              </div>
              {busy === "scene" && <div className="shimmer-sweep" />}
            </>
          ) : (
            <EmptyState
              icon={<PencilRuler className="size-5" />}
              title="No scene yet"
              body="Lay out a tabletop in the builder and render it, or snap a webcam photo."
              action={
                <Button size="sm" onClick={() => setTab("builder")}>
                  Open builder
                </Button>
              }
            />
          )}
        </div>
      )}
      {tab === "builder" && (
        <div className={cx(locked && "pointer-events-none opacity-60")}>
          <SceneBuilder layout={layout} onChange={setLayout} onRender={doRender} rendering={busy === "scene"} />
        </div>
      )}
      {tab === "webcam" && <Webcam onDone={() => setTab("scene")} />}
    </Card>
  );
}

function Webcam({ onDone }: { onDone: () => void }) {
  const { capturePhoto, busy } = useRun();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "live" | "error">("idle");
  const [err, setErr] = useState("");

  const start = async () => {
    setState("starting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera API unavailable (needs HTTPS or localhost)");
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      streamRef.current = s;
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play().catch(() => undefined);
      }
      setState("live");
    } catch (e) {
      setErr((e as Error).message || "Permission denied");
      setState("error");
    }
  };
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  const capture = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.92));
    if (!blob) return;
    const s = await capturePhoto(blob);
    if (s) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      onDone();
    }
  };

  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className="relative aspect-video overflow-hidden rounded-xl border border-white/8 bg-black">
        <video ref={videoRef} muted playsInline className={cx("h-full w-full object-cover", state !== "live" && "hidden")} />
        {state !== "live" && (
          <div className="absolute inset-0 grid place-items-center">
            {state === "error" ? (
              <div className="px-6 text-center text-[12px] text-[#fca5a5]">{err}</div>
            ) : (
              <div className="text-center text-[12px] text-dim">
                <Camera className="mx-auto mb-2 size-5" />
                Photo mode: the real table becomes the scene.
                <br />A human performs the plan; you label what happened.
              </div>
            )}
          </div>
        )}
        {state === "live" && (
          <span className="absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-[#fca5a5]">
            <span className="size-1.5 animate-pulse rounded-full bg-block" /> LIVE
          </span>
        )}
        {busy === "photo" && <div className="shimmer-sweep" />}
      </div>
      {state === "live" ? (
        <Button variant="primary" onClick={capture} loading={busy === "photo"} icon={<Aperture className="size-4" />}>
          Capture
        </Button>
      ) : (
        <Button onClick={start} loading={state === "starting"} icon={<Camera className="size-4" />}>
          {state === "error" ? "Retry camera" : "Start camera"}
        </Button>
      )}
    </div>
  );
}

export function ObjectivePanel() {
  const { objective, setObjective, preflight, setPreflight, rehearse, busy, run, scene } = useRun();
  const inFlight = !!run && !["gated", "locked", "scored", "error"].includes(run.status) && !run.lock;
  return (
    <Card className="shrink-0 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="label-xs">{preflight ? "Preflight command" : "Objective"}</div>
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-dim" title="Preflight: rehearse a single typed command (1 plan × 2 seeds)">
          Preflight
          <button
            role="switch"
            aria-checked={preflight}
            onClick={() => setPreflight(!preflight)}
            className={cx("relative h-4 w-7 rounded-full transition", preflight ? "bg-accent" : "bg-white/15")}
          >
            <motion.span layout className={cx("absolute top-0.5 size-3 rounded-full bg-white", preflight ? "right-0.5" : "left-0.5")} />
          </button>
        </label>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {preflight ? (
          <motion.div key="pf" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
            <input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && rehearse()}
              placeholder="e.g. push the red cup from the left, short, gentle"
              className="h-10 w-full rounded-lg border border-white/10 bg-black/40 px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-faint focus:border-accent/60"
            />
            <p className="mt-1.5 text-[11px] text-faint">One command · one plan · two seeds. GO or BLOCK before anything moves.</p>
          </motion.div>
        ) : (
          <motion.div key="obj" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
            <textarea
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
                  e.preventDefault();
                  rehearse();
                }
              }}
              rows={2}
              placeholder="Describe the goal and the rule, in plain English"
              className="w-full resize-none rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-[13px] leading-snug text-fg outline-none placeholder:text-faint focus:border-accent/60"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {SUGGESTIONS.slice(0, 3).map((s) => (
                <button
                  key={s}
                  onClick={() => setObjective(s)}
                  className={cx(
                    "max-w-full truncate rounded-full border px-2 py-[3px] text-[10.5px] transition",
                    objective === s ? "border-accent/50 bg-accent/10 text-accent-soft" : "border-white/8 text-dim hover:border-white/20 hover:text-fg",
                  )}
                  title={s}
                >
                  {s.length > 44 ? s.slice(0, 42) + "…" : s}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Button
        variant="primary"
        size="lg"
        className="mt-2.5 w-full"
        onClick={() => rehearse()}
        loading={busy === "rehearse"}
        disabled={!scene || inFlight}
        icon={<Sparkles className="size-4" />}
        kbd="R"
      >
        {inFlight ? "Rehearsing…" : preflight ? "Preflight" : "Rehearse"}
      </Button>
    </Card>
  );
}

function RecentRuns() {
  const { api } = useApp();
  const { attach, run } = useRun();
  const [items, setItems] = useState<{ id: string; objective: string; status: string }[] | null>(null);
  const load = () =>
    api
      .listRuns()
      .then((r) => setItems(r.slice(0, 15)))
      .catch(() => setItems([]));
  return (
    <select
      value=""
      onFocus={load}
      onMouseDown={() => !items && load()}
      onChange={(e) => e.target.value && attach(e.target.value)}
      className="h-6 max-w-[150px] rounded-md border border-white/8 bg-black/40 px-1.5 font-mono text-[10px] text-dim outline-none hover:text-fg"
      aria-label="Open a recent run"
      title="Open a recent run (e.g. from the batch evaluation)"
    >
      <option value="">recent runs…</option>
      {items === null && <option disabled>loading…</option>}
      {items?.length === 0 && <option disabled>none</option>}
      {items?.map((r) => (
        <option key={r.id} value={r.id} disabled={r.id === run?.id}>
          [{r.status}] {r.objective.slice(0, 48)}
        </option>
      ))}
    </select>
  );
}

export function LiveConsole() {
  const { logs, run, startedAt, stream } = useRun();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
  }, [logs.length]);
  return (
    <Card className="flex min-h-[120px] flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
        <div className="label-xs flex items-center gap-1.5">
          <Terminal className="size-3" /> Console
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-faint">{run ? (stream === "open" ? "● live" : stream) : "idle"}</span>
          <RecentRuns />
        </div>
      </div>
      <div ref={ref} className="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[11px] leading-[1.65]">
        {!logs.length ? (
          <div className="text-faint">
            {run ? "waiting for the planner…" : "Logs from the reasoner, Reactor, judge and referee stream here."}
            <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 animate-pulse bg-faint" />
          </div>
        ) : (
          logs.map((l, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              className={cx("flex gap-2", i === logs.length - 1 ? "text-fg" : "text-dim")}
            >
              <span className="num shrink-0 text-faint">{startedAt ? `+${Math.max(0, (l.at - startedAt) / 1000).toFixed(1).padStart(5, " ")}` : ""}</span>
              <span className="min-w-0 break-words">{l.message}</span>
            </motion.div>
          ))
        )}
      </div>
    </Card>
  );
}
