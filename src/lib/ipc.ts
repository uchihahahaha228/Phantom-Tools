import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type {
  AppData,
  Binding,
  Bootstrap,
  CaptureMode,
  CpsResult,
  HistoryEntry,
  Hotkey,
  HotkeyOwner,
  Macro,
  MacroStep,
  PixelStatus,
  PixelWatcher,
  Point,
  Profile,
  Schedule,
  Settings,
  TaskInfo,
  TaskTarget,
  Template,
  Trigger,
  WindowInfo,
} from "./types";

export const currentWindow = () => getCurrentWebviewWindow();
export const windowLabel = () => getCurrentWebviewWindow().label;

/** Typed wrappers for every backend command (src-tauri/src/commands.rs). */
export const api = {
  appReady: () => invoke<void>("app_ready"),
  bootstrap: () => invoke<Bootstrap>("get_bootstrap"),
  getState: () => invoke<AppData>("get_state"),

  updateSettings: (settings: Settings) => invoke<Settings>("update_settings", { settings }),
  setHotkey: (owner: HotkeyOwner, hotkey: Hotkey | null, force = false) =>
    invoke<Binding | null>("set_hotkey", { owner, hotkey, force }),
  startCapture: (mode: CaptureMode) => invoke<void>("start_capture", { mode }),
  cancelCapture: () => invoke<void>("cancel_capture"),

  saveProfile: (profile: Profile) => invoke<Profile>("save_profile", { profile }),
  createProfile: (name: string, copyFrom: string | null) => invoke<Profile>("create_profile", { name, copyFrom }),
  deleteProfile: (id: string) => invoke<void>("delete_profile", { id }),
  setActiveProfile: (id: string) => invoke<void>("set_active_profile", { id }),
  setDefaultProfile: (id: string) => invoke<void>("set_default_profile", { id }),
  exportProfile: (id: string, path: string) => invoke<void>("export_profile", { id, path }),
  importProfile: (path: string) => invoke<Profile>("import_profile", { path }),
  exportBackup: (path: string) => invoke<void>("export_backup", { path }),
  importBackup: (path: string) => invoke<void>("import_backup", { path }),

  saveMacro: (m: Macro) => invoke<Macro>("save_macro", { m }),
  deleteMacro: (id: string) => invoke<void>("delete_macro", { id }),
  duplicateMacro: (id: string, suffix: string) => invoke<Macro>("duplicate_macro", { id, suffix }),
  exportMacros: (ids: string[], path: string) => invoke<void>("export_macros", { ids, path }),
  importMacros: (path: string) => invoke<number>("import_macros", { path }),
  startRecording: () => invoke<void>("start_recording"),
  stopRecording: (trimUiClick: boolean) => invoke<MacroStep[]>("stop_recording", { trimUiClick }),
  toggleGlobalRecording: () => invoke<void>("toggle_global_recording"),

  saveTemplate: (t: Template) => invoke<Template>("save_template", { t }),
  deleteTemplate: (id: string) => invoke<void>("delete_template", { id }),
  duplicateTemplate: (id: string, suffix: string) => invoke<Template>("duplicate_template", { id, suffix }),

  saveSchedule: (schedule: Schedule) => invoke<Schedule>("save_schedule", { schedule }),
  deleteSchedule: (id: string) => invoke<void>("delete_schedule", { id }),

  saveWatcher: (watcher: PixelWatcher) => invoke<PixelWatcher>("save_watcher", { watcher }),
  deleteWatcher: (id: string) => invoke<void>("delete_watcher", { id }),
  pixelStatus: () => invoke<Record<string, PixelStatus>>("get_pixel_status"),
  readPixel: (x: number, y: number) => invoke<string | null>("read_pixel", { x, y }),

  toggleTask: (target: TaskTarget, trigger: Trigger = "manual") => invoke<boolean>("toggle_task", { target, trigger }),
  startTask: (target: TaskTarget, trigger: Trigger = "manual") => invoke<number>("start_task", { target, trigger }),
  stopTask: (id: number) => invoke<void>("stop_task", { id }),
  stopAll: () => invoke<void>("stop_all"),
  getTasks: () => invoke<TaskInfo[]>("get_tasks"),

  getHistory: () => invoke<HistoryEntry[]>("get_history"),
  clearHistory: () => invoke<void>("clear_history"),
  saveCpsResult: (result: Omit<CpsResult, "id" | "at"> & { id?: string; at?: number }) =>
    invoke<CpsResult>("save_cps_result", { result: { id: "", at: 0, ...result } }),
  clearCpsResults: () => invoke<void>("clear_cps_results"),

  cursorPos: () => invoke<Point>("get_cursor_pos"),
  listWindows: () => invoke<WindowInfo[]>("list_windows"),
  setSelfGuard: (enabled: boolean) => invoke<void>("set_self_guard", { enabled }),
  setQuickPanel: (visible: boolean) => invoke<void>("set_quick_panel", { visible }),
  showMainWindow: () => invoke<void>("show_main_window"),
  openDataDir: () => invoke<void>("open_data_dir"),
  quit: () => invoke<void>("quit_app"),
  hideWindow: () => invoke<void>("hide_window"),
};

export function on<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
  return listen<T>(event, (e) => handler(e.payload));
}

/** Backend errors are plain strings (codes or "io:..."). */
export function errorCode(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
