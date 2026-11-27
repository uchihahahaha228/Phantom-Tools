import type { Lang } from "./i18n";
import type { MacroStep } from "./types";

export function fmtNumber(lang: Lang, n: number, digits = 0): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}

/** Human duration: 850 ms, 12.4 s, 3 min 20 s, 2 h 05 min */
export function fmtDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(Math.floor(s % 60)).padStart(2, "0")} s`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Compact total for stat cards: 4.8h, 26m, 40s */
export function fmtHoursCompact(ms: number): string {
  const s = ms / 1000;
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${(s / 3600).toFixed(s < 36000 ? 1 : 0)}h`;
}

export function fmtClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtDateTime(lang: Lang, ts: number): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ts));
}

export function fmtTime(lang: Lang, ts: number): string {
  return new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(new Date(ts));
}

export function fmtRelative(lang: Lang, ts: number, now = Date.now()): string {
  const diff = ts - now;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  return rtf.format(Math.round(diff / 86_400_000), "day");
}

/** Estimated duration of one pass of a macro (delays + key holds). */
export function macroDuration(steps: MacroStep[], speed = 1): number {
  let ms = 0;
  for (const s of steps) {
    if (!s.enabled) continue;
    if (s.type === "delay") ms += s.ms;
    else if (s.type === "keyTap") ms += s.holdMs;
    else if (s.type === "text") ms += s.text.length * 3;
  }
  return ms / (speed || 1);
}

export function uid(): string {
  return Date.now().toString(16) + Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0");
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
