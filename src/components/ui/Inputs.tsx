import { forwardRef, useEffect, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { clamp, cx } from "../../lib/format";

const base =
  "h-8.5 rounded-lg border border-line bg-panel-2 px-3 text-[13px] text-fg placeholder:text-fg-3 outline-none transition-colors duration-150 hover:border-line-2 focus:border-accent/70 focus:bg-panel disabled:opacity-50";

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} spellCheck={false} className={cx(base, className)} {...rest} />;
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea(
  { className, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      spellCheck={false}
      className={cx(base, "h-auto resize-none py-2.5 leading-relaxed", className)}
      {...rest}
    />
  );
});

interface NumberProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  decimals?: number;
  className?: string;
  disabled?: boolean;
  /** Fixed width in px; null = fill the parent. */
  width?: number | null;
}

/** Numeric input that keeps typing free and validates on blur / Enter. */
export function NumberInput({ value, onChange, min = 0, max = 1e9, step = 1, suffix, decimals = 0, className, disabled, width = 112 }: NumberProps) {
  const fmt = (v: number) => (decimals > 0 ? String(Number(v.toFixed(decimals))) : String(Math.round(v)));
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focused]);

  const commit = (raw: string) => {
    const n = parseFloat(raw.replace(",", "."));
    if (Number.isFinite(n)) {
      const v = clamp(decimals > 0 ? Number(n.toFixed(decimals)) : Math.round(n), min, max);
      onChange(v);
      setText(fmt(v));
    } else {
      setText(fmt(value));
    }
  };

  return (
    <div className={cx("relative inline-flex items-center", width === null && "w-full", className)} style={width === null ? undefined : { width }}>
      <input
        inputMode="decimal"
        disabled={disabled}
        value={text}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={(e) => {
          setFocused(false);
          commit(e.currentTarget.value);
        }}
        onChange={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const dir = e.key === "ArrowUp" ? 1 : -1;
            const v = clamp(value + dir * step * (e.shiftKey ? 10 : 1), min, max);
            onChange(v);
            setText(fmt(v));
          }
        }}
        className={cx(base, "w-full tabular", suffix ? "pr-10" : "")}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-3 text-[12px] text-fg-3">{suffix}</span>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150",
        checked ? "border-accent bg-accent text-accent-fg" : "border-line-2 bg-panel-2 hover:border-fg-3",
      )}
    >
      {checked && (
        <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth={2.2}>
          <path d="M2.5 6.2 5 8.6l4.5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}
