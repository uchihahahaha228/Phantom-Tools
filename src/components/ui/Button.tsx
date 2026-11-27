import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { IconType } from "react-icons";
import { cx } from "../../lib/format";
import { Tooltip } from "./Tooltip";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type Size = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: IconType;
  iconRight?: IconType;
  loading?: boolean;
  children?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-fg hover:brightness-110 active:brightness-95 shadow-[inset_0_1px_0_rgb(255_255_255/0.18)]",
  secondary: "bg-panel-2 text-fg border border-line hover:bg-hover hover:border-line-2",
  ghost: "text-fg-2 hover:text-fg hover:bg-hover",
  subtle: "bg-hover/60 text-fg-2 hover:text-fg hover:bg-hover",
  danger: "bg-danger/12 text-danger border border-danger/25 hover:bg-danger/20",
};

const sizes: Record<Size, string> = {
  sm: "h-7 px-2.5 text-[12.5px] gap-1.5 rounded-md",
  md: "h-8.5 px-3.5 text-[13px] gap-2 rounded-lg",
  lg: "h-10 px-4.5 text-[13.5px] gap-2 rounded-lg",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon: Icon, iconRight: IconRight, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      className={cx(
        "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap select-none",
        "transition-[background-color,border-color,color,filter,opacity] duration-150 ease-out",
        "disabled:opacity-45 disabled:pointer-events-none",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="size-3.5 rounded-full border-2 border-current border-r-transparent animate-spin" />
      ) : (
        Icon && <Icon className={size === "sm" ? "size-3.5" : "size-4"} />
      )}
      {children}
      {IconRight && <IconRight className="size-3.5 opacity-70" />}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconType;
  label: string;
  size?: "sm" | "md";
  tone?: "default" | "danger" | "accent";
  active?: boolean;
}

export function IconButton({ icon: Icon, label, size = "md", tone = "default", active, className, ...rest }: IconButtonProps) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        className={cx(
          "inline-flex items-center justify-center rounded-md transition-colors duration-150",
          "disabled:opacity-40 disabled:pointer-events-none",
          size === "sm" ? "size-7" : "size-8",
          tone === "danger" && "text-fg-3 hover:text-danger hover:bg-danger/10",
          tone === "accent" && "text-accent hover:bg-accent/12",
          tone === "default" && (active ? "text-fg bg-hover" : "text-fg-3 hover:text-fg hover:bg-hover"),
          className,
        )}
        {...rest}
      >
        <Icon className={size === "sm" ? "size-3.5" : "size-4"} />
      </button>
    </Tooltip>
  );
}
