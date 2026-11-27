import { LuAppWindow, LuCircleStop, LuStar, LuX } from "react-icons/lu";
import { LogoMark } from "../components/layout/Logo";
import { Button } from "../components/ui/Button";
import { KeyCombo, LiveDot } from "../components/ui/Misc";
import { Switch } from "../components/ui/Switch";
import { cx, fmtNumber } from "../lib/format";
import { errorText, useLang, useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { hotkeyParts } from "../lib/keys";
import { toast, useApp, useData, useProfile } from "../lib/store";
import type { Hotkey, TaskTarget } from "../lib/types";
import { KIND_ICON, runningTask } from "./shared";

function Row({ target, label, hotkey, icon: Icon }: { target: TaskTarget; label: string; hotkey: Hotkey | null; icon: typeof LuStar }) {
  const t = useT();
  const lang = useLang();
  const task = useApp((s) => runningTask(s.tasks, target));
  const toggle = async () => {
    try {
      await api.toggleTask(target, "quick");
    } catch (e) {
      toast("error", errorText(t, e));
    }
  };
  return (
    <div className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors", task ? "bg-success/[0.07]" : "hover:bg-hover/60")}>
      <Icon className={cx("size-4 shrink-0", task ? "text-success" : "text-fg-3")} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-fg">{label}</div>
        <div className="truncate text-[11px] text-fg-3 tabular">
          {task ? `${fmtNumber(lang, task.actions)} ${t("common.actions")}` : hotkey ? <KeyCombo parts={hotkeyParts(hotkey)} /> : t("hotkey.none")}
        </div>
      </div>
      <Switch size="sm" checked={!!task} onChange={toggle} label={label} />
    </div>
  );
}

export function QuickPanel() {
  const t = useT();
  const data = useData();
  const profile = useProfile();
  const tasks = useApp((s) => s.tasks);
  const favorites = data.macros.filter((m) => m.favorite).slice(0, 4);
  const emergency = data.settings.emergencyHotkey;

  return (
    <div className="flex h-full flex-col overflow-hidden border border-line-2 bg-bg">
      <div data-tauri-drag-region className="flex h-10 shrink-0 items-center gap-2 border-b border-line pr-1.5 pl-3">
        <span className="pointer-events-none flex items-center gap-2">
          <LogoMark size={15} />
          <span className="text-[12.5px] font-semibold text-fg">{t("quick.title")}</span>
        </span>
        <span data-tauri-drag-region className="flex-1" />
        <span className="pointer-events-none flex items-center gap-1.5 text-[11px] text-fg-3">
          <LiveDot active={tasks.length > 0} />
          {tasks.length}
        </span>
        <button
          type="button"
          onClick={() => api.setQuickPanel(false)}
          className="ml-1 inline-flex size-7 items-center justify-center rounded-md text-fg-3 hover:bg-hover hover:text-fg"
          aria-label={t("window.close")}
        >
          <LuX className="size-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        <div className="px-3 pt-1.5 pb-1 text-[10.5px] font-semibold tracking-wider text-fg-3 uppercase">
          {profile.name}
        </div>
        <Row target={{ kind: "autoClicker" }} label={t("nav.autoclicker")} hotkey={profile.autoclicker.hotkey} icon={KIND_ICON.autoClicker} />
        <Row target={{ kind: "multiClicker" }} label={t("nav.multiclicker")} hotkey={profile.multiclicker.hotkey} icon={KIND_ICON.multiClicker} />
        <Row target={{ kind: "keyPresser" }} label={t("nav.keypresser")} hotkey={profile.keypresser.hotkey} icon={KIND_ICON.keyPresser} />
        {favorites.length > 0 && (
          <>
            <div className="px-3 pt-3 pb-1 text-[10.5px] font-semibold tracking-wider text-fg-3 uppercase">{t("quick.favorites")}</div>
            {favorites.map((m) => (
              <Row key={m.id} target={{ kind: "macro", id: m.id }} label={m.name || t("studio.untitled")} hotkey={m.hotkey} icon={LuStar} />
            ))}
          </>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-1.5 border-t border-line p-2.5">
        <Button variant="danger" icon={LuCircleStop} onClick={() => api.stopAll()} className="w-full">
          {t("titlebar.stopAll")}
          {emergency && <KeyCombo parts={hotkeyParts(emergency)} className="ml-auto" />}
        </Button>
        <Button variant="ghost" size="sm" icon={LuAppWindow} onClick={() => api.showMainWindow()} className="w-full">
          {t("quick.openApp")}
        </Button>
      </div>
    </div>
  );
}
