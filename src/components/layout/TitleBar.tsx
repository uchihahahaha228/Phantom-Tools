import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { LuCircleStop, LuCopy, LuMinus, LuSquare, LuX } from "react-icons/lu";
import { fmtClock, fmtNumber, cx } from "../../lib/format";
import { useLang, useT } from "../../lib/i18n";
import { api, currentWindow } from "../../lib/ipc";
import { hotkeyParts } from "../../lib/keys";
import { useApp } from "../../lib/store";
import { KIND_ICON } from "../../pages/shared";
import { Button } from "../ui/Button";
import { KeyCombo, LiveDot } from "../ui/Misc";
import { LogoMark, Wordmark } from "./Logo";

function useNow(active: boolean, ms = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
  return now;
}

function ActivityPill() {
  const t = useT();
  const lang = useLang();
  const tasks = useApp((s) => s.tasks);
  const recording = useApp((s) => s.recording);
  const emergency = useApp((s) => s.data?.settings.emergencyHotkey ?? null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const now = useNow(open && tasks.length > 0);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (tasks.length === 0) setOpen(false);
  }, [tasks.length]);

  if (recording.active) {
    return (
      <div className="mr-2 flex h-7 items-center gap-2 rounded-full border border-danger/30 bg-danger/10 pr-1 pl-2.5 text-[12px] text-danger">
        <span className="nx-pulse size-2 rounded-full bg-danger" />
        <span className="tabular">{t("titlebar.recording", { n: recording.events })}</span>
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <div className="pointer-events-none mr-3 hidden items-center gap-2 text-[12px] text-fg-3 lg:flex">
        <span>{t("titlebar.emergency")}</span>
        <KeyCombo parts={hotkeyParts(emergency)} />
      </div>
    );
  }

  return (
    <div ref={ref} className="relative mr-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-7 items-center gap-2 rounded-full border border-success/25 bg-success/10 px-2.5 text-[12px] font-medium text-success transition-colors hover:bg-success/15"
      >
        <LiveDot active />
        {t("titlebar.active", { n: tasks.length })}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute top-9 right-0 z-[70] w-[330px] origin-top-right rounded-xl border border-line-2 bg-panel p-1.5 shadow-2xl shadow-black/40"
          >
            <div className="px-2.5 pt-1.5 pb-2 text-[11px] font-semibold tracking-wider text-fg-3 uppercase">
              {t("titlebar.running")}
            </div>
            {tasks.map((task) => {
              const Icon = KIND_ICON[task.kind];
              return (
                <div key={task.id} className="flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-hover">
                  <Icon className="size-4 shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] text-fg">{task.name}</div>
                    <div className="text-[11.5px] text-fg-3 tabular">
                      {fmtClock(now - task.startedAt)} · {fmtNumber(lang, task.actions)} {t("common.actions")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => api.stopTask(task.id)}
                    className="inline-flex h-6 items-center rounded-md px-2 text-[12px] text-fg-2 hover:bg-danger/12 hover:text-danger"
                  >
                    {t("common.stop")}
                  </button>
                </div>
              );
            })}
            <div className="mt-1 border-t border-line px-1 pt-1.5">
              <Button variant="danger" size="sm" icon={LuCircleStop} className="w-full" onClick={() => api.stopAll()}>
                {t("titlebar.stopAll")}
                <KeyCombo parts={hotkeyParts(emergency)} className="ml-auto" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function WindowButton({ onClick, children, danger, label }: { onClick: () => void; children: React.ReactNode; danger?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cx(
        "inline-flex h-full w-[46px] items-center justify-center text-fg-2 transition-colors duration-150",
        danger ? "hover:bg-[#e5484d] hover:text-white" : "hover:bg-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

export function TitleBar() {
  const t = useT();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = currentWindow();
    win.isMaximized().then(setMaximized).catch(() => {});
    const un = win.onResized(() => {
      win.isMaximized().then(setMaximized).catch(() => {});
    });
    return () => {
      un.then((f: () => void) => f());
    };
  }, []);

  return (
    <div data-tauri-drag-region className="flex h-11 shrink-0 items-center border-b border-line bg-titlebar pl-4">
      <div className="pointer-events-none flex items-center gap-2.5">
        <LogoMark />
        <Wordmark />
        <span className="text-[13px] text-fg-3">Automation Suite</span>
      </div>
      <div data-tauri-drag-region className="h-full flex-1" />
      <ActivityPill />
      <div className="flex h-full">
        <WindowButton label={t("window.minimize")} onClick={() => currentWindow().minimize()}>
          <LuMinus className="size-4" />
        </WindowButton>
        <WindowButton label={t("window.maximize")} onClick={() => currentWindow().toggleMaximize()}>
          {maximized ? <LuCopy className="size-3.5 -scale-x-100" /> : <LuSquare className="size-3.5" />}
        </WindowButton>
        <WindowButton label={t("window.close")} danger onClick={() => currentWindow().close()}>
          <LuX className="size-4" />
        </WindowButton>
      </div>
    </div>
  );
}
