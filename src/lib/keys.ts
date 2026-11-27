import { MOD_ALT, MOD_CTRL, MOD_SHIFT, MOD_WIN, type Hotkey, type InputKey, type MouseButton } from "./types";

const NAMES: Record<number, string> = {
  0x08: "Backspace", 0x09: "Tab", 0x0d: "Enter", 0x10: "Shift", 0x11: "Ctrl", 0x12: "Alt",
  0x13: "Pause", 0x14: "Caps Lock", 0x1b: "Esc", 0x20: "Space", 0x21: "Page Up", 0x22: "Page Down",
  0x23: "End", 0x24: "Home", 0x25: "←", 0x26: "↑", 0x27: "→", 0x28: "↓", 0x2c: "Print Screen",
  0x2d: "Insert", 0x2e: "Delete", 0x5b: "Win", 0x5c: "Win (R)", 0x5d: "Menu",
  0x60: "Num 0", 0x61: "Num 1", 0x62: "Num 2", 0x63: "Num 3", 0x64: "Num 4", 0x65: "Num 5",
  0x66: "Num 6", 0x67: "Num 7", 0x68: "Num 8", 0x69: "Num 9", 0x6a: "Num *", 0x6b: "Num +",
  0x6d: "Num -", 0x6e: "Num .", 0x6f: "Num /", 0x90: "Num Lock", 0x91: "Scroll Lock",
  0xa0: "Shift (L)", 0xa1: "Shift (R)", 0xa2: "Ctrl (L)", 0xa3: "Ctrl (R)", 0xa4: "Alt (L)", 0xa5: "Alt Gr",
  0xa6: "Browser Back", 0xa7: "Browser Forward", 0xad: "Mute", 0xae: "Volume Down", 0xaf: "Volume Up",
  0xb0: "Next Track", 0xb1: "Previous Track", 0xb2: "Stop Media", 0xb3: "Play / Pause",
  0xba: ";", 0xbb: "=", 0xbc: ",", 0xbd: "-", 0xbe: ".", 0xbf: "/", 0xc0: "`",
  0xdb: "[", 0xdc: "\\", 0xdd: "]", 0xde: "'", 0xe2: "<",
};

export const MOUSE_LABEL: Record<MouseButton, string> = {
  left: "Mouse L",
  right: "Mouse R",
  middle: "Mouse 3",
  x1: "Mouse 4",
  x2: "Mouse 5",
};

export function vkName(vk: number): string {
  if (NAMES[vk]) return NAMES[vk];
  if ((vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5a)) return String.fromCharCode(vk);
  if (vk >= 0x70 && vk <= 0x87) return `F${vk - 0x6f}`;
  return `VK ${vk.toString(16).toUpperCase().padStart(2, "0")}`;
}

export function keyName(k: InputKey | null | undefined): string {
  if (!k) return "";
  return k.kind === "key" ? vkName(k.vk) : MOUSE_LABEL[k.button];
}

export function modNames(mods: number): string[] {
  const out: string[] = [];
  if (mods & MOD_CTRL) out.push("Ctrl");
  if (mods & MOD_ALT) out.push("Alt");
  if (mods & MOD_SHIFT) out.push("Shift");
  if (mods & MOD_WIN) out.push("Win");
  return out;
}

export function hotkeyParts(h: Hotkey | null | undefined): string[] {
  if (!h) return [];
  return [...modNames(h.mods), keyName(h.key)];
}

export function hotkeyLabel(h: Hotkey | null | undefined): string {
  return hotkeyParts(h).join(" + ");
}

export function sameKey(a: InputKey | null, b: InputKey | null): boolean {
  if (!a || !b) return a === b;
  if (a.kind === "key" && b.kind === "key") return a.vk === b.vk;
  if (a.kind === "mouse" && b.kind === "mouse") return a.button === b.button;
  return false;
}

/** Common keys offered in pickers (besides capturing from the keyboard). */
export const MOUSE_BUTTONS: MouseButton[] = ["left", "right", "middle", "x1", "x2"];
