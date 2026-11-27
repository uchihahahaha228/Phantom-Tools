import { AnimatePresence, motion } from "motion/react";
import { LuCircleAlert, LuCircleCheck, LuInfo, LuTriangleAlert, LuX } from "react-icons/lu";
import { cx } from "../../lib/format";
import { dismissToast, useApp } from "../../lib/store";

const ICONS = {
  info: { icon: LuInfo, cls: "text-accent" },
  success: { icon: LuCircleCheck, cls: "text-success" },
  warning: { icon: LuTriangleAlert, cls: "text-warning" },
  error: { icon: LuCircleAlert, cls: "text-danger" },
};

export function Toaster() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-[95] flex w-[340px] flex-col items-end gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const { icon: Icon, cls } = ICONS[t.kind];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-line-2 bg-panel px-3.5 py-3 shadow-xl shadow-black/30"
            >
              <Icon className={cx("mt-px size-4 shrink-0", cls)} />
              <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-fg">{t.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="-mt-0.5 -mr-1 inline-flex size-5 items-center justify-center rounded text-fg-3 hover:bg-hover hover:text-fg"
              >
                <LuX className="size-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
