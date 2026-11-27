import { LuKeyboard, LuPower, LuTimer, LuWandSparkles } from "react-icons/lu";
import { HotkeyInput, KeyInput } from "../components/ui/Capture";
import { Card, CardHeader, Divider, Field } from "../components/ui/Card";
import { NumberInput } from "../components/ui/Inputs";
import { KeyCombo, PageHeader } from "../components/ui/Misc";
import { LiveStrip, RunButton } from "../components/ui/RunControls";
import { Segmented } from "../components/ui/Segmented";
import { Slider } from "../components/ui/Slider";
import { cx, fmtNumber } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { keyName, modNames } from "../lib/keys";
import { updateProfile, useProfile } from "../lib/store";
import { MOD_ALT, MOD_CTRL, MOD_SHIFT, MOD_WIN, type KeyPresserConfig } from "../lib/types";

function useConfig(): [KeyPresserConfig, (p: Partial<KeyPresserConfig>) => void] {
  const profile = useProfile();
  return [profile.keypresser, (patch) => updateProfile((p) => ({ ...p, keypresser: { ...p.keypresser, ...patch } }))];
}

const MODS = [
  { bit: MOD_CTRL, label: "Ctrl" },
  { bit: MOD_ALT, label: "Alt" },
  { bit: MOD_SHIFT, label: "Shift" },
  { bit: MOD_WIN, label: "Win" },
];

export default function KeyPresser() {
  const t = useT();
  const lang = useLang();
  const [c, set] = useConfig();
  const combo = c.key ? [...modNames(c.mods), keyName(c.key)] : [];

  return (
    <>
      <PageHeader
        title={t("nav.keypresser")}
        description={t("kp.subtitle")}
        actions={<RunButton target={{ kind: "keyPresser" }} hotkey={c.hotkey} disabled={!c.key} />}
      />
      <LiveStrip target={{ kind: "keyPresser" }} unit={t("kp.presses")} />

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader icon={LuKeyboard} title={t("kp.key")} description={t("kp.keyDesc")} />
            <div className="mb-4 flex h-20 items-center justify-center rounded-lg border border-dashed border-line-2 bg-panel-2/40">
              {combo.length ? <KeyCombo parts={combo} className="scale-125" /> : <span className="text-[13px] text-fg-3">{t("kp.noKey")}</span>}
            </div>
            <Field label={t("kp.keyToPress")}>
              <KeyInput value={c.key} onChange={(key) => set({ key })} />
            </Field>
            <Field label={t("kp.modifiers")} hint={t("kp.modifiersHint")}>
              <div className="flex gap-1.5">
                {MODS.map((m) => {
                  const on = (c.mods & m.bit) !== 0;
                  return (
                    <button
                      key={m.bit}
                      type="button"
                      onClick={() => set({ mods: c.mods ^ m.bit })}
                      className={cx(
                        "h-7 rounded-md border px-2.5 text-[12px] font-medium transition-colors duration-150",
                        on ? "border-accent/40 bg-accent/12 text-accent" : "border-line bg-panel-2 text-fg-3 hover:text-fg",
                      )}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </Field>
          </Card>

          <Card>
            <CardHeader icon={LuWandSparkles} title={t("kp.timing")} />
            <Field label={t("kp.interval")} hint={t("kp.intervalHint", { n: fmtNumber(lang, 1000 / Math.max(1, c.intervalMs), 2) })}>
              <NumberInput value={c.intervalMs} min={1} max={86_400_000} onChange={(intervalMs) => set({ intervalMs })} suffix="ms" width={130} />
            </Field>
            <Slider value={Math.min(c.intervalMs, 10_000)} min={10} max={10_000} log onChange={(intervalMs) => set({ intervalMs: Math.round(intervalMs) })} format={(v) => `${Math.round(v)} ms`} className="mb-2" />
            <Divider className="my-1.5" />
            <Field label={t("kp.hold")} hint={t("kp.holdHint")}>
              <NumberInput value={c.holdMs} min={0} max={60_000} onChange={(holdMs) => set({ holdMs })} suffix="ms" />
            </Field>
            <Field label={t("ac.jitter")} hint={t("ac.jitterHint")} stacked>
              <div className="flex items-center gap-4">
                <Slider className="flex-1" value={c.jitterPct} min={0} max={50} onChange={(jitterPct) => set({ jitterPct })} format={(v) => `±${v}%`} />
                <span className="w-12 text-right text-[13px] font-medium text-fg tabular">±{c.jitterPct}%</span>
              </div>
            </Field>
          </Card>
        </div>

        <div className="flex flex-col gap-3.5">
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
                    { value: "count", label: t("stop.presses") },
                    { value: "duration", label: t("stop.duration") },
                  ]}
                />
              }
            />
            {c.stop === "infinite" && <p className="text-[12.5px] text-fg-3">{t("kp.stopInfinite")}</p>}
            {c.stop === "count" && (
              <Field label={t("kp.stopAfterPresses")}>
                <NumberInput value={c.stopCount} min={1} max={100_000_000} onChange={(stopCount) => set({ stopCount })} width={140} />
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
              <HotkeyInput owner={{ kind: "keyPresser" }} value={c.hotkey} />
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
