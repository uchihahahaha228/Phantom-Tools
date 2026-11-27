import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useEffect, useState } from "react";
import { LuCheck, LuFolderOpen, LuKeyboard, LuMonitor, LuPalette, LuPower, LuShieldAlert } from "react-icons/lu";
import { Button } from "../components/ui/Button";
import { HotkeyInput, useErrorToast } from "../components/ui/Capture";
import { Card, CardHeader, Divider, Field } from "../components/ui/Card";
import { TextInput } from "../components/ui/Inputs";
import { PageHeader } from "../components/ui/Misc";
import { Segmented } from "../components/ui/Segmented";
import { Switch } from "../components/ui/Switch";
import { Tooltip } from "../components/ui/Tooltip";
import { cx } from "../lib/format";
import { useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { updateSettings, useApp, useSettings } from "../lib/store";
import { ACCENTS, isHex } from "../lib/theme";

function AccentPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const [custom, setCustom] = useState(value);
  useEffect(() => setCustom(value), [value]);
  const isPreset = ACCENTS.some((a) => a.color.toLowerCase() === value.toLowerCase());
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ACCENTS.map((a) => (
        <Tooltip key={a.id} content={t(`accent.${a.id}`)}>
          <button
            type="button"
            onClick={() => onChange(a.color)}
            style={{ background: a.color }}
            className={cx(
              "relative inline-flex size-7 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110",
              value.toLowerCase() === a.color.toLowerCase() && "ring-2 ring-fg/70 ring-offset-2 ring-offset-panel",
            )}
          >
            {value.toLowerCase() === a.color.toLowerCase() && <LuCheck className="size-3.5 text-[#111]" />}
          </button>
        </Tooltip>
      ))}
      <span className="mx-1 h-6 w-px bg-line" />
      <label
        className={cx(
          "relative inline-flex size-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-line-2",
          !isPreset && "ring-2 ring-fg/70 ring-offset-2 ring-offset-panel",
        )}
        style={{ background: isPreset ? "conic-gradient(#f27272,#eeb05a,#6cc983,#45c4b0,#6f9cff,#9d8cf2,#ef7f9c,#f27272)" : value }}
      >
        <input type="color" value={value} onChange={(e) => onChange(e.currentTarget.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <TextInput
        value={custom}
        onChange={(e) => {
          const v = e.currentTarget.value;
          setCustom(v);
          if (isHex(v)) onChange(v.toLowerCase());
        }}
        className="h-7.5 w-24 font-mono text-[12px]"
      />
    </div>
  );
}

export default function Settings() {
  const t = useT();
  const s = useSettings();
  const onError = useErrorToast();
  const version = useApp((st) => st.version);
  const dataDir = useApp((st) => st.dataDir);
  const [autostart, setAutostart] = useState<boolean | null>(null);

  useEffect(() => {
    isEnabled().then(setAutostart).catch(() => setAutostart(false));
  }, []);

  const toggleAutostart = async (v: boolean) => {
    try {
      if (v) await enable();
      else await disable();
      setAutostart(await isEnabled());
    } catch (e) {
      onError(e);
    }
  };

  return (
    <>
      <PageHeader title={t("nav.settings")} description={t("settings.subtitle")} />
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader icon={LuPower} title={t("settings.general")} />
            <Field label={t("settings.language")}>
              <Segmented
                value={s.language}
                onChange={(language) => updateSettings({ language })}
                options={[
                  { value: "es", label: "Español" },
                  { value: "en", label: "English" },
                ]}
              />
            </Field>
            <Divider className="my-1" />
            <Field label={t("settings.autostart")} hint={t("settings.autostartHint")}>
              <Switch checked={!!autostart} disabled={autostart === null} onChange={toggleAutostart} />
            </Field>
            <Field label={t("settings.startMinimized")} hint={t("settings.startMinimizedHint")}>
              <Switch checked={s.startMinimized} onChange={(startMinimized) => updateSettings({ startMinimized })} />
            </Field>
            <Field label={t("settings.tray")} hint={t("settings.trayHint")}>
              <Switch checked={s.minimizeToTray} onChange={(minimizeToTray) => updateSettings({ minimizeToTray })} />
            </Field>
            <Field label={t("settings.minimizeOnRun")} hint={t("settings.minimizeOnRunHint")}>
              <Switch checked={s.minimizeOnRun} onChange={(minimizeOnRun) => updateSettings({ minimizeOnRun })} />
            </Field>
            <Field label={t("settings.notifications")} hint={t("settings.notificationsHint")}>
              <Switch checked={s.notifications} onChange={(notifications) => updateSettings({ notifications })} />
            </Field>
            <Field label={t("settings.quickPanel")} hint={t("settings.quickPanelHint")}>
              <Switch checked={s.quickPanel} onChange={(quickPanel) => updateSettings({ quickPanel })} />
            </Field>
          </Card>

          <Card>
            <CardHeader icon={LuPalette} title={t("settings.appearance")} />
            <Field label={t("settings.theme")}>
              <Segmented
                value={s.theme}
                onChange={(theme) => updateSettings({ theme })}
                options={[
                  { value: "dark", label: t("settings.dark") },
                  { value: "light", label: t("settings.light") },
                  { value: "system", label: <LuMonitor className="size-3.5" /> },
                ]}
              />
            </Field>
            <Field label={t("settings.accent")} stacked>
              <AccentPicker value={s.accent} onChange={(accent) => updateSettings({ accent })} />
            </Field>
            <Field label={t("settings.reduceMotion")} hint={t("settings.reduceMotionHint")}>
              <Switch checked={s.reduceMotion} onChange={(reduceMotion) => updateSettings({ reduceMotion })} />
            </Field>
          </Card>
        </div>

        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader icon={LuKeyboard} title={t("settings.shortcuts")} description={t("settings.shortcutsDesc")} />
            <Field label={t("owner.emergencyStop")} hint={t("settings.emergencyHint")}>
              <HotkeyInput owner={{ kind: "emergencyStop" }} value={s.emergencyHotkey} />
            </Field>
            <Field label={t("owner.recordMacro")} hint={t("settings.recordHint")}>
              <HotkeyInput owner={{ kind: "recordMacro" }} value={s.recordHotkey} />
            </Field>
            <Field label={t("owner.quickPanel")}>
              <HotkeyInput owner={{ kind: "quickPanel" }} value={s.quickPanelHotkey} />
            </Field>
            <Field label={t("settings.recordMoves")} hint={t("settings.recordMovesHint")}>
              <Switch checked={s.recordMouseMoves} onChange={(recordMouseMoves) => updateSettings({ recordMouseMoves })} />
            </Field>
          </Card>

          <Card>
            <CardHeader icon={LuShieldAlert} title={t("settings.safety")} />
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[12.5px] leading-relaxed text-fg-3 marker:text-fg-3/50">
              <li>{t("settings.safety1")}</li>
              <li>{t("settings.safety2")}</li>
              <li>{t("settings.safety3")}</li>
            </ul>
          </Card>

          <Card>
            <CardHeader icon={LuFolderOpen} title={t("settings.data")} description={t("settings.dataDesc")} />
            <div className="mb-3 truncate rounded-lg border border-line bg-panel-2 px-3 py-2 font-mono text-[11.5px] text-fg-3" title={dataDir}>
              {dataDir}
            </div>
            <div className="flex items-center justify-between">
              <Button size="sm" icon={LuFolderOpen} onClick={() => api.openDataDir().catch(onError)}>
                {t("settings.openFolder")}
              </Button>
              <span className="text-[12px] text-fg-3">Phantom {version}</span>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
