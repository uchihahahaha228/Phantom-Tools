import { useId, useMemo, useRef, useState } from "react";
import { cx } from "../../lib/format";

export interface ChartPoint {
  label: string;
  value: number;
  tooltip?: string;
}

/** Monotone cubic interpolation path: smooth without overshooting below 0. */
function smoothPath(pts: [number, number][]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const n = pts.length;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const tan: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) tan.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  tan.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tan[i] = 0;
      tan[i + 1] = 0;
      continue;
    }
    const a = tan[i] / m[i];
    const b = tan[i + 1] / m[i];
    const h = a * a + b * b;
    if (h > 9) {
      const s = 3 / Math.sqrt(h);
      tan[i] = s * a * m[i];
      tan[i + 1] = s * b * m[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = dx[i] / 3;
    d += ` C${x0 + h},${y0 + tan[i] * h} ${x1 - h},${y1 - tan[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

export function AreaChart({
  data,
  height = 200,
  className,
  labelEvery = 1,
  valueFormat = (v: number) => String(v),
}: {
  data: ChartPoint[];
  height?: number;
  className?: string;
  labelEvery?: number;
  valueFormat?: (v: number) => string;
}) {
  const gid = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const H = height;
  const padTop = 14;
  const padBottom = 6;

  const { pts, max } = useMemo(() => {
    const max = Math.max(1, ...data.map((d) => d.value));
    const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
    const pts: [number, number][] = data.map((d, i) => [
      data.length === 1 ? W / 2 : (i / (data.length - 1)) * W,
      padTop + (1 - d.value / nice) * (H - padTop - padBottom),
    ]);
    return { pts, max: nice };
  }, [data, H]);

  const line = smoothPath(pts);
  const area = pts.length ? `${line} L${W},${H} L0,${H} Z` : "";

  const onMove = (e: React.MouseEvent) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r || data.length === 0) return;
    const t = (e.clientX - r.left) / r.width;
    setHover(Math.round(t * (data.length - 1)));
  };

  return (
    <div className={cx("relative", className)}>
      <div ref={wrap} className="relative" style={{ height: H }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id={`fill-${gid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--c-accent)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--c-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <line
              key={f}
              x1="0"
              x2={W}
              y1={padTop + f * (H - padTop - padBottom)}
              y2={padTop + f * (H - padTop - padBottom)}
              stroke="var(--c-line-2)"
              strokeDasharray="6 7"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={area} fill={`url(#fill-${gid})`} />
          <path
            d={line}
            fill="none"
            stroke="var(--c-accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {hover !== null && pts[hover] && (
            <line
              x1={pts[hover][0]}
              x2={pts[hover][0]}
              y1={0}
              y2={H}
              stroke="var(--c-line-2)"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {hover !== null && pts[hover] && (
          <>
            <span
              className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-panel"
              style={{ left: `${(pts[hover][0] / W) * 100}%`, top: pts[hover][1] }}
            />
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-md border border-line-2 bg-panel-2 px-2 py-1 text-[11.5px] whitespace-nowrap text-fg shadow-lg"
              style={{
                left: `${Math.min(92, Math.max(8, (pts[hover][0] / W) * 100))}%`,
                top: Math.max(0, pts[hover][1] - 40),
              }}
            >
              <span className="text-fg-3">{data[hover].tooltip ?? data[hover].label}</span>
              <span className="ml-2 font-semibold tabular">{valueFormat(data[hover].value)}</span>
            </div>
          </>
        )}
      </div>
      <div className="mt-2.5 flex justify-between text-[11.5px] text-fg-3">
        {data.map((d, i) => (
          <span key={i} className={cx("w-0 flex-1 text-center first:text-left last:text-right", i % labelEvery !== 0 && i !== data.length - 1 && "invisible")}>
            {d.label}
          </span>
        ))}
      </div>
      <span className="sr-only">max {max}</span>
    </div>
  );
}

export function BarList({ items, format }: { items: { label: string; value: number }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-[12.5px] text-fg-2">{it.label}</span>
          <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-panel-2">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${(it.value / max) * 100}%` }}
            />
          </div>
          <span className="w-14 shrink-0 text-right text-[12px] text-fg-2 tabular">{format ? format(it.value) : it.value}</span>
        </div>
      ))}
    </div>
  );
}
