import { AnimatePresence, motion } from "framer-motion";
import { LoaderCircle, X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "../lib/format";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "go" | "real";

export function Button({
  variant = "secondary",
  size = "md",
  loading,
  icon,
  kbd,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: ReactNode;
  kbd?: string;
}) {
  const base =
    "group relative inline-flex items-center justify-center gap-2 rounded-[3px] font-mono font-semibold uppercase transition-all duration-150 select-none disabled:cursor-not-allowed disabled:opacity-40 active:translate-y-px";
  const sizes = {
    sm: "h-7 px-2.5 text-[10.5px] tracking-[0.14em]",
    md: "h-9 px-3.5 text-[11.5px] tracking-[0.14em]",
    lg: "h-11 px-5 text-[13px] tracking-[0.2em]",
  };
  const variants: Record<Variant, string> = {
    primary:
      "bg-[linear-gradient(180deg,#ff7a3d,#ff5a1f_55%,#e8480f)] text-[#140600] shadow-[0_0_0_1px_rgba(255,120,60,0.8),0_0_28px_-6px_rgba(255,90,31,0.75),inset_0_1px_0_rgba(255,255,255,0.45)] hover:brightness-110 hover:shadow-[0_0_0_1px_rgba(255,150,100,0.9),0_0_36px_-4px_rgba(255,90,31,0.9),inset_0_1px_0_rgba(255,255,255,0.45)] disabled:shadow-none",
    secondary: "bg-[#0b1322]/80 text-fg border border-[rgba(150,200,255,0.18)] hover:border-real/50 hover:text-white hover:shadow-[0_0_18px_-6px_rgba(92,225,255,0.6)]",
    ghost: "text-dim hover:text-fg hover:bg-white/[0.05]",
    danger: "bg-block/10 text-[#ff8a9b] border border-block/40 hover:bg-block/20 hover:border-block/70 hover:shadow-[0_0_20px_-6px_rgba(255,61,90,0.7)]",
    go: "bg-go/10 text-go border border-go/35 hover:bg-go/20",
    real: "bg-real/10 text-real border border-real/40 hover:bg-real/20 hover:shadow-[0_0_20px_-6px_rgba(92,225,255,0.7)]",
  };
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} disabled={disabled || loading} {...rest}>
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : icon}
      {children}
      {kbd && <span className={cx("kbd ml-0.5", variant === "primary" && "border-black/25 bg-black/15 text-black/75")}>{kbd}</span>}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function Card({ className, children, tone, ticks }: { className?: string; children: ReactNode; tone?: "dream" | "real"; ticks?: boolean }) {
  return <div className={cx("hud", tone === "dream" && "hud-dream", tone === "real" && "hud-real", ticks && "ticks-top", className)}>{children}</div>;
}

/** Small uppercase panel header with a leading index glyph, e.g. "01 · SCENE". */
export function PanelHead({ idx, label, right, className }: { idx?: string; label: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex items-center justify-between gap-2 border-b border-[rgba(150,200,255,0.08)] px-3 py-2", className)}>
      <div className="label-xs flex items-center gap-2 text-dim">
        {idx && <span className="text-real/80">{idx}</span>}
        {idx && <span className="h-px w-3 bg-real/40" />}
        {label}
      </div>
      {right}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cx("size-4 animate-spin text-dim", className)} />;
}

export function Dot({ color, pulse, className }: { color: string; pulse?: boolean; className?: string }) {
  return (
    <span className={cx("relative inline-flex size-2", className)}>
      {pulse && <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: color }} />}
      <span className="relative inline-flex size-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
    </span>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode; icon?: ReactNode }[];
  className?: string;
}) {
  return (
    <div role="tablist" className={cx("relative inline-flex rounded-[3px] border border-[rgba(150,200,255,0.12)] bg-black/40 p-0.5", className)}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cx(
            "relative z-10 inline-flex h-6 items-center gap-1.5 rounded-[2px] px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] transition-colors",
            value === it.value ? "text-real" : "text-faint hover:text-dim",
          )}
        >
          {value === it.value && (
            <motion.span
              layoutId={`tab-${items.map((i) => i.value).join("-")}`}
              className="absolute inset-0 -z-10 rounded-[2px] border border-real/40 bg-real/[0.08] shadow-[0_0_14px_-4px_rgba(92,225,255,0.6)]"
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
            />
          )}
          {it.icon}
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-[#01030a]/80 backdrop-blur-md" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cx("hud ticks-top relative flex max-h-[90vh] w-full flex-col overflow-hidden bg-panel/95", wide ? "max-w-6xl" : "max-w-lg")}
            style={{ ["--hl" as string]: "16px" }}
            initial={{ y: 16, scaleY: 0.92, opacity: 0, filter: "blur(4px)" }}
            animate={{ y: 0, scaleY: 1, opacity: 1, filter: "blur(0px)" }}
            exit={{ y: 8, scaleY: 0.96, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
          >
            {(title || subtitle) && (
              <div className="flex items-start justify-between gap-4 border-b border-[rgba(150,200,255,0.1)] px-5 py-4">
                <div className="min-w-0">
                  {title && <div className="text-[15px] font-semibold tracking-tight">{title}</div>}
                  {subtitle && <div className="mt-1 font-mono text-[11px] text-dim">{subtitle}</div>}
                </div>
                <button onClick={onClose} className="rounded-[2px] border border-white/10 p-1 text-faint hover:border-real/50 hover:text-real" aria-label="Close">
                  <X className="size-4" />
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="hud mb-1 p-3 text-real">{icon}</div>}
      <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.18em]">{title}</div>
      {body && <div className="max-w-sm text-[12.5px] leading-relaxed text-dim">{body}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cx("relative overflow-hidden rounded-[2px] bg-[rgba(150,200,255,0.05)]", className)}>
      <div className="shimmer-sweep" />
    </div>
  );
}

/** Label + big tabular value — the basic HUD readout. */
export function Readout({ label, children, className, tone }: { label: ReactNode; children: ReactNode; className?: string; tone?: "dream" | "real" }) {
  return (
    <div className={className}>
      <div className="label-xs mb-1">{label}</div>
      <div className={cx("num text-[16px] leading-none", tone === "dream" && "glow-dream", tone === "real" && "glow-real")}>{children}</div>
    </div>
  );
}
