import { AnimatePresence, motion } from "framer-motion";
import { Plus, Trash, Wand } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { Kind, Layout, Preset, SceneObject } from "../api/types";
import { useApp } from "../state/app";
import { OBJ_COLORS, cx } from "../lib/format";
import { Button } from "./ui";

// table: x -0.6..0.6, y -0.4..0.4 (meters). +y = far side = top of editor.
const S = 400; // px per meter
const PAD = 22;
const W = 1.2 * S + PAD * 2;
const H = 0.8 * S + PAD * 2 + 34; // room for camera at the bottom
const toX = (x: number) => PAD + (x + 0.6) * S;
const toY = (y: number) => PAD + (0.4 - y) * S;

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "cup", label: "Cup" },
  { kind: "glass", label: "Glass" },
  { kind: "bottle", label: "Bottle" },
  { kind: "ball", label: "Ball" },
  { kind: "box", label: "Box" },
  { kind: "tower", label: "Tower" },
];
const RADIUS: Record<Kind, number> = { cup: 0.042, glass: 0.042, bottle: 0.032, ball: 0.035, box: 0.045, tower: 0.0225 };
const COLORS = Object.keys(OBJ_COLORS);

export const DEFAULT_LAYOUT: Layout = {
  objects: [
    { id: "cup", kind: "cup", x: 0.12, y: 0.0, color: "red" },
    { id: "bottle", kind: "bottle", x: 0.4, y: 0.05, color: "green" },
    { id: "tower", kind: "tower", x: -0.12, y: 0.2, color: "purple", levels: 5 },
    { id: "ball", kind: "ball", x: 0.05, y: -0.22, color: "blue" },
  ],
};

function ObjGlyph({ o, selected }: { o: SceneObject; selected: boolean }) {
  const cx_ = toX(o.x);
  const cy = toY(o.y);
  const r = RADIUS[o.kind] * S;
  const fill = OBJ_COLORS[o.color] ?? "#888";
  const ring = selected ? (
    <g>
      <circle cx={cx_} cy={cy} r={r + 7} fill="none" stroke="#5CE1FF" strokeWidth={1.5} strokeDasharray="3 3" />
      <path d={`M${cx_ - r - 14} ${cy}h8M${cx_ + r + 6} ${cy}h8M${cx_} ${cy - r - 14}v8M${cx_} ${cy + r + 6}v8`} stroke="#5CE1FF" strokeWidth={1.2} />
      <text x={cx_ + r + 10} y={cy - r - 6} className="fill-real font-mono" fontSize={8}>
        {o.x.toFixed(2)}, {o.y.toFixed(2)} m
      </text>
    </g>
  ) : null;
  const shadow = <ellipse cx={cx_ + 3} cy={cy + 4} rx={r * 1.05} ry={r * 0.95} fill="black" opacity={0.35} />;
  let body;
  switch (o.kind) {
    case "box":
      body = <rect x={cx_ - r} y={cy - r} width={r * 2} height={r * 2} rx={2.5} fill={fill} stroke="rgba(0,0,0,0.35)" />;
      break;
    case "tower": {
      const s = r * 2;
      body = (
        <g>
          <rect x={cx_ - s / 2} y={cy - s / 2} width={s} height={s} rx={1.5} fill={fill} stroke="rgba(0,0,0,0.4)" />
          <rect x={cx_ - s / 2 + 3} y={cy - s / 2 + 3} width={s - 6} height={s - 6} rx={1} fill="none" stroke="rgba(255,255,255,0.45)" />
          <text x={cx_} y={cy - s / 2 - 5} textAnchor="middle" className="fill-white/70 font-mono" fontSize={9}>
            ×{o.levels ?? 5}
          </text>
        </g>
      );
      break;
    }
    case "glass":
      body = (
        <g>
          <circle cx={cx_} cy={cy} r={r} fill={fill} fillOpacity={0.28} stroke={fill} strokeWidth={2} />
          <circle cx={cx_} cy={cy} r={r * 0.62} fill="none" stroke="rgba(255,255,255,0.35)" />
        </g>
      );
      break;
    case "cup":
      body = (
        <g>
          <circle cx={cx_} cy={cy} r={r} fill={fill} stroke="rgba(0,0,0,0.35)" />
          <circle cx={cx_} cy={cy} r={r * 0.7} fill="rgba(0,0,0,0.28)" />
        </g>
      );
      break;
    case "bottle":
      body = (
        <g>
          <circle cx={cx_} cy={cy} r={r} fill={fill} stroke="rgba(0,0,0,0.35)" />
          <circle cx={cx_} cy={cy} r={r * 0.38} fill="rgba(255,255,255,0.35)" />
        </g>
      );
      break;
    case "ball":
      body = (
        <g>
          <circle cx={cx_} cy={cy} r={r} fill={fill} />
          <circle cx={cx_ - r * 0.35} cy={cy - r * 0.35} r={r * 0.3} fill="rgba(255,255,255,0.55)" />
        </g>
      );
      break;
  }
  return (
    <g>
      {shadow}
      {ring}
      {body}
      {o.fragile && (
        <text x={cx_} y={cy + r + 12} textAnchor="middle" fontSize={8} className="fill-ask font-mono">
          FRAGILE
        </text>
      )}
    </g>
  );
}

function nextId(objs: SceneObject[], kind: Kind, color: string) {
  const base = kind === "tower" ? "tower" : `${kind}_${color}`;
  if (!objs.some((o) => o.id === base)) return base;
  let i = 2;
  while (objs.some((o) => o.id === `${base}_${i}`)) i++;
  return `${base}_${i}`;
}

export function SceneBuilder({
  layout,
  onChange,
  onRender,
  rendering,
}: {
  layout: Layout;
  onChange: (l: Layout) => void;
  onRender: () => void;
  rendering: boolean;
}) {
  const { api, toast } = useApp();
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  useEffect(() => {
    api
      .presets()
      .then(setPresets)
      .catch(() => {
        setPresets([]);
        toast({ kind: "error", title: "Could not load presets" });
      });
  }, [api, toast]);

  const selected = layout.objects.find((o) => o.id === sel) ?? null;
  const update = (id: string, patch: Partial<SceneObject>) =>
    onChange({ ...layout, objects: layout.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

  const toMeters = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: (p.x - PAD) / S - 0.6, y: 0.4 - (p.y - PAD) / S };
  };

  const onDown = (e: RPointerEvent, o: SceneObject) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const m = toMeters(e);
    drag.current = { id: o.id, dx: o.x - m.x, dy: o.y - m.y };
    setSel(o.id);
  };
  const onMove = (e: RPointerEvent) => {
    if (!drag.current) return;
    const m = toMeters(e);
    const o = layout.objects.find((x) => x.id === drag.current!.id);
    if (!o) return;
    const r = RADIUS[o.kind];
    const x = Math.max(-0.6 + r, Math.min(0.6 - r, m.x + drag.current.dx));
    const y = Math.max(-0.4 + r, Math.min(0.4 - r, m.y + drag.current.dy));
    update(o.id, { x: +x.toFixed(3), y: +y.toFixed(3) });
  };
  const onUp = () => (drag.current = null);

  const add = (kind: Kind) => {
    if (layout.objects.length >= 8) {
      toast({ kind: "error", title: "Max 8 objects", body: "PAN 2 captions stay legible with a handful of subjects." });
      return;
    }
    const color = kind === "tower" ? "purple" : COLORS[(layout.objects.length * 3) % COLORS.length];
    const id = nextId(layout.objects, kind, color);
    // find a free spot on a coarse grid near the center
    const spots: [number, number][] = [];
    for (let gy = 0; gy <= 0.3; gy += 0.1) for (let gx = 0; gx <= 0.5; gx += 0.1) spots.push([gx, gy], [-gx, gy], [gx, -gy], [-gx, -gy]);
    const free = spots.find(([x, y]) => layout.objects.every((o) => Math.hypot(o.x - x, o.y - y) > 0.1)) ?? [0, 0];
    const o: SceneObject = { id, kind, x: free[0], y: free[1], color, ...(kind === "tower" ? { levels: 5 } : {}) };
    onChange({ ...layout, objects: [...layout.objects, o] });
    setSel(id);
  };
  const remove = (id: string) => {
    onChange({ ...layout, objects: layout.objects.filter((o) => o.id !== id) });
    setSel(null);
  };

  const pusher = layout.pusher_home ?? [-0.5, -0.31];
  const ticks = useMemo(() => {
    const t: number[] = [];
    for (let x = -0.6; x <= 0.6001; x += 0.1) t.push(+x.toFixed(1));
    return t;
  }, []);

  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className="flex items-center gap-2">
        <select
          className="h-8 min-w-0 flex-1 rounded-[2px] border border-[rgba(150,200,255,0.16)] bg-black/50 px-2 font-mono text-[11px] uppercase tracking-[0.08em] text-fg outline-none focus:border-real/60"
          value=""
          onChange={(e) => {
            const p = presets?.find((x) => x.id === e.target.value);
            if (p) {
              onChange(structuredClone(p.layout));
              setSel(null);
              toast({ kind: "info", title: `Preset: ${p.name}`, body: p.description });
            }
          }}
          aria-label="Load preset"
        >
          <option value="" disabled>
            {presets === null ? "Loading presets…" : presets.length ? "Presets…" : "No presets"}
          </option>
          {presets?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button size="sm" variant="ghost" onClick={() => onChange({ ...layout, objects: [] })} disabled={!layout.objects.length}>
          Clear
        </Button>
      </div>

      <div className="relative overflow-hidden rounded-[2px] border border-[rgba(150,200,255,0.14)] bg-[#040810]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full touch-none select-none"
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
          onPointerDown={() => setSel(null)}
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Delete" || e.key === "Backspace") && sel) {
              e.preventDefault();
              e.stopPropagation();
              remove(sel);
            }
          }}
          role="application"
          aria-label="Top-down table editor"
        >
          <defs>
            <pattern id="wood" width="60" height="8" patternUnits="userSpaceOnUse">
              <rect width="60" height="8" fill="#3b2a1a" />
              <path d="M0 4 Q15 2 30 4 T60 4" stroke="#47321f" strokeWidth="1.2" fill="none" />
            </pattern>
            <pattern id="bp-minor" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M10 0H0V10" fill="none" stroke="rgba(92,225,255,0.07)" strokeWidth="0.6" />
            </pattern>
            <linearGradient id="tableShade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#000" stopOpacity="0.25" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* table */}
          <rect x={PAD} y={PAD} width={1.2 * S} height={0.8 * S} rx={3} fill="url(#wood)" opacity={0.55} />
          <rect x={PAD} y={PAD} width={1.2 * S} height={0.8 * S} rx={3} fill="url(#tableShade)" />
          <rect x={PAD} y={PAD} width={1.2 * S} height={0.8 * S} rx={3} fill="url(#bp-minor)" />
          <rect x={PAD} y={PAD} width={1.2 * S} height={0.8 * S} rx={3} fill="none" stroke="rgba(92,225,255,0.55)" style={{ filter: "drop-shadow(0 0 4px rgba(92,225,255,0.6))" }} />
          {ticks.map((x) => (
            <line key={x} x1={toX(x)} x2={toX(x)} y1={PAD} y2={PAD + 0.8 * S} stroke="rgba(92,225,255,0.10)" />
          ))}
          {[-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((y) => (
            <line key={y} y1={toY(y)} y2={toY(y)} x1={PAD} x2={PAD + 1.2 * S} stroke="rgba(92,225,255,0.10)" />
          ))}
          {/* caliper rulers along the near and left edges (1 cm minor, 10 cm major) */}
          {Array.from({ length: 121 }).map((_, i) => (
            <line key={`rx${i}`} x1={PAD + i * S * 0.01} x2={PAD + i * S * 0.01} y1={PAD + 0.8 * S} y2={PAD + 0.8 * S + (i % 10 ? 3 : 7)} stroke="rgba(92,225,255,0.55)" strokeWidth={i % 10 ? 0.5 : 1} />
          ))}
          {Array.from({ length: 81 }).map((_, i) => (
            <line key={`ry${i}`} y1={PAD + i * S * 0.01} y2={PAD + i * S * 0.01} x1={PAD} x2={PAD - (i % 10 ? 3 : 7)} stroke="rgba(92,225,255,0.55)" strokeWidth={i % 10 ? 0.5 : 1} />
          ))}
          <text x={PAD + 6} y={PAD - 7} className="fill-real/70 font-mono" fontSize={9}>
            FAR SIDE · +y
          </text>
          <text x={PAD + 1.2 * S - 6} y={PAD - 7} textAnchor="end" className="fill-real/70 font-mono" fontSize={9}>
            1.2 m × 0.8 m
          </text>
          {/* pusher home */}
          <g opacity={0.9}>
            <rect x={toX(pusher[0]) - 4} y={toY(pusher[1]) - 12} width={8} height={24} rx={2} fill="#FF5A1F" style={{ filter: "drop-shadow(0 0 5px rgba(255,90,31,0.9))" }} />
            <text x={toX(pusher[0]) + 9} y={toY(pusher[1]) + 3} className="fill-accent font-mono" fontSize={8}>
              paddle
            </text>
          </g>
          {/* objects */}
          {layout.objects.map((o) => (
            <g key={o.id} onPointerDown={(e) => onDown(e, o)} className="cursor-grab active:cursor-grabbing">
              <circle cx={toX(o.x)} cy={toY(o.y)} r={Math.max(16, RADIUS[o.kind] * S + 6)} fill="transparent" />
              <ObjGlyph o={o} selected={o.id === sel} />
            </g>
          ))}
          {/* camera at the near edge */}
          <g transform={`translate(${W / 2}, ${PAD + 0.8 * S + 20})`}>
            <path d="M-26 -6 L-6 -14 L6 -14 L26 -6" fill="rgba(255,90,31,0.08)" stroke="rgba(255,90,31,0.35)" strokeDasharray="2 3" />
            <rect x={-11} y={-6} width={22} height={14} rx={3} fill="#1b1e23" stroke="rgba(255,255,255,0.35)" />
            <circle cx={0} cy={1} r={4} fill="none" stroke="#FF5A1F" strokeWidth={1.5} />
            <rect x={-6} y={-9} width={7} height={3} rx={1} fill="rgba(255,255,255,0.35)" />
            <text x={18} y={5} className="fill-real/60 font-mono" fontSize={9}>
              CAMERA
            </text>
          </g>
        </svg>
        {!layout.objects.length && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center font-mono text-[11px] uppercase tracking-[0.14em] text-real/70">Add objects from the palette below</div>
        )}
        <AnimatePresence>{rendering && <RenderingOverlay />}</AnimatePresence>
      </div>

      {/* palette */}
      <div className="grid grid-cols-3 gap-1">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            onClick={() => add(k.kind)}
            className="flex h-7 items-center justify-center gap-1 rounded-[2px] border border-[rgba(150,200,255,0.12)] bg-[rgba(150,200,255,0.03)] font-mono text-[10px] uppercase tracking-[0.12em] text-dim transition hover:border-real/50 hover:text-real hover:shadow-[0_0_12px_-4px_rgba(92,225,255,0.6)]"
            title={`Add ${k.label.toLowerCase()}`}
          >
            <Plus className="size-3" />
            {k.label}
          </button>
        ))}
      </div>

      {/* inspector */}
      <div className="min-h-[34px]">
        {selected ? (
          <div className="flex flex-wrap items-center gap-2 rounded-[2px] border border-real/25 bg-real/[0.04] px-2 py-1.5">
            <span className="font-mono text-[11px] text-real">{selected.id}</span>
            <div className="flex gap-1">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => update(selected.id, { color: c })}
                  className={cx("size-4 rounded-full border transition", selected.color === c ? "scale-110 border-white" : "border-white/15 hover:scale-110")}
                  style={{ background: OBJ_COLORS[c] }}
                  title={c}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
            {selected.kind === "tower" && (
              <label className="flex items-center gap-1 text-[11px] text-dim">
                levels
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={selected.levels ?? 5}
                  onChange={(e) => update(selected.id, { levels: Math.max(2, Math.min(8, Number(e.target.value) || 5)) })}
                  className="w-10 rounded-[2px] border border-white/10 bg-black/40 px-1 text-fg"
                />
              </label>
            )}
            <label className="flex items-center gap-1 text-[11px] text-dim">
              <input type="checkbox" checked={!!selected.fragile} onChange={(e) => update(selected.id, { fragile: e.target.checked })} className="accent-[#FF5A1F]" />
              fragile
            </label>
            <button onClick={() => remove(selected.id)} className="ml-auto rounded p-1 text-faint hover:bg-block/10 hover:text-block" title="Delete (Del)" aria-label="Delete object">
              <Trash className="size-3.5" />
            </button>
          </div>
        ) : (
          <div className="px-1 pt-1.5 font-mono text-[10.5px] text-faint">Drag to position · click to recolor or delete · camera at the near edge</div>
        )}
      </div>

      <Button variant="primary" onClick={onRender} loading={rendering} disabled={!layout.objects.length} icon={<Wand className="size-4" />}>
        {rendering ? "Rendering in Blender…" : "Render scene"}
      </Button>
    </div>
  );
}

const STAGES = ["Building rigid bodies", "Placing camera · 35 mm", "Lighting the studio", "Path tracing 1248 × 704", "Denoising"];

function RenderingOverlay() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setT((Date.now() - start) / 1000), 80);
    return () => clearInterval(id);
  }, []);
  const progress = 1 - Math.exp(-t / 2.6);
  const stage = STAGES[Math.min(STAGES.length - 1, Math.floor(progress * STAGES.length))];
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 overflow-hidden bg-[#03050a]/60 backdrop-blur-[1px]">
      <div className="absolute inset-0 overflow-hidden">
        <div className="animate-scan h-24 w-full bg-gradient-to-b from-transparent via-real/25 to-transparent" />
      </div>
      <div
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage: "linear-gradient(rgba(92,225,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(92,225,255,0.12) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
          clipPath: `inset(0 ${100 - progress * 100}% 0 0)`,
        }}
      />
      <div className="absolute inset-x-4 bottom-4">
        <div className="mb-1.5 flex items-center justify-between font-mono text-[10.5px]">
          <motion.span key={stage} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="text-fg">
            {stage}…
          </motion.span>
          <span className="num text-dim">{t.toFixed(1)} s</span>
        </div>
        <div className="h-1 overflow-hidden bg-white/10">
          <div className="h-full bg-real transition-[width] duration-200" style={{ width: `${progress * 100}%`, boxShadow: "0 0 12px #5CE1FF" }} />
        </div>
      </div>
    </motion.div>
  );
}
