// Mirrors src-tauri/src/models.rs (camelCase JSON).

export type MouseButton = "left" | "right" | "middle" | "x1" | "x2";
export type InputKey = { kind: "key"; vk: number } | { kind: "mouse"; button: MouseButton };
export type Hotkey = { mods: number; key: InputKey };
export type Point = { x: number; y: number };

export const MOD_CTRL = 1;
export const MOD_ALT = 2;
export const MOD_SHIFT = 4;
export const MOD_WIN = 8;

export type ClickType = "single" | "double";
export type Activation = "toggle" | "hold";
export type StopMode = "infinite" | "count" | "duration";
export type TimingMode = "cps" | "interval";
export type LocationMode = "cursor" | "fixed";

export interface AutoClickerConfig {
  button: MouseButton;
  clickType: ClickType;
  timing: TimingMode;
  cps: number;
  intervalMs: number;
  jitterPct: number;
  holdMs: number;
  location: LocationMode;
  points: Point[];
  stop: StopMode;
  stopCount: number;
  stopSecs: number;
  activation: Activation;
  hotkey: Hotkey | null;
}

export interface ClickPoint {
  id: string;
  x: number;
  y: number;
  button: MouseButton;
  clickType: ClickType;
  delayMs: number;
}

export interface MultiClickerConfig {
  points: ClickPoint[];
  loops: number;
  loopDelayMs: number;
  restoreCursor: boolean;
  hotkey: Hotkey | null;
}

export interface KeyPresserConfig {
  key: InputKey | null;
  mods: number;
  intervalMs: number;
  holdMs: number;
  jitterPct: number;
  stop: StopMode;
  stopCount: number;
  stopSecs: number;
  activation: Activation;
  hotkey: Hotkey | null;
}

export interface Remap {
  id: string;
  from: InputKey | null;
  to: InputKey | null;
  enabled: boolean;
}

export interface Profile {
  id: string;
  name: string;
  process: string | null;
  autoclicker: AutoClickerConfig;
  multiclicker: MultiClickerConfig;
  keypresser: KeyPresserConfig;
  remap: { enabled: boolean; mappings: Remap[] };
  createdAt: number;
  updatedAt: number;
}

export type MacroAction =
  | { type: "keyTap"; key: InputKey; mods: number; holdMs: number }
  | { type: "keyDown"; key: InputKey }
  | { type: "keyUp"; key: InputKey }
  | { type: "click"; button: MouseButton; pos: Point | null; double: boolean }
  | { type: "mouseDown"; button: MouseButton; pos: Point | null }
  | { type: "mouseUp"; button: MouseButton; pos: Point | null }
  | { type: "move"; x: number; y: number }
  | { type: "scroll"; amount: number; horizontal: boolean }
  | { type: "delay"; ms: number }
  | { type: "text"; text: string };

export type MacroActionType = MacroAction["type"];
export type MacroStep = MacroAction & { id: string; enabled: boolean };

export interface Macro {
  id: string;
  name: string;
  category: string;
  favorite: boolean;
  steps: MacroStep[];
  loops: number;
  loopDelayMs: number;
  speed: number;
  hotkey: Hotkey | null;
  createdAt: number;
  updatedAt: number;
  lastRun: number | null;
  runCount: number;
}

export interface Template {
  id: string;
  name: string;
  category: string;
  text: string;
  hotkey: Hotkey | null;
  charDelayMs: number;
  startDelayMs: number;
  pressEnter: boolean;
  repeat: number;
  repeatDelayMs: number;
  createdAt: number;
  updatedAt: number;
}

export type TaskTarget =
  | { kind: "autoClicker" }
  | { kind: "multiClicker" }
  | { kind: "keyPresser" }
  | { kind: "macro"; id: string }
  | { kind: "template"; id: string }
  | { kind: "pixel"; id: string };

export type TaskKind = "autoClicker" | "multiClicker" | "keyPresser" | "autoTyper" | "macro" | "pixel";
export type Trigger = "manual" | "hotkey" | "schedule" | "pixel" | "quick" | "tray";
export type Outcome = "completed" | "stopped" | "failed";

export interface TaskInfo {
  id: number;
  kind: TaskKind;
  target: TaskTarget;
  name: string;
  trigger: Trigger;
  startedAt: number;
  actions: number;
}

export interface HistoryEntry {
  id: string;
  kind: TaskKind;
  name: string;
  trigger: Trigger;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  actions: number;
  outcome: Outcome;
  error: string | null;
}

export type ScheduleTrigger =
  | { type: "once"; at: number }
  | { type: "daily"; time: string; days: number[] }
  | { type: "interval"; minutes: number };

export interface Schedule {
  id: string;
  name: string;
  enabled: boolean;
  target: TaskTarget;
  trigger: ScheduleTrigger;
  stopAfterSecs: number;
  lastRun: number | null;
  nextRun: number | null;
  createdAt: number;
}

export type PixelAction =
  | { type: "runMacro"; id: string }
  | { type: "typeTemplate"; id: string }
  | { type: "click"; button: MouseButton }
  | { type: "pressKey"; key: InputKey; mods: number }
  | { type: "notify" };

export interface PixelWatcher {
  id: string;
  name: string;
  enabled: boolean;
  x: number;
  y: number;
  color: string;
  tolerance: number;
  intervalMs: number;
  action: PixelAction;
  rearm: boolean;
  cooldownMs: number;
  createdAt: number;
}

export interface PixelStatus {
  color: string | null;
  matched: boolean;
  lastFired: number | null;
  firedCount: number;
}

export interface CpsResult {
  id: string;
  at: number;
  durationS: number;
  clicks: number;
  avg: number;
  max: number;
  consistency: number;
}

export interface Settings {
  language: "es" | "en";
  theme: "dark" | "light" | "system";
  accent: string;
  minimizeToTray: boolean;
  startMinimized: boolean;
  minimizeOnRun: boolean;
  notifications: boolean;
  emergencyHotkey: Hotkey | null;
  recordHotkey: Hotkey | null;
  quickPanelHotkey: Hotkey | null;
  quickPanel: boolean;
  autoSwitchProfiles: boolean;
  reduceMotion: boolean;
  recordMouseMoves: boolean;
}

export interface AppData {
  version: number;
  settings: Settings;
  profiles: Profile[];
  activeProfile: string;
  defaultProfile: string;
  macros: Macro[];
  templates: Template[];
  schedules: Schedule[];
  watchers: PixelWatcher[];
  cpsResults: CpsResult[];
}

export type HotkeyOwner =
  | { kind: "emergencyStop" }
  | { kind: "recordMacro" }
  | { kind: "quickPanel" }
  | { kind: "autoClicker" }
  | { kind: "multiClicker" }
  | { kind: "keyPresser" }
  | { kind: "macro"; id: string }
  | { kind: "template"; id: string };

export interface Binding {
  owner: HotkeyOwner;
  name: string;
  hotkey: Hotkey;
}

export interface WindowInfo {
  process: string;
  title: string;
}

export interface Bootstrap {
  data: AppData;
  tasks: TaskInfo[];
  history: HistoryEntry[];
  recording: boolean;
  quickPanelVisible: boolean;
  version: string;
  dataDir: string;
}

export type CaptureMode = "hotkey" | "key" | "point";
export type CaptureResult =
  | { type: "hotkey"; hotkey: Hotkey }
  | { type: "key"; key: InputKey }
  | { type: "point"; x: number; y: number; color: string | null }
  | { type: "cancelled" };
