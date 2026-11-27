import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { LuCirclePlay, LuCircleStop } from "react-icons/lu";
import { fmtClock, fmtNumber } from "../../lib/format";
import { useLang, useT } from "../../lib/i18n";
import { hotkeyParts } from "../../lib/keys";
import { useApp } from "../../lib/store";
import type { Hotkey, TaskTarget } from "../../lib/types";
import { runningTask, toggleFromUi } from "../../pages/shared";
import { Button } from "./Button";
import { KeyCombo, LiveDot } from "./Misc";

export function RunButton({ target, hotkey, disabled }: { target: TaskTarget; hotkey?: Hotkey | null; disabled?: boolean }) {
  const t = useT();
  const running = useApp((s) => !!runningTask(s.tasks, target));
  return (
    <Button
      size="lg"
      variant={running ? "danger" : "primary"}
      icon={running ? LuCircleStop : LuCirclePlay}
      disabled={disabled && !running}
      onClick={() => toggleFromUi(target, t)}
      className="min-w-[132px]"
    >
      {running ? t("common.stop") : t("common.start")}
      {hotkey && (
        <span className="ml-1 opacity-80">
          <KeyCombo parts={hotkeyParts(hotkey)} className="[&_kbd]:border-current/25 [&_kbd]:bg-black/10 [&_kbd]:text-current" />
        </span>
      )}
    </Button>
  );
}

/** Live counters for a running target (elapsed, actions, actual rate). */
export function LiveStrip({ target, unit }: { target: TaskTarget; unit: string }) {
  const t = useT();
  const lang = useLang();
  const task = useApp((s) => runningTask(s.tasks, target));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!task) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [task]);

  const elapsed = task ? Math.max(0, now - task.startedAt) : 0;
  const rate = task && elapsed > 500 ? task.actions / (elapsed / 1000) : 0;

  return (
    <AnimatePresence initial={false}>
      {task && (
        <motion.div
          initial={{ opacity: 0, height: 0, marginBottom: 0 }}
          animate={{ opacity: 1, height: "auto", marginBottom: 14 }}
          exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          <div className="flex items-center gap-8 rounded-xl border border-success/25 bg-success/[0.06] px-5 py-3.5">
            <div className="flex items-center gap-2.5 text-[13px] font-medium text-success">
              <LiveDot active />
              {t("common.running")}
            </div>
            <div className="flex gap-8 text-[12px] text-fg-3">
              <span>
                {t("live.elapsed")} <b className="ml-1.5 font-semibold text-fg tabular">{fmtClock(elapsed)}</b>
              </span>
              <span>
                {unit} <b className="ml-1.5 font-semibold text-fg tabular">{fmtNumber(lang, task.actions)}</b>
              </span>
              <span>
                {t("live.rate")} <b className="ml-1.5 font-semibold text-fg tabular">{fmtNumber(lang, rate, 1)}/s</b>
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
