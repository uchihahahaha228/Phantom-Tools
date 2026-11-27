import { AnimatePresence, motion } from "motion/react";
import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  content: ReactNode;
  children: ReactElement;
  side?: "top" | "bottom" | "right";
  delay?: number;
}

/** Lightweight tooltip rendered in a portal, shown after a short hover. */
export function Tooltip({ content, children, side = "top", delay = 450 }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0, side });
  const timer = useRef<number | undefined>(undefined);
  const anchor = useRef<HTMLElement | null>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!content || !isValidElement(children)) return children;

  const show = (el: HTMLElement) => {
    anchor.current = el;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect();
      let s = side;
      if (s === "top" && r.top < 44) s = "bottom";
      if (s === "right") setPos({ x: r.right + 8, y: r.top + r.height / 2, side: s });
      else setPos({ x: r.left + r.width / 2, y: s === "top" ? r.top - 8 : r.bottom + 8, side: s });
      setOpen(true);
    }, delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  const props = children.props as Record<string, unknown>;
  const child = cloneElement(children as ReactElement<Record<string, unknown>>, {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      (props.onMouseEnter as ((e: unknown) => void) | undefined)?.(e);
      show(e.currentTarget);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      (props.onMouseLeave as ((e: unknown) => void) | undefined)?.(e);
      hide();
    },
    onMouseDown: (e: React.MouseEvent<HTMLElement>) => {
      (props.onMouseDown as ((e: unknown) => void) | undefined)?.(e);
      hide();
    },
  });

  const transform =
    pos.side === "top" ? "translate(-50%, -100%)" : pos.side === "bottom" ? "translate(-50%, 0)" : "translate(0, -50%)";

  return (
    <>
      {child}
      {createPortal(
        <AnimatePresence>
          {open && (
            <div className="pointer-events-none fixed z-[100]" style={{ left: pos.x, top: pos.y, transform }}>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="max-w-64 rounded-md border border-line-2 bg-panel-2 px-2 py-1 text-[12px] leading-snug whitespace-nowrap text-fg shadow-lg shadow-black/30"
              >
                {content}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
