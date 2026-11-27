import { useEffect, useState } from "react";
import { LuChevronDown, LuCrosshair, LuMouse, LuX } from "react-icons/lu";
import { cx } from "../../lib/format";
import { errorText, useT, type TFn } from "../../lib/i18n";
import { api, currentWindow } from "../../lib/ipc";
import { hotkeyParts, keyName, MOUSE_BUTTONS, MOUSE_LABEL } from "../../lib/keys";
import { cancelCapture, refreshData, startCapture, toast, useApp } from "../../lib/store";
import type { Binding, Hotkey, HotkeyOwner, InputKey, Point } from "../../lib/types";
import { Button } from "./Button";
import { Menu, KeyCombo } from "./Misc";
import { confirm } from "./Modal";
import { Tooltip } from "./Tooltip";

export function ownerLabel(t: TFn, b: Pick<Binding, "owner" | "name">): string {
  const k = b.owner.kind;
  if (k === "macro" || k === "template") return `${t(`owner.${k}`)} «${b.name}»`;
  return t(`owner.${k}`);
}

const fieldBase =
  "group relative inline-flex h-8.5 items-center gap-2 rounded-lg border bg-panel-2 pr-1.5 pl-3 text-[13px] transition-colors duration-150";

/** Global shortcut editor with live capture and conflict resolution. */
export function HotkeyInput({ owner, value, width = 220 }: { owner: HotkeyOwner; value: Hotkey | null; width?: number }) {
  const t = useT();
  const [capturing, setCapturing] = useState(false);
  const globalCapture = useApp((s) => s.capture);

  useEffect(() => {
    if (!globalCapture) setCapturing(false);
  }, [globalCapture]);

  const assign = async (hk: Hotkey | null) => {
    try {
      const conflict = await api.setHotkey(owner, hk, false);
      if (conflict && hk) {
        const ok = await confirm({
          title: t("hotkey.conflictTitle"),
          message: t("hotkey.conflictMsg", { combo: hotkeyParts(hk).join(" + "), owner: ownerLabel(t, conflict) }),
          confirmLabel: t("hotkey.reassign"),
        });
        if (!ok) return;
        await api.setHotkey(owner, hk, true);
        toast("success", t("hotkey.reassigned"));
      }
      await refreshData();
    } catch (e) {
      toast("error", errorText(t, e));
    }
  };

  const begin = () => {
    if (capturing) {
      cancelCapture();
      return;
    }
    setCapturing(true);
    startCapture("hotkey", (r) => {
      setCapturing(false);
      if (r.type === "hotkey") assign(r.hotkey);
    });
  };

  return (
    <div
      style={{ width }}
      className={cx(fieldBase, capturing ? "border-accent/80 bg-accent/8" : "border-line hover:border-line-2")}
    >
      <button type="button" onClick={begin} className="flex h-full min-w-0 flex-1 items-center text-left">
        {capturing ? (
          <span className="nx-pulse truncate text-accent">{t("hotkey.pressKeys")}</span>
        ) : value ? (
          <KeyCombo parts={hotkeyParts(value)} />
        ) : (
          <span className="truncate text-fg-3">{t("hotkey.none")}</span>
        )}
      </button>
      {!capturing && value && (
        <Tooltip content={t("hotkey.clear")}>
          <button
            type="button"
            onClick={() => assign(null)}
            className="inline-flex size-6 items-center justify-center rounded-md text-fg-3 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-hover hover:text-fg"
          >
            <LuX className="size-3.5" />
          </button>
        </Tooltip>
      )}
      {capturing && <span className="mr-1 text-[11px] text-fg-3">Esc</span>}
    </div>
  );
}

/** Single key / mouse button picker (keyboard capture + mouse button menu). */
export function KeyInput({
  value,
  onChange,
  excludeLeft,
  allowNone,
  noneLabel,
  width = 190,
}: {
  value: InputKey | null;
  onChange: (k: InputKey | null) => void;
  excludeLeft?: boolean;
  allowNone?: boolean;
  noneLabel?: string;
  width?: number;
}) {
  const t = useT();
  const [capturing, setCapturing] = useState(false);
  const globalCapture = useApp((s) => s.capture);
  useEffect(() => {
    if (!globalCapture) setCapturing(false);
  }, [globalCapture]);

  const begin = () => {
    if (capturing) return cancelCapture();
    setCapturing(true);
    startCapture("key", (r) => {
      setCapturing(false);
      if (r.type === "key") onChange(r.key);
    });
  };

  const buttons = MOUSE_BUTTONS.filter((b) => !(excludeLeft && b === "left"));
  const items = [
    ...buttons.map((b) => ({ label: MOUSE_LABEL[b], icon: LuMouse, onSelect: () => onChange({ kind: "mouse", button: b }) })),
    ...(allowNone ? [{ label: "", divider: true, onSelect: () => {} }, { label: noneLabel ?? t("key.none"), onSelect: () => onChange(null) }] : []),
  ];

  return (
    <div style={{ width }} className={cx(fieldBase, capturing ? "border-accent/80 bg-accent/8" : "border-line hover:border-line-2")}>
      <button type="button" onClick={begin} className="flex h-full min-w-0 flex-1 items-center text-left">
        {capturing ? (
          <span className="nx-pulse truncate text-accent">{t("key.press")}</span>
        ) : value ? (
          <span className="truncate font-medium text-fg">{keyName(value)}</span>
        ) : (
          <span className="truncate text-fg-3">{noneLabel ?? t("key.none")}</span>
        )}
      </button>
      <Menu
        items={items}
        trigger={(toggle) => (
          <Tooltip content={t("key.mouseButtons")}>
            <button
              type="button"
              onClick={toggle}
              className="inline-flex h-6 items-center gap-0.5 rounded-md px-1 text-fg-3 hover:bg-hover hover:text-fg"
            >
              <LuMouse className="size-3.5" />
              <LuChevronDown className="size-3" />
            </button>
          </Tooltip>
        )}
      />
    </div>
  );
}

/** Picks a screen coordinate (and its colour) with the next left click. */
export function PointPicker({
  onPick,
  label,
  size = "md",
  variant = "secondary",
}: {
  onPick: (p: Point & { color: string | null }) => void;
  label?: string;
  size?: "sm" | "md";
  variant?: "secondary" | "primary" | "ghost";
}) {
  const t = useT();
  const capture = useApp((s) => s.capture);
  const [mine, setMine] = useState(false);
  useEffect(() => {
    if (!capture) setMine(false);
  }, [capture]);

  const pick = async () => {
    if (mine) return cancelCapture();
    setMine(true);
    const win = currentWindow();
    toast("info", t("pick.hint"), 3000);
    await new Promise((r) => setTimeout(r, 120));
    win.minimize().catch(() => {});
    startCapture("point", (r) => {
      setMine(false);
      api.showMainWindow().catch(() => {});
      if (r.type === "point") onPick({ x: r.x, y: r.y, color: r.color });
    });
  };

  return (
    <Button variant={variant} size={size} icon={LuCrosshair} onClick={pick} className={cx(mine && "text-accent")}>
      {mine ? t("pick.waiting") : (label ?? t("pick.pick"))}
    </Button>
  );
}

/** Small helper for errors in async handlers. */
export function useErrorToast() {
  const t = useT();
  return (e: unknown) => toast("error", errorText(t, e));
}
