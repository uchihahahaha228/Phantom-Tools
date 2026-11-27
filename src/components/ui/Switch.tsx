import { motion } from "motion/react";
import { cx } from "../../lib/format";

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
  size?: "sm" | "md";
}

export function Switch({ checked, onChange, disabled, label, size = "md" }: Props) {
  const w = size === "sm" ? 28 : 34;
  const h = size === "sm" ? 16 : 20;
  const k = h - 6;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{ width: w, height: h }}
      className={cx(
        "relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-200",
        "disabled:opacity-40 disabled:pointer-events-none",
        checked ? "border-transparent bg-accent" : "border-line-2 bg-panel-2 hover:bg-hover",
      )}
    >
      <motion.span
        initial={false}
        animate={{ x: checked ? w - k - 4 : 2 }}
        transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: 0.2 }}
        style={{ width: k, height: k }}
        className={cx("block rounded-full shadow-sm", checked ? "bg-accent-fg" : "bg-fg-3")}
      />
    </button>
  );
}
