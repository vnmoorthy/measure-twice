import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Cinematic backdrop (Blender render, docs/brand → public/brand). If bg.mp4 is missing or
 * fails to decode we fall back to bg.jpg; if that is missing too, nothing is shown.
 */
export const BRAND_BG = `${import.meta.env.BASE_URL}brand/bg.jpg`;
export const BRAND_VIDEO = `${import.meta.env.BASE_URL}brand/bg.mp4`;

/** Loop video with jpg fallback. Always decorative; callers darken/blur/mask it. */
export function BrandMedia({ className, style, video = true }: { className?: string; style?: CSSProperties; video?: boolean }) {
  const reduced = useReducedMotion();
  const [useVideo, setUseVideo] = useState(video && !reduced);
  const [ok, setOk] = useState(false);
  const common = {
    className: `${className ?? ""} transition-opacity duration-1000`,
    style: { ...style, opacity: ok ? (style?.opacity ?? 1) : 0 },
  };
  if (useVideo)
    return (
      <video
        {...common}
        src={BRAND_VIDEO}
        poster={BRAND_BG}
        muted
        loop
        autoPlay
        playsInline
        preload="auto"
        aria-hidden
        onLoadedData={() => setOk(true)}
        onError={() => setUseVideo(false)}
      />
    );
  return <img {...common} src={BRAND_BG} alt="" aria-hidden onLoad={() => setOk(true)} onError={() => setOk(false)} />;
}

/** Fixed, non-interactive scene behind the whole app: starfield + perspective floor + horizon glow. */
export function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* base atmosphere */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(1200px 520px at 78% -8%, rgba(92,225,255,0.10), transparent 60%), radial-gradient(900px 520px at 6% 108%, rgba(255,90,31,0.10), transparent 60%), radial-gradient(1400px 700px at 50% 120%, rgba(40,90,160,0.18), transparent 70%), #03050a",
        }}
      />
      {/* Blender backdrop: only a faint, blurred band behind the header — never behind dense text */}
      <BrandMedia
        video={false}
        className="absolute inset-x-0 top-0 h-[34vh] w-full object-cover object-[50%_30%]"
        style={{
          opacity: 0.16,
          filter: "blur(10px) saturate(1.1) brightness(0.8)",
          maskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.5) 35%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.5) 35%, transparent 100%)",
        }}
      />
      <Starfield />
      <GridFloor />
      {/* vignette */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 120% 90% at 50% 40%, transparent 55%, rgba(0,0,0,0.75) 100%)" }} />
    </div>
  );
}

function GridFloor() {
  return (
    <div className="absolute inset-x-0 bottom-0 h-[42vh]" style={{ perspective: "520px", perspectiveOrigin: "50% 0%" }}>
      {/* horizon line */}
      <div className="absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(92,225,255,0.35) 30%, rgba(255,90,31,0.35) 70%, transparent)", boxShadow: "0 0 24px 2px rgba(92,225,255,0.18)" }} />
      <div
        className="absolute left-1/2 top-0 h-[220%] w-[280%] -translate-x-1/2 overflow-hidden"
        style={{
          transform: "translateX(-50%) rotateX(74deg)",
          transformOrigin: "50% 0%",
          maskImage: "linear-gradient(to bottom, transparent 0%, black 18%, black 55%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 18%, black 55%, transparent 100%)",
        }}
      >
        <div
          className="mt-grid-scroll absolute inset-x-0 -top-[64px] bottom-0"
          style={{
            backgroundImage: "linear-gradient(rgba(92,225,255,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(92,225,255,0.16) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
      </div>
      <style>{`
        @keyframes mt-grid { from { transform: translateY(0); } to { transform: translateY(64px); } }
        .mt-grid-scroll { animation: mt-grid 5s linear infinite; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .mt-grid-scroll { animation: none; } }
      `}</style>
    </div>
  );
}

function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    type P = { x: number; y: number; z: number; tw: number; hue: number };
    let ps: P[] = [];
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(160, (w * h) / 11000));
      ps = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h * 0.75, z: Math.random(), tw: Math.random() * Math.PI * 2, hue: Math.random() }));
    };
    resize();
    window.addEventListener("resize", resize);
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        const a = 0.25 + 0.55 * p.z * (0.6 + 0.4 * Math.sin(p.tw + t * 0.0012 * (0.5 + p.z)));
        const r = 0.4 + p.z * 1.1;
        ctx.fillStyle = p.hue < 0.12 ? `rgba(255,140,90,${a})` : p.hue < 0.45 ? `rgba(120,225,255,${a})` : `rgba(220,235,255,${a * 0.8})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 33 || document.hidden) return; // ~30 fps is plenty for drifting dust
      const dt = Math.min(100, t - last);
      last = t;
      for (const p of ps) {
        p.x += (0.004 + p.z * 0.012) * dt;
        p.y -= p.z * 0.002 * dt;
        if (p.x > w + 2) p.x = -2;
        if (p.y < -2) p.y = h * 0.75;
      }
      draw(t);
    };
    if (reduced) draw(0);
    else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [reduced]);
  return <canvas ref={ref} className="absolute inset-0" />;
}
