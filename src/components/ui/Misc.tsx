import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { IconType } from "react-icons";
import { cx } from "../../lib/format";

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cx(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-line-2 border-b-2 bg-panel-2 px-1.5 font-sans text-[11px] font-medium text-fg-2",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function KeyCombo({ parts, className }: { parts: string[]; className?: string }) {
  if (!parts.length) return null;
  return (
    <span className={cx("inline-flex items-center gap-1", className)}>
      {parts.map((p, i) => (
        <Kbd key={i}>{p}</Kbd>
      ))}
    </span>
  );
}

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";
const tones: Record<Tone, string> = {
  neutral: "bg-hover text-fg-2 border-line-2",
  accent: "bg-accent/12 text-accent border-accent/25",
  success: "bg-success/12 text-success border-success/25",
  warning: "bg-warning/12 text-warning border-warning/25",
  danger: "bg-danger/12 text-danger border-danger/25",
};

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function LiveDot({ active, className }: { active: boolean; className?: string }) {
  return (
    <span className={cx("relative inline-flex size-2", className)}>
      {active && <span className="nx-pulse absolute inset-0 rounded-full bg-success/50 blur-[2px]" />}
      <span className={cx("relative size-2 rounded-full", active ? "bg-success" : "bg-fg-3/50")} />
    </span>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex items-end justify-between gap-6">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-[-0.01em] text-fg">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: IconType;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3.5 inline-flex size-10 items-center justify-center rounded-xl border border-line bg-panel-2 text-fg-3">
        <Icon className="size-[18px]" />
      </div>
      <div className="text-[13.5px] font-medium text-fg">{title}</div>
      {description && <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-fg-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export interface MenuItem {
  label: ReactNode;
  icon?: IconType;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
}

/** Popover action menu anchored to a trigger element. */
export function Menu({ trigger, items, align = "end" }: { trigger: (open: () => void) => ReactNode; items: MenuItem[]; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0, up: false });

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const h = items.length * 33 + 10;
    const up = r.bottom + h > window.innerHeight - 8;
    setPos({ x: align === "end" ? r.right : r.left, y: up ? r.top - 6 : r.bottom + 6, up });
  }, [open, align, items.length]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", () => setOpen(false), { capture: true, once: true });
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <>
      <span ref={anchor} className="inline-flex">
        {trigger(() => setOpen((o) => !o))}
      </span>
      {createPortal(
        <AnimatePresence>
          {open && (
            <div
              className="fixed z-[90]"
              style={{
                left: pos.x,
                top: pos.up ? undefined : pos.y,
                bottom: pos.up ? window.innerHeight - pos.y : undefined,
                transform: align === "end" ? "translateX(-100%)" : undefined,
              }}
            >
              <motion.div
                ref={panel}
                initial={{ opacity: 0, scale: 0.97, y: pos.up ? 4 : -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                className="min-w-[190px] rounded-lg border border-line-2 bg-panel p-1 shadow-xl shadow-black/35"
              >
                {items.map((it, i) =>
                  it.divider ? (
                    <div key={i} className="my-1 h-px bg-line" />
                  ) : (
                    <button
                      key={i}
                      type="button"
                      disabled={it.disabled}
                      onClick={() => {
                        setOpen(false);
                        it.onSelect();
                      }}
                      className={cx(
                        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors disabled:opacity-40",
                        it.danger ? "text-danger hover:bg-danger/10" : "text-fg-2 hover:bg-hover hover:text-fg",
                      )}
                    >
                      {it.icon && <it.icon className="size-3.5 shrink-0" />}
                      {it.label}
                    </button>
                  ),
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div>
      <div className="text-[12px] text-fg-3">{label}</div>
      <div className="mt-1 text-[17px] font-semibold text-fg tabular">{value}</div>
      {hint && <div className="mt-0.5 text-[11.5px] text-fg-3">{hint}</div>}
    </div>
  );
}
