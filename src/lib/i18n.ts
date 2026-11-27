import { useCallback } from "react";
import { useApp } from "./store";
import { en, es } from "./locales";

export type Lang = "es" | "en";
const dicts: Record<Lang, Record<string, string>> = { es, en };

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let s = dicts[lang]?.[key] ?? dicts.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

export function useLang(): Lang {
  return useApp((s) => (s.data?.settings.language ?? "es") as Lang);
}

export type TFn = (key: string, params?: Record<string, string | number>) => string;

export function useT(): TFn {
  const lang = useLang();
  return useCallback((key: string, params?: Record<string, string | number>) => translate(lang, key, params), [lang]);
}

/** Maps backend error strings to readable messages. */
export function errorText(t: TFn, e: unknown): string {
  const raw = typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
  const code = raw.split(":")[0];
  const key = `err.${code}`;
  const msg = t(key);
  if (msg !== key) return msg;
  return t("err.generic", { detail: raw });
}
