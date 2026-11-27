import { motion } from "motion/react";
import { useId, type ReactNode } from "react";
import { cx } from "../../lib/format";

interface Props<T extends string> {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
  full?: boolean;
}

/** Segmented control with a sliding selection indicator. */
export function Segmented<T extends string>({ value, options, onChange, size = "md", className, full }: Props<T>) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      className={cx(
        "inline-flex rounded-lg border border-line bg-panel-2 p-0.5",
        full && "flex w-full",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              "relative inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors duration-150",
              size === "sm" ? "h-6 px-2.5 text-[12px]" : "h-7 px-3 text-[12.5px]",
              full && "flex-1",
              active ? "text-fg" : "text-fg-3 hover:text-fg-2",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: 0.2 }}
                className="absolute inset-0 rounded-md border border-line-2 bg-hover shadow-sm"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
