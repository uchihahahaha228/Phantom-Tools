import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Sidebar } from "./components/layout/Sidebar";
import { TitleBar } from "./components/layout/TitleBar";
import { ConfirmHost } from "./components/ui/Modal";
import { Toaster } from "./components/ui/Toaster";
import { errorText, translate, useT, type Lang } from "./lib/i18n";
import { api } from "./lib/ipc";
import { boot, setErrorReporter, toast, useApp, type Page } from "./lib/store";
import { applyTheme } from "./lib/theme";
import { Overview } from "./pages/Overview";
import { QuickPanel } from "./pages/QuickPanel";

const pages: Record<Page, ComponentType> = {
  overview: Overview,
  activity: lazy(() => import("./pages/Activity")),
  autoclicker: lazy(() => import("./pages/AutoClicker")),
  multiclicker: lazy(() => import("./pages/MultiClicker")),
  keypresser: lazy(() => import("./pages/KeyPresser")),
  autotyper: lazy(() => import("./pages/AutoTyper")),
  pixel: lazy(() => import("./pages/PixelDetection")),
  scheduler: lazy(() => import("./pages/Scheduler")),
  studio: lazy(() => import("./pages/MacroStudio")),
  library: lazy(() => import("./pages/MacroLibrary")),
  remapper: lazy(() => import("./pages/KeyRemapper")),
  profiles: lazy(() => import("./pages/Profiles")),
  cps: lazy(() => import("./pages/CpsTester")),
  settings: lazy(() => import("./pages/Settings")),
};

const isQuick = new URLSearchParams(window.location.search).get("view") === "quick";

function useBoot() {
  const t = useT();
  useEffect(() => {
    setErrorReporter((e) => toast("error", errorText(t, e)));
  }, [t]);
  useEffect(() => {
    boot((kind, message) => toast((["info", "success", "warning", "error"].includes(kind) ? kind : "info") as never, message));
  }, []);
}

function useThemeSync() {
  const theme = useApp((s) => s.data?.settings.theme);
  const accent = useApp((s) => s.data?.settings.accent);
  useEffect(() => {
    if (!theme || !accent) return;
    applyTheme({ theme, accent });
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const fn = () => applyTheme({ theme, accent });
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [theme, accent]);
}

function Shell() {
  const page = useApp((s) => s.page);
  const Current = pages[page];
  useEffect(() => {
    api.appReady().catch(() => {});
  }, []);
  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="relative min-w-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto w-full max-w-[1240px] px-8 pt-7 pb-10"
            >
              <Suspense fallback={null}>
                <Current />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  useBoot();
  useThemeSync();
  const ready = useApp((s) => s.ready);
  const bootError = useApp((s) => s.bootError);
  const reduceMotion = useApp((s) => s.data?.settings.reduceMotion ?? false);

  if (bootError) {
    const lang = (navigator.language.startsWith("es") ? "es" : "en") as Lang;
    return (
      <div className="flex h-full items-center justify-center p-10 text-center text-[13px] text-fg-2">
        {translate(lang, "err.boot")} ({bootError})
      </div>
    );
  }
  if (!ready) return <div className="h-full bg-bg" />;

  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
      {isQuick ? <QuickPanel /> : <Shell />}
      <Toaster />
      <ConfirmHost />
    </MotionConfig>
  );
}
