import type { IconType } from "react-icons";
import {
  LuArrowRightLeft,
  LuCalendarClock,
  LuCrosshair,
  LuGauge,
  LuHistory,
  LuKeyboard,
  LuLayers,
  LuLayoutDashboard,
  LuLibrary,
  LuMousePointerClick,
  LuPipette,
  LuSettings,
  LuType,
  LuWorkflow,
} from "react-icons/lu";
import type { TFn } from "../lib/i18n";
import { errorText } from "../lib/i18n";
import { api, currentWindow } from "../lib/ipc";
import { getState, toast, type Page } from "../lib/store";
import type { AppData, TaskInfo, TaskKind, TaskTarget } from "../lib/types";

export const KIND_ICON: Record<TaskKind, IconType> = {
  autoClicker: LuMousePointerClick,
  multiClicker: LuCrosshair,
  keyPresser: LuKeyboard,
  autoTyper: LuType,
  macro: LuWorkflow,
  pixel: LuPipette,
};

export interface NavItem {
  page: Page;
  icon: IconType;
  kinds?: TaskKind[];
}

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "workspace",
    items: [
      { page: "overview", icon: LuLayoutDashboard },
      { page: "activity", icon: LuHistory },
    ],
  },
  {
    group: "automation",
    items: [
      { page: "autoclicker", icon: LuMousePointerClick, kinds: ["autoClicker"] },
      { page: "multiclicker", icon: LuCrosshair, kinds: ["multiClicker"] },
      { page: "keypresser", icon: LuKeyboard, kinds: ["keyPresser"] },
      { page: "autotyper", icon: LuType, kinds: ["autoTyper"] },
      { page: "pixel", icon: LuPipette, kinds: ["pixel"] },
      { page: "scheduler", icon: LuCalendarClock },
    ],
  },
  {
    group: "macros",
    items: [
      { page: "studio", icon: LuWorkflow, kinds: ["macro"] },
      { page: "library", icon: LuLibrary },
    ],
  },
  {
    group: "tools",
    items: [
      { page: "remapper", icon: LuArrowRightLeft },
      { page: "profiles", icon: LuLayers },
      { page: "cps", icon: LuGauge },
    ],
  },
];

export const SETTINGS_NAV: NavItem = { page: "settings", icon: LuSettings };

export function sameTarget(a: TaskTarget, b: TaskTarget): boolean {
  if (a.kind !== b.kind) return false;
  return !("id" in a) || (a as { id: string }).id === (b as { id: string }).id;
}

export function runningTask(tasks: TaskInfo[], target: TaskTarget): TaskInfo | undefined {
  return tasks.find((t) => sameTarget(t.target, target));
}

/**
 * Starts / stops a target from the main window. When starting, the window is
 * minimised first (setting "minimize on run") so the automation acts on the
 * application the user was working with, not on Phantom itself.
 */
export async function toggleFromUi(target: TaskTarget, t: TFn): Promise<void> {
  const s = getState();
  const running = runningTask(s.tasks, target);
  try {
    if (running) {
      await api.stopTask(running.id);
      return;
    }
    const minimize = s.data?.settings.minimizeOnRun ?? true;
    if (minimize) {
      await currentWindow().minimize();
      await new Promise((r) => setTimeout(r, 220));
    }
    await api.startTask(target, "manual");
  } catch (e) {
    toast("error", errorText(t, e));
  }
}

export function targetLabel(t: TFn, data: AppData, target: TaskTarget): string {
  switch (target.kind) {
    case "autoClicker":
      return t("nav.autoclicker");
    case "multiClicker":
      return t("nav.multiclicker");
    case "keyPresser":
      return t("nav.keypresser");
    case "macro":
      return `${t("owner.macro")} «${data.macros.find((m) => m.id === target.id)?.name ?? t("common.deleted")}»`;
    case "template":
      return `${t("owner.template")} «${data.templates.find((m) => m.id === target.id)?.name ?? t("common.deleted")}»`;
    case "pixel":
      return t("nav.pixel");
  }
}
