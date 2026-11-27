import { useEffect, useMemo, useRef, useState } from "react";
import { LuGauge, LuMousePointerClick, LuRotateCcw, LuTrash2, LuTrophy } from "react-icons/lu";
import { Button } from "../components/ui/Button";
import { useErrorToast } from "../components/ui/Capture";
import { Card, CardHeader } from "../components/ui/Card";
import { AreaChart } from "../components/ui/Chart";
import { Badge, EmptyState, PageHeader, Stat } from "../components/ui/Misc";
import { confirm } from "../components/ui/Modal";
import { Segmented } from "../components/ui/Segmented";
import { cx, fmtNumber, fmtRelative } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { refreshData, useData } from "../lib/store";

type Phase = "idle" | "running" | "done";
const DURATIONS = ["1", "5", "10", "30", "60"] as const;

interface Result {
  clicks: number;
  avg: number;
  max: number;
  consistency: number;
  series: { label: string; value: number }[];
}

function analyse(times: number[], start: number, durationS: number): Result {
  const clicks = times.length;
  const avg = clicks / durationS;
  // Best rolling 1 s window
  let max = 0;
  for (let i = 0, j = 0; i < times.length; i++) {
    while (times[i] - times[j] > 1000) j++;
    max = Math.max(max, i - j + 1);
  }
  if (durationS < 1) max = avg;
  // Consistency: 100 - coefficient of variation of the intervals
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  let consistency = 0;
  if (gaps.length > 1) {
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    consistency = Math.max(0, Math.min(100, 100 - (sd / mean) * 100));
  }
  // CPS over time in half-second buckets
  const bucket = durationS <= 5 ? 250 : 500;
  const n = Math.max(1, Math.round((durationS * 1000) / bucket));
  const counts = new Array(n).fill(0);
  for (const t of times) counts[Math.min(n - 1, Math.floor((t - start) / bucket))]++;
  const series = counts.map((c, i) => ({ label: `${((i + 1) * bucket) / 1000}s`, value: Number(((c * 1000) / bucket).toFixed(1)) }));
  return { clicks, avg, max, consistency, series };
}

export default function CpsTester() {
  const t = useT();
  const lang = useLang();
  const data = useData();
  const onError = useErrorToast();
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>("5");
  const [phase, setPhase] = useState<Phase>("idle");
  const [times, setTimes] = useState<number[]>([]);
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const start = useRef(0);
  const timesRef = useRef<number[]>([]);
  const area = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const durS = Number(duration);

  // Let the auto clicker click on this page (it is normally blocked on Phantom).
  useEffect(() => {
    api.setSelfGuard(false).catch(() => {});
    return () => {
      api.setSelfGuard(true).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (phase !== "running") return;
    let raf = 0;
    const loop = () => {
      const n = performance.now();
      setNow(n);
      if (n - start.current >= durS * 1000) {
        const r = analyse(timesRef.current, start.current, durS);
        setResult(r);
        setPhase("done");
        api
          .saveCpsResult({ durationS: durS, clicks: r.clicks, avg: r.avg, max: r.max, consistency: r.consistency })
          .then(refreshData, onError);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, durS, onError]);

  const reset = () => {
    setPhase("idle");
    setTimes([]);
    timesRef.current = [];
    setResult(null);
  };

  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    const n = performance.now();
    if (phase === "done") return;
    if (phase === "idle") {
      start.current = n;
      timesRef.current = [];
      setPhase("running");
    }
    timesRef.current.push(n);
    setTimes([...timesRef.current]);
    const r = area.current?.getBoundingClientRect();
    if (r) {
      const id = seq.current++;
      setRipples((rs) => [...rs.slice(-10), { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
      window.setTimeout(() => setRipples((rs) => rs.filter((x) => x.id !== id)), 450);
    }
  };

  const elapsed = phase === "running" ? Math.min(durS * 1000, now - start.current) : 0;
  const live = phase === "running" ? times.filter((x) => now - x <= 1000).length : 0;
  const best = useMemo(() => {
    const same = data.cpsResults.filter((r) => r.durationS === durS);
    return same.length ? Math.max(...same.map((r) => r.avg)) : null;
  }, [data.cpsResults, durS]);
  const recent = [...data.cpsResults].reverse().slice(0, 8);

  return (
    <>
      <PageHeader
        title={t("nav.cps")}
        description={t("cps.subtitle")}
        actions={
          <Segmented
            value={duration}
            onChange={(d) => {
              setDuration(d);
              reset();
            }}
            options={DURATIONS.map((d) => ({ value: d, label: `${d} s` }))}
          />
        }
      />

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-3.5">
          <div
            ref={area}
            onMouseDown={onDown}
            onContextMenu={(e) => e.preventDefault()}
            className={cx(
              "relative flex h-[300px] flex-col items-center justify-center overflow-hidden rounded-xl border transition-colors duration-200",
              phase === "running" ? "border-accent/50 bg-accent/[0.05]" : "border-line bg-panel hover:border-line-2",
            )}
          >
            {ripples.map((r) => (
              <span
                key={r.id}
                className="pointer-events-none absolute size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent/60"
                style={{ left: r.x, top: r.y, animation: "nx-ripple 450ms ease-out forwards" }}
              />
            ))}
            {phase === "idle" && (
              <>
                <LuMousePointerClick className="mb-3 size-7 text-accent" />
                <div className="text-[16px] font-medium text-fg">{t("cps.clickToStart")}</div>
                <div className="mt-1 text-[12.5px] text-fg-3">{t("cps.clickToStartDesc", { n: durS })}</div>
              </>
            )}
            {phase === "running" && (
              <>
                <div className="text-[56px] leading-none font-semibold tracking-[-0.03em] text-fg tabular">{live}</div>
                <div className="mt-2 text-[12.5px] text-fg-3">{t("cps.liveCps")}</div>
                <div className="mt-6 text-[13px] text-fg-2 tabular">
                  {t("cps.clicksSoFar", { n: times.length })} · {((durS * 1000 - elapsed) / 1000).toFixed(1)} s
                </div>
              </>
            )}
            {phase === "done" && result && (
              <>
                <div className="text-[56px] leading-none font-semibold tracking-[-0.03em] text-fg tabular">{fmtNumber(lang, result.avg, 2)}</div>
                <div className="mt-2 text-[12.5px] text-fg-3">{t("cps.avgCps")}</div>
                {best !== null && result.avg >= best && (
                  <Badge tone="warning" className="mt-3">
                    <LuTrophy className="size-3" /> {t("cps.newBest")}
                  </Badge>
                )}
                <Button className="mt-5" icon={LuRotateCcw} onMouseDown={(e) => e.stopPropagation()} onClick={reset}>
                  {t("cps.again")}
                </Button>
              </>
            )}
            <div className="absolute inset-x-0 bottom-0 h-1 bg-panel-2">
              <div className="h-full bg-accent transition-[width] duration-75" style={{ width: `${phase === "done" ? 100 : (elapsed / (durS * 1000)) * 100}%` }} />
            </div>
          </div>

          {result && (
            <Card>
              <CardHeader title={t("cps.results")} />
              <div className="mb-5 grid grid-cols-4 gap-4">
                <Stat label={t("cps.clicks")} value={fmtNumber(lang, result.clicks)} />
                <Stat label={t("cps.avg")} value={fmtNumber(lang, result.avg, 2)} />
                <Stat label={t("cps.max")} value={fmtNumber(lang, result.max, 1)} hint={t("cps.maxHint")} />
                <Stat label={t("cps.consistency")} value={`${fmtNumber(lang, result.consistency, 0)}%`} hint={t("cps.consistencyHint")} />
              </div>
              <AreaChart data={result.series} height={150} labelEvery={Math.max(1, Math.ceil(result.series.length / 10))} valueFormat={(v) => `${v} CPS`} />
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader icon={LuTrophy} title={t("cps.best")} description={t("cps.bestDesc")} />
            <div className="grid grid-cols-5 gap-1.5">
              {DURATIONS.map((d) => {
                const rs = data.cpsResults.filter((r) => r.durationS === Number(d));
                const b = rs.length ? Math.max(...rs.map((r) => r.avg)) : null;
                return (
                  <div key={d} className={cx("rounded-lg border px-1 py-2 text-center", d === duration ? "border-accent/40 bg-accent/[0.08]" : "border-line")}>
                    <div className="text-[11px] text-fg-3">{d} s</div>
                    <div className="mt-0.5 text-[13px] font-semibold text-fg tabular">{b === null ? "—" : fmtNumber(lang, b, 1)}</div>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card>
            <CardHeader
              icon={LuGauge}
              title={t("cps.recent")}
              action={
                recent.length > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={LuTrash2}
                    onClick={async () => {
                      if (await confirm({ title: t("cps.clearTitle"), confirmLabel: t("common.delete"), danger: true })) api.clearCpsResults().then(refreshData, onError);
                    }}
                  >
                    {t("common.clear")}
                  </Button>
                )
              }
            />
            {recent.length === 0 ? (
              <EmptyState icon={LuGauge} title={t("cps.noResults")} className="py-6" />
            ) : (
              <div className="-mx-1 flex flex-col">
                {recent.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-md px-1 py-1.5 text-[12.5px]">
                    <span className="text-fg-3">
                      {r.durationS} s · {fmtRelative(lang, r.at)}
                    </span>
                    <span className="font-medium text-fg tabular">{fmtNumber(lang, r.avg, 2)} CPS</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
