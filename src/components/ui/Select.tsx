import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LuCheck, LuChevronDown } from "react-icons/lu";
import { cx } from "../../lib/format";

export interface Option<T extends string> {
  value: T;
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
}

interface Props<T extends string> {
  value: T | null;
  options: Option<T>[];
  onChange: (v: T) => void;
  placeholder?: string;
  className?: string;
  width?: number | string;
  disabled?: boolean;
}

/** Custom dropdown with keyboard navigation, rendered in a portal. */
export function Select<T extends string>({ value, options, onChange, placeholder, className, width = 200, disabled }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; up: boolean }>({ left: 0, top: 0, width: 0, up: false });

  const selected = options.find((o) => o.value === value);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const estimated = Math.min(options.length * 34 + 10, 300);
    const up = r.bottom + estimated > window.innerHeight - 8 && r.top > estimated;
    setRect({ left: r.left, top: up ? r.top - 6 : r.bottom + 6, width: r.width, up });
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
  }, [open, options, value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", () => setOpen(false), { once: true });
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const choose = (v: T) => {
    onChange(v);
    setOpen(false);
    btn.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
      setOpen(true);
      e.preventDefault();
      return;
    }
    if (!open) return;
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") setActive((a) => Math.min(options.length - 1, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Enter" && options[active]) choose(options[active].value);
    else return;
    e.preventDefault();
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKey}
        style={{ width }}
        className={cx(
          "inline-flex h-8.5 items-center justify-between gap-2 rounded-lg border border-line bg-panel-2 pr-2.5 pl-3 text-left text-[13px] transition-colors duration-150",
          "hover:border-line-2 disabled:opacity-45",
          open && "border-accent/70",
          className,
        )}
      >
        <span className={cx("flex min-w-0 items-center gap-2 truncate", !selected && "text-fg-3")}>
          {selected?.icon}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <LuChevronDown className={cx("size-3.5 shrink-0 text-fg-3 transition-transform duration-200", open && "rotate-180")} />
      </button>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={list}
              role="listbox"
              initial={{ opacity: 0, y: rect.up ? 4 : -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: rect.up ? 4 : -4, scale: 0.98 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              style={{
                left: rect.left,
                top: rect.up ? undefined : rect.top,
                bottom: rect.up ? window.innerHeight - rect.top : undefined,
                minWidth: rect.width,
              }}
              className="fixed z-[90] max-h-[300px] overflow-y-auto rounded-lg border border-line-2 bg-panel p-1 shadow-xl shadow-black/35"
            >
              {options.map((o, i) => (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o.value)}
                  className={cx(
                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px]",
                    i === active ? "bg-hover text-fg" : "text-fg-2",
                  )}
                >
                  {o.icon}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.hint && <span className="block truncate text-[11.5px] text-fg-3">{o.hint}</span>}
                  </span>
                  {o.value === value && <LuCheck className="size-3.5 shrink-0 text-accent" />}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
