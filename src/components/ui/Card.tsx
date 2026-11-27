import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { cx } from "../../lib/format";

export function Card({ children, className, padded = true }: { children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cx("rounded-xl border border-line bg-panel", padded && "p-4.5", className)}>{children}</section>
  );
}

export function CardHeader({
  title,
  description,
  icon: Icon,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: IconType;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-accent" />}
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold text-fg">{title}</h3>
          {description && <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-3">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** Label + optional hint on the left, control on the right. */
export function Field({
  label,
  hint,
  children,
  className,
  stacked,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  stacked?: boolean;
}) {
  return (
    <div className={cx(stacked ? "flex flex-col gap-2" : "flex items-center justify-between gap-4", "py-2.5", className)}>
      <div className="min-w-0">
        <div className="text-[13px] text-fg">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{hint}</div>}
      </div>
      <div className={cx(stacked ? "" : "shrink-0")}>{children}</div>
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cx("h-px bg-line", className)} />;
}
