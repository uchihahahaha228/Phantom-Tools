import type { IconType } from "react-icons";
import {
  LuArrowDownToLine,
  LuArrowDownUp,
  LuArrowUpFromLine,
  LuHourglass,
  LuKeyboard,
  LuMouse,
  LuMousePointerClick,
  LuMove,
  LuType,
} from "react-icons/lu";
import type { TFn } from "../lib/i18n";
import { keyName, modNames } from "../lib/keys";
import type { MacroAction, MacroActionType, MacroStep, MouseButton } from "../lib/types";
import { uid } from "../lib/format";

export const STEP_ICON: Record<MacroActionType, IconType> = {
  keyTap: LuKeyboard,
  keyDown: LuArrowDownToLine,
  keyUp: LuArrowUpFromLine,
  click: LuMousePointerClick,
  mouseDown: LuMouse,
  mouseUp: LuMouse,
  move: LuMove,
  scroll: LuArrowDownUp,
  delay: LuHourglass,
  text: LuType,
};

export const ADDABLE: MacroActionType[] = ["keyTap", "keyDown", "keyUp", "click", "mouseDown", "mouseUp", "move", "scroll", "delay", "text"];

export function newAction(type: MacroActionType): MacroAction {
  const key = { kind: "key" as const, vk: 0x41 };
  switch (type) {
    case "keyTap":
      return { type, key, mods: 0, holdMs: 30 };
    case "keyDown":
    case "keyUp":
      return { type, key };
    case "click":
      return { type, button: "left", pos: null, double: false };
    case "mouseDown":
    case "mouseUp":
      return { type, button: "left", pos: null };
    case "move":
      return { type, x: 0, y: 0 };
    case "scroll":
      return { type, amount: -3, horizontal: false };
    case "delay":
      return { type, ms: 250 };
    case "text":
      return { type, text: "" };
  }
}

export function newStep(type: MacroActionType): MacroStep {
  return { id: uid(), enabled: true, ...newAction(type) } as MacroStep;
}

const btn = (t: TFn, b: MouseButton) => t(`mouse.${b}`).toLowerCase();

export function describe(t: TFn, s: MacroAction): string {
  switch (s.type) {
    case "keyTap":
      return t("step.keyTapD", { key: [...modNames(s.mods), keyName(s.key)].join(" + ") });
    case "keyDown":
      return t("step.keyDownD", { key: keyName(s.key) });
    case "keyUp":
      return t("step.keyUpD", { key: keyName(s.key) });
    case "click": {
      const base = t(s.double ? "step.doubleClickD" : "step.clickD", { button: btn(t, s.button) });
      return s.pos ? `${base} ${t("step.at", { x: s.pos.x, y: s.pos.y })}` : base;
    }
    case "mouseDown":
    case "mouseUp": {
      const base = t(s.type === "mouseDown" ? "step.mouseDownD" : "step.mouseUpD", { button: btn(t, s.button) });
      return s.pos ? `${base} ${t("step.at", { x: s.pos.x, y: s.pos.y })}` : base;
    }
    case "move":
      return t("step.moveD", { x: s.x, y: s.y });
    case "scroll": {
      const dir = s.horizontal ? (s.amount > 0 ? t("step.right") : t("step.left")) : s.amount > 0 ? t("step.up") : t("step.down");
      return t("step.scrollD", { n: Math.abs(s.amount), dir });
    }
    case "delay":
      return t("step.delayD", { ms: s.ms });
    case "text":
      return t("step.textD", { text: s.text.length > 42 ? `${s.text.slice(0, 42)}…` : s.text || "…" });
  }
}

export function stepDuration(s: MacroStep): number {
  if (!s.enabled) return 0;
  if (s.type === "delay") return s.ms;
  if (s.type === "keyTap") return s.holdMs;
  if (s.type === "text") return s.text.length * 3;
  return 0;
}
