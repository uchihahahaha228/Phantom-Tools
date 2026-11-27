import { useSyncExternalStore } from "react";
import { api, errorCode, on, windowLabel } from "./ipc";
import type {
  AppData,
  CaptureMode,
  CaptureResult,
  HistoryEntry,
  MacroStep,
  Profile,
  Settings,
  TaskInfo,
} from "./types";

export type Page =
  | "overview"
  | "activity"
  | "autoclicker"
  | "multiclicker"
  | "keypresser"
  | "autotyper"
  | "pixel"
  | "scheduler"
  | "studio"
  | "library"
  | "remapper"
  | "profiles"
  | "cps"
  | "settings";

export interface ToastItem {
  id: number;
  kind: "info" | "success" | "warning" | "error";
  message: string;
}

export interface State {
  ready: boolean;
  bootError: string | null;
  data: AppData | null;
  tasks: TaskInfo[];
  history: HistoryEntry[];
  recording: { active: boolean; events: number };
  quickPanelVisible: boolean;
  version: string;
  dataDir: string;
  page: Page;
  /** Macro opened in the studio. */
  studioMacroId: string | null;
  capture: CaptureMode | null;
  toasts: ToastItem[];
}

let state: State = {
  ready: false,
  bootError: null,
  data: null,
  tasks: [],
  history: [],
  recording: { active: false, events: 0 },
  quickPanelVisible: false,
  version: "",
  dataDir: "",
  page: "overview",
  studioMacroId: null,
  capture: null,
  toasts: [],
};

const listeners = new Set<() => void>();

export function getState(): State {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const next = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useApp<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

export function useData(): AppData {
  return useApp((s) => s.data) as AppData;
}

export function useSettings(): Settings {
  return useApp((s) => s.data!.settings);
}

export function useProfile(): Profile {
  return useApp((s) => {
    const d = s.data!;
    return d.profiles.find((p) => p.id === d.activeProfile) ?? d.profiles[0];
  });
}

export function navigate(page: Page) {
  setState({ page });
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

let toastSeq = 1;
export function toast(kind: ToastItem["kind"], message: string, ttl = 3800) {
  const id = toastSeq++;
  setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
  window.setTimeout(() => dismissToast(id), ttl);
}
export function dismissToast(id: number) {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

// ---------------------------------------------------------------------------
// Data mutations (optimistic, persisted with debounce)
// ---------------------------------------------------------------------------

function patchData(fn: (d: AppData) => AppData) {
  setState((s) => (s.data ? { data: fn(s.data) } : {}));
}

const timers = new Map<string, number>();
function debounce(key: string, ms: number, fn: () => void) {
  const prev = timers.get(key);
  if (prev) window.clearTimeout(prev);
  timers.set(
    key,
    window.setTimeout(() => {
      timers.delete(key);
      fn();
    }, ms),
  );
}

let reportError: (e: unknown) => void = (e) => console.error(e);
export function setErrorReporter(fn: (e: unknown) => void) {
  reportError = fn;
}

// Saves still waiting for their debounce. A refresh coming from the backend
// while edits are pending is deferred so it can never overwrite them.
const pendingSaves = new Set<string>();
let refreshQueued = false;

export function scheduleSave(key: string, ms: number, save: () => Promise<unknown> | undefined) {
  pendingSaves.add(key);
  debounce(key, ms, () => {
    Promise.resolve(save())
      .catch((e) => reportError(e))
      .finally(() => {
        pendingSaves.delete(key);
        if (pendingSaves.size === 0 && refreshQueued) {
          refreshQueued = false;
          refreshData();
        }
      });
  });
}

/** Updates the active profile locally and saves it shortly after. */
export function updateProfile(fn: (p: Profile) => Profile) {
  let updated: Profile | null = null;
  patchData((d) => ({
    ...d,
    profiles: d.profiles.map((p) => {
      if (p.id !== d.activeProfile) return p;
      updated = fn(p);
      return updated;
    }),
  }));
  const profileId = getState().data?.activeProfile;
  scheduleSave(`profile:${profileId}`, 250, () => {
    const p = getState().data?.profiles.find((x) => x.id === profileId);
    return p ? api.saveProfile(p) : undefined;
  });
}

export function updateSettings(patch: Partial<Settings>) {
  patchData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  scheduleSave("settings", 200, () => {
    const s = getState().data?.settings;
    return s ? api.updateSettings(s) : undefined;
  });
}

export function replaceInData<K extends "macros" | "templates" | "schedules" | "watchers">(
  key: K,
  item: AppData[K][number],
) {
  patchData((d) => {
    const list = d[key] as AppData[K][number][];
    const exists = list.some((x) => x.id === item.id);
    return {
      ...d,
      [key]: exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item],
    } as AppData;
  });
}

export function removeFromData(key: "macros" | "templates" | "schedules" | "watchers", id: string) {
  patchData((d) => ({ ...d, [key]: (d[key] as { id: string }[]).filter((x) => x.id !== id) }) as AppData);
}

export async function refreshData() {
  if (pendingSaves.size > 0) {
    refreshQueued = true;
    return;
  }
  try {
    const data = await api.getState();
    setState({ data });
  } catch (e) {
    reportError(e);
  }
}

// ---------------------------------------------------------------------------
// Capture sessions (hotkey / key / screen point)
// ---------------------------------------------------------------------------

let captureCallback: ((r: CaptureResult) => void) | null = null;

export async function startCapture(mode: CaptureMode, cb: (r: CaptureResult) => void) {
  if (captureCallback) captureCallback({ type: "cancelled" });
  captureCallback = cb;
  setState({ capture: mode });
  try {
    await api.startCapture(mode);
  } catch (e) {
    captureCallback = null;
    setState({ capture: null });
    reportError(e);
  }
}

export function cancelCapture() {
  api.cancelCapture().catch(() => {});
}

// ---------------------------------------------------------------------------
// Recording results for the Macro Studio
// ---------------------------------------------------------------------------

type RecordingListener = (steps: MacroStep[]) => void;
let recordingListener: RecordingListener | null = null;
export function onRecordedSteps(fn: RecordingListener | null) {
  recordingListener = fn;
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

let booted = false;
export async function boot(onToast: (kind: string, message: string) => void) {
  if (booted) return;
  booted = true;
  const label = windowLabel();

  await on<TaskInfo[]>("tasks", (tasks) => setState({ tasks }));
  await on<HistoryEntry>("history", (h) =>
    setState((s) => ({ history: [...s.history.slice(-1999), h] })),
  );
  await on("history-cleared", () => setState({ history: [] }));
  await on<{ origin: string }>("data-changed", (p) => {
    if (p.origin !== label) refreshData();
  });
  await on<{ active: boolean; events: number; steps?: MacroStep[] }>("recording", (r) => {
    setState({ recording: { active: r.active, events: r.events } });
    if (!r.active && r.steps && recordingListener) recordingListener(r.steps);
  });
  await on<{ mode: CaptureMode; result: CaptureResult }>("capture", (c) => {
    const cb = captureCallback;
    captureCallback = null;
    setState({ capture: null });
    cb?.(c.result);
  });
  await on<{ kind: string; message: string }>("toast", (t) => onToast(t.kind, t.message));
  await on<string>("macro-recorded", (id) => {
    if (label === "main") setState({ studioMacroId: id });
  });
  await on("emergency", () => setState({ capture: null }));

  try {
    // The webview can load before the backend finished its setup; in that
    // case commands answer "state not managed". Retry for a few seconds.
    let b!: Awaited<ReturnType<typeof api.bootstrap>>;
    for (let attempt = 0; ; attempt++) {
      try {
        b = await api.bootstrap();
        break;
      } catch (e) {
        if (attempt >= 80 || !errorCode(e).includes("not managed")) throw e;
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    setState({
      ready: true,
      data: b.data,
      tasks: b.tasks,
      history: b.history,
      recording: { active: b.recording, events: 0 },
      quickPanelVisible: b.quickPanelVisible,
      version: b.version,
      dataDir: b.dataDir,
    });
  } catch (e) {
    setState({ bootError: errorCode(e) });
  }
}
