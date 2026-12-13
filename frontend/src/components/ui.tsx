import { AnimatePresence, motion } from "framer-motion";
import { LoaderCircle, X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "../lib/format";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "go";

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
    "group relative inline-flex items-center justify-center gap-2 rounded-lg font-medium tracking-tight transition-all duration-150 select-none disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]";
  const sizes = {
    sm: "h-7 px-2.5 text-[12px]",
    md: "h-9 px-3.5 text-[13px]",
    lg: "h-11 px-5 text-[14px]",
  };
  const variants: Record<Variant, string> = {
    primary:
      "bg-accent text-black shadow-[0_0_0_1px_rgba(255,90,31,0.5),0_8px_24px_-8px_rgba(255,90,31,0.6),inset_0_1px_0_rgba(255,255,255,0.35)] hover:bg-[#ff6a33] disabled:shadow-none",
    secondary: "bg-white/[0.05] text-fg border border-white/10 hover:bg-white/[0.08] hover:border-white/20",
    ghost: "text-dim hover:text-fg hover:bg-white/[0.05]",
    danger: "bg-block/10 text-[#ff8a8a] border border-block/30 hover:bg-block/20 hover:border-block/50",
    go: "bg-go/10 text-[#7ee2a1] border border-go/30 hover:bg-go/20",
  };
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} disabled={disabled || loading} {...rest}>
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : icon}
      {children}
      {kbd && (
        <span
          className={cx(
            "kbd ml-0.5",
            variant === "primary" && "border-black/20 bg-black/10 text-black/70",
          )}
        >
          {kbd}
        </span>
      )}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("glass rounded-2xl", className)}>{children}</div>;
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
    <div className={cx("relative inline-flex rounded-lg border border-white/8 bg-black/30 p-0.5", className)}>
      {items.map((it) => (
        <button
          key={it.value}
          onClick={() => onChange(it.value)}
          className={cx(
            "relative z-10 inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors",
            value === it.value ? "text-fg" : "text-faint hover:text-dim",
          )}
        >
          {value === it.value && (
            <motion.span
              layoutId={`tab-${items.map((i) => i.value).join("-")}`}
              className="absolute inset-0 -z-10 rounded-md border border-white/10 bg-white/[0.07]"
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
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cx(
              "glass relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-panel/95",
              wide ? "max-w-6xl" : "max-w-lg",
            )}
            initial={{ y: 16, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 8, scale: 0.99, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
          >
            {(title || subtitle) && (
              <div className="flex items-start justify-between gap-4 border-b border-white/8 px-5 py-4">
                <div className="min-w-0">
                  {title && <div className="text-[15px] font-semibold tracking-tight">{title}</div>}
                  {subtitle && <div className="mt-0.5 text-[12px] text-dim">{subtitle}</div>}
                </div>
                <button onClick={onClose} className="rounded-md p-1 text-faint hover:bg-white/5 hover:text-fg" aria-label="Close">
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
      {icon && <div className="mb-1 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-dim">{icon}</div>}
      <div className="text-[14px] font-medium">{title}</div>
      {body && <div className="max-w-sm text-[12.5px] leading-relaxed text-dim">{body}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cx("relative overflow-hidden rounded-md bg-white/[0.04]", className)}>
      <div className="shimmer-sweep" />
    </div>
  );
}
