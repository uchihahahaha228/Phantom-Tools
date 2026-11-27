import type { Settings } from "./types";

export const ACCENTS = [
  { id: "lavender", color: "#9d8cf2" },
  { id: "blue", color: "#6f9cff" },
  { id: "teal", color: "#45c4b0" },
  { id: "green", color: "#6cc983" },
  { id: "amber", color: "#eeb05a" },
  { id: "rose", color: "#ef7f9c" },
  { id: "graphite", color: "#d4d4d8" },
];

function luminance(hex: string): number {
  const v = parseInt(hex.replace("#", ""), 16);
  const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function isHex(s: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(s);
}

export function resolvedTheme(theme: Settings["theme"]): "dark" | "light" {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return theme;
}

/** Applies theme class and accent variables on <html>. */
export function applyTheme(settings: Pick<Settings, "theme" | "accent">) {
  const root = document.documentElement;
  const mode = resolvedTheme(settings.theme);
  root.classList.toggle("dark", mode === "dark");
  root.classList.toggle("light", mode === "light");
  const accent = isHex(settings.accent) ? settings.accent : "#9d8cf2";
  root.style.setProperty("--c-accent", accent);
  root.style.setProperty("--c-accent-fg", luminance(accent) > 0.28 ? "#111113" : "#ffffff");
  root.style.colorScheme = mode;
}
