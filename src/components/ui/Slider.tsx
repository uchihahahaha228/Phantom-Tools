import { useCallback, useRef, useState } from "react";
import { clamp, cx } from "../../lib/format";

interface Props {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** Logarithmic mapping gives fine control at low values (e.g. CPS). */
  log?: boolean;
  format?: (v: number) => string;
  disabled?: boolean;
  className?: string;
  marks?: number[];
}

export function Slider({ value, min, max, step = 1, onChange, log, format, disabled, className, marks }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);

  const toPct = useCallback(
    (v: number) => {
      const c = clamp(v, min, max);
      if (log) return (Math.log(c / min) / Math.log(max / min)) * 100;
      return ((c - min) / (max - min)) * 100;
    },
    [log, min, max],
  );

  const fromPct = useCallback(
    (p: number) => {
      const t = clamp(p, 0, 1);
      let v = log ? min * Math.pow(max / min, t) : min + (max - min) * t;
      if (log && v >= 10) v = Math.round(v);
      const snapped = Math.round(v / step) * step;
      return clamp(Number(snapped.toFixed(4)), min, max);
    },
    [log, min, max, step],
  );

  const update = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r) return;
    onChange(fromPct((clientX - r.left) / r.width));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const big = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(clamp(value + step * big, min, max));
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(clamp(value - step * big, min, max));
    else if (e.key === "Home") onChange(min);
    else if (e.key === "End") onChange(max);
    else return;
    e.preventDefault();
  };

  const pct = toPct(value);
  return (
    <div
      className={cx("relative flex h-6 select-none items-center", disabled && "pointer-events-none opacity-40", className)}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDrag(true);
        update(e.clientX);
      }}
      onPointerMove={(e) => drag && update(e.clientX)}
      onPointerUp={() => setDrag(false)}
      onPointerCancel={() => setDrag(false)}
    >
      <div ref={track} className="relative h-1.5 w-full rounded-full bg-panel-2 ring-1 ring-line ring-inset">
        <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${pct}%` }} />
        {marks?.map((m) => (
          <span
            key={m}
            className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg-3/60"
            style={{ left: `${toPct(m)}%` }}
          />
        ))}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onKeyDown={onKey}
        className={cx(
          "absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-fg shadow transition-transform duration-150",
          drag ? "scale-110" : "hover:scale-105",
        )}
        style={{ left: `${pct}%` }}
      >
        {drag && format && (
          <span className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-md border border-line-2 bg-panel-2 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-fg tabular">
            {format(value)}
          </span>
        )}
      </div>
    </div>
  );
}
