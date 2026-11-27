import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LuX } from "react-icons/lu";
import { cx } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Button } from "./Button";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function Modal({ open, onClose, title, description, children, footer, width = 480 }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div className="absolute inset-0 bg-black/45" onMouseDown={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ width }}
            className="relative flex max-h-full flex-col overflow-hidden rounded-xl border border-line-2 bg-panel shadow-2xl shadow-black/40"
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 pt-4.5 pb-4">
              <div>
                <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
                {description && <p className="mt-1 text-[12.5px] leading-relaxed text-fg-3">{description}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="-mt-0.5 -mr-1.5 inline-flex size-7 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-hover hover:text-fg"
              >
                <LuX className="size-4" />
              </button>
            </div>
            {children && <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>}
            {footer && <div className="flex justify-end gap-2 border-t border-line bg-panel-2/40 px-5 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

let openConfirm: ((o: ConfirmOptions) => Promise<boolean>) | null = null;

/** Promise based confirmation: `if (await confirm({...})) ...` */
export function confirm(o: ConfirmOptions): Promise<boolean> {
  return openConfirm ? openConfirm(o) : Promise.resolve(window.confirm(o.title));
}

export function ConfirmHost() {
  const t = useT();
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  useEffect(() => {
    openConfirm = (o) => new Promise((resolve) => setState({ ...o, resolve }));
    return () => {
      openConfirm = null;
    };
  }, []);

  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };

  return (
    <Modal
      open={!!state}
      onClose={() => close(false)}
      title={state?.title ?? ""}
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant={state?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
            {state?.confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      {state?.message && <div className={cx("text-[13px] leading-relaxed text-fg-2")}>{state.message}</div>}
    </Modal>
  );
}
