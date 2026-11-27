import { LuCrosshair, LuGauge, LuMousePointerClick, LuPower, LuTimer, LuTrash2, LuWandSparkles } from "react-icons/lu";
import { IconButton } from "../components/ui/Button";
import { HotkeyInput, PointPicker } from "../components/ui/Capture";
import { Card, CardHeader, Divider, Field } from "../components/ui/Card";
import { NumberInput } from "../components/ui/Inputs";
import { PageHeader } from "../components/ui/Misc";
import { LiveStrip, RunButton } from "../components/ui/RunControls";
import { Segmented } from "../components/ui/Segmented";
import { Slider } from "../components/ui/Slider";
import { cx, fmtNumber } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { updateProfile, useProfile } from "../lib/store";
import type { AutoClickerConfig } from "../lib/types";

const PRESETS = [5, 10, 20, 50, 100, 500];

function useConfig(): [AutoClickerConfig, (p: Partial<AutoClickerConfig>) => void] {
  const profile = useProfile();
  return [profile.autoclicker, (patch) => updateProfile((p) => ({ ...p, autoclicker: { ...p.autoclicker, ...patch } }))];
}

function IntervalEditor({ ms, onChange }: { ms: number; onChange: (ms: number) => void }) {
  const t = useT();
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const set = (nh: number, nm: number, ns: number, nr: number) => onChange(Math.max(1, nh * 3_600_000 + nm * 60_000 + ns * 1000 + nr));
  return (
    <div className="grid grid-cols-4 gap-2">
      {[
        { v: h, max: 23, u: t("unit.h"), f: (x: number) => set(x, m, s, r) },
        { v: m, max: 59, u: t("unit.min"), f: (x: number) => set(h, x, s, r) },
        { v: s, max: 59, u: t("unit.s"), f: (x: number) => set(h, m, x, r) },
        { v: r, max: 999, u: t("unit.ms"), f: (x: number) => set(h, m, s, x) },
      ].map((c, i) => (
        <NumberInput key={i} value={c.v} min={0} max={c.max} onChange={c.f} suffix={c.u} width={null} />
      ))}
    </div>
  );
}

export default function AutoClicker() {
  const t = useT();
  const lang = useLang();
  const [c, set] = useConfig();
  const effectiveCps = c.timing === "cps" ? c.cps : 1000 / Math.max(1, c.intervalMs);

  return (
    <>
      <PageHeader
        title={t("nav.autoclicker")}
        description={t("ac.subtitle")}
        actions={<RunButton target={{ kind: "autoClicker" }} hotkey={c.hotkey} />}
      />
      <LiveStrip target={{ kind: "autoClicker" }} unit={t("ac.clicks")} />

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader
              icon={LuGauge}
              title={t("ac.speed")}
              description={t("ac.speedDesc")}
              action={
                <Segmented
                  size="sm"
                  value={c.timing}
                  onChange={(timing) => set({ timing })}
                  options={[
                    { value: "cps", label: "CPS" },
                    { value: "interval", label: t("ac.interval") },
                  ]}
                />
              }
            />
            {c.timing === "cps" ? (
              <>
                <div className="mb-4 flex items-end justify-between gap-4">
                  <div>
                    <span className="text-[34px] leading-none font-semibold tracking-[-0.03em] text-fg tabular">
                      {fmtNumber(lang, c.cps, 2)}
                    </span>
                    <span className="ml-2 text-[13px] text-fg-3">{t("ac.cpsUnit")}</span>
                  </div>
                  <NumberInput value={c.cps} min={0.1} max={2500} step={1} decimals={2} onChange={(cps) => set({ cps })} suffix="CPS" width={128} />
                </div>
                <Slider value={c.cps} min={0.1} max={2500} step={0.1} log onChange={(cps) => set({ cps })} format={(v) => `${fmtNumber(lang, v, 1)} CPS`} marks={[1, 10, 100, 1000]} />
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => set({ cps: p })}
                      className={cx(
                        "h-7 rounded-md border px-2.5 text-[12px] font-medium transition-colors duration-150 tabular",
                        c.cps === p ? "border-accent/40 bg-accent/12 text-accent" : "border-line bg-panel-2 text-fg-2 hover:border-line-2 hover:text-fg",
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <IntervalEditor ms={c.intervalMs} onChange={(intervalMs) => set({ intervalMs })} />
                <p className="mt-3 text-[12px] text-fg-3">
                  {t("ac.equivalent", { cps: fmtNumber(lang, effectiveCps, 3) })}
                </p>
              </>
            )}
            {effectiveCps > 200 && <p className="mt-3 text-[12px] leading-relaxed text-warning">{t("ac.highCpsWarning")}</p>}
          </Card>

          <Card>
            <CardHeader icon={LuWandSparkles} title={t("ac.humanize")} description={t("ac.humanizeDesc")} />
            <Field label={t("ac.jitter")} hint={t("ac.jitterHint")} stacked>
              <div className="flex items-center gap-4">
                <Slider className="flex-1" value={c.jitterPct} min={0} max={50} onChange={(jitterPct) => set({ jitterPct })} format={(v) => `±${v}%`} />
                <span className="w-12 text-right text-[13px] font-medium text-fg tabular">±{c.jitterPct}%</span>
              </div>
            </Field>
            <Divider className="my-1.5" />
            <Field label={t("ac.hold")} hint={t("ac.holdHint")}>
              <NumberInput value={c.holdMs} min={0} max={10_000} onChange={(holdMs) => set({ holdMs })} suffix="ms" />
            </Field>
          </Card>
        </div>

        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader icon={LuMousePointerClick} title={t("ac.click")} />
            <Field label={t("ac.button")}>
              <Segmented
                value={c.button === "x1" || c.button === "x2" ? "left" : c.button}
                onChange={(button) => set({ button })}
                options={[
                  { value: "left", label: t("mouse.left") },
                  { value: "right", label: t("mouse.right") },
                  { value: "middle", label: t("mouse.middle") },
                ]}
              />
            </Field>
            <Field label={t("ac.type")}>
              <Segmented
                value={c.clickType}
                onChange={(clickType) => set({ clickType })}
                options={[
                  { value: "single", label: t("ac.single") },
                  { value: "double", label: t("ac.double") },
                ]}
              />
            </Field>
          </Card>

          <Card>
            <CardHeader
              icon={LuCrosshair}
              title={t("ac.location")}
              description={c.location === "fixed" ? t("ac.fixedDesc") : t("ac.cursorDesc")}
              action={
                <Segmented
                  size="sm"
                  value={c.location}
                  onChange={(location) => set({ location })}
                  options={[
                    { value: "cursor", label: t("ac.cursor") },
                    { value: "fixed", label: t("ac.fixed") },
                  ]}
                />
              }
            />
            {c.location === "fixed" && (
              <div className="flex flex-col gap-2">
                {c.points.map((p, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-6 text-[12px] text-fg-3 tabular">#{i + 1}</span>
                    <NumberInput value={p.x} min={-32000} max={32000} suffix="X" width={110} onChange={(x) => set({ points: c.points.map((q, j) => (j === i ? { ...q, x } : q)) })} />
                    <NumberInput value={p.y} min={-32000} max={32000} suffix="Y" width={110} onChange={(y) => set({ points: c.points.map((q, j) => (j === i ? { ...q, y } : q)) })} />
                    <span className="flex-1" />
                    <IconButton icon={LuTrash2} label={t("common.remove")} tone="danger" size="sm" onClick={() => set({ points: c.points.filter((_, j) => j !== i) })} />
                  </div>
                ))}
                {c.points.length === 0 && <p className="text-[12.5px] text-fg-3">{t("ac.noPoints")}</p>}
                <div className="pt-1">
                  <PointPicker size="sm" label={t("ac.addPoint")} onPick={(p) => set({ points: [...c.points, { x: p.x, y: p.y }] })} />
                </div>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              icon={LuTimer}
              title={t("ac.stop")}
              action={
                <Segmented
                  size="sm"
                  value={c.stop}
                  onChange={(stop) => set({ stop })}
                  options={[
                    { value: "infinite", label: t("stop.infinite") },
                    { value: "count", label: t("stop.count") },
                    { value: "duration", label: t("stop.duration") },
                  ]}
                />
              }
            />
            {c.stop === "infinite" && <p className="text-[12.5px] text-fg-3">{t("ac.stopInfinite")}</p>}
            {c.stop === "count" && (
              <Field label={t("ac.stopAfterClicks")}>
                <NumberInput value={c.stopCount} min={1} max={100_000_000} onChange={(stopCount) => set({ stopCount })} suffix={t("ac.clicksShort")} width={140} />
              </Field>
            )}
            {c.stop === "duration" && (
              <Field label={t("ac.stopAfterTime")}>
                <NumberInput value={c.stopSecs} min={1} max={86_400} onChange={(stopSecs) => set({ stopSecs })} suffix="s" width={140} />
              </Field>
            )}
          </Card>

          <Card>
            <CardHeader icon={LuPower} title={t("ac.activation")} description={c.activation === "hold" ? t("activation.holdDesc") : t("activation.toggleDesc")} />
            <Field label={t("common.shortcut")}>
              <HotkeyInput owner={{ kind: "autoClicker" }} value={c.hotkey} />
            </Field>
            <Field label={t("activation.mode")}>
              <Segmented
                value={c.activation}
                onChange={(activation) => set({ activation })}
                options={[
                  { value: "toggle", label: t("activation.toggle") },
                  { value: "hold", label: t("activation.hold") },
                ]}
              />
            </Field>
          </Card>
        </div>
      </div>
    </>
  );
}
