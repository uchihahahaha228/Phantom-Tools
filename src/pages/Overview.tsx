import { useMemo, useState } from "react";
import {
  LuActivity,
  LuArrowRight,
  LuCircleCheck,
  LuCircleStop,
  LuCirclePlay,
  LuClock,
  LuHistory,
  LuStar,
  LuWorkflow,
  LuZap,
} from "react-icons/lu";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { AreaChart } from "../components/ui/Chart";
import { Badge, EmptyState, KeyCombo, PageHeader } from "../components/ui/Misc";
import { Segmented } from "../components/ui/Segmented";
import { cx, fmtDuration, fmtHoursCompact, fmtNumber, fmtRelative } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { hotkeyParts } from "../lib/keys";
import { navigate, useApp, useData, useProfile } from "../lib/store";
import type { Hotkey, TaskTarget } from "../lib/types";
import { KIND_ICON, runningTask, toggleFromUi } from "./shared";

function StatCard({ label, value, icon: Icon, live }: { label: string; value: string; icon: typeof LuZap; live?: boolean }) {
  return (
    <Card className="flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between">
        <span className="text-[13px] text-fg-2">{label}</span>
        <Icon className={cx("size-4", live ? "text-success" : "text-accent")} />
      </div>
      <span className="text-[24px] leading-none font-semibold tracking-[-0.02em] text-fg tabular">{value}</span>
    </Card>
  );
}

function dayKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function ActivityChart() {
  const t = useT();
  const lang = useLang();
  const history = useApp((s) => s.history);
  const [range, setRange] = useState<"7" | "30">("7");

  const data = useMemo(() => {
    const days = Number(range);
    const counts = new Map<string, number>();
    for (const h of history) counts.set(dayKey(h.startedAt), (counts.get(dayKey(h.startedAt)) ?? 0) + 1);
    const out = [];
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      const label =
        days === 7
          ? new Intl.DateTimeFormat(lang, { weekday: "short" }).format(d)
          : new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" }).format(d);
      out.push({
        label: label.replace(".", ""),
        value: counts.get(dayKey(d.getTime())) ?? 0,
        tooltip: new Intl.DateTimeFormat(lang, { weekday: "long", day: "numeric", month: "short" }).format(d),
      });
    }
    return out;
  }, [history, range, lang]);

  const total = data.reduce((a, b) => a + b.value, 0);

  return (
    <Card>
      <CardHeader
        title={t("overview.activity")}
        description={t("overview.activityDesc", { n: fmtNumber(lang, total) })}
        action={
          <Segmented
            size="sm"
            value={range}
            onChange={setRange}
            options={[
              { value: "7", label: t("overview.days7") },
              { value: "30", label: t("overview.days30") },
            ]}
          />
        }
      />
      <AreaChart data={data} height={190} labelEvery={range === "7" ? 1 : 5} />
    </Card>
  );
}

function QuickTile({
  target,
  title,
  subtitle,
  hotkey,
  icon: Icon,
}: {
  target: TaskTarget;
  title: string;
  subtitle: string;
  hotkey: Hotkey | null;
  icon: typeof LuZap;
}) {
  const t = useT();
  const running = useApp((s) => !!runningTask(s.tasks, target));
  return (
    <div
      className={cx(
        "flex items-center gap-3 rounded-lg border px-3.5 py-3 transition-colors duration-200",
        running ? "border-success/30 bg-success/[0.06]" : "border-line bg-panel-2/50",
      )}
    >
      <div
        className={cx(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-lg",
          running ? "bg-success/15 text-success" : "bg-accent/12 text-accent",
        )}
      >
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-fg">{title}</div>
        <div className="truncate text-[12px] text-fg-3">{running ? t("common.running") : subtitle}</div>
      </div>
      {hotkey && <KeyCombo parts={hotkeyParts(hotkey)} className="hidden xl:inline-flex" />}
      <Button
        size="sm"
        variant={running ? "danger" : "secondary"}
        icon={running ? LuCircleStop : LuCirclePlay}
        onClick={() => toggleFromUi(target, t)}
      >
        {running ? t("common.stop") : t("common.start")}
      </Button>
    </div>
  );
}

export function Overview() {
  const t = useT();
  const lang = useLang();
  const data = useData();
  const profile = useProfile();
  const history = useApp((s) => s.history);
  const tasks = useApp((s) => s.tasks);

  const automatedMs = useMemo(() => history.reduce((a, h) => a + h.durationMs, 0), [history]);
  const recent = useMemo(() => [...history].reverse().slice(0, 6), [history]);
  const favorites = data.macros.filter((m) => m.favorite).slice(0, 3);
  const ac = profile.autoclicker;

  return (
    <>
      <PageHeader title={t("overview.title")} description={t("overview.subtitle")} />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard label={t("overview.executions")} value={fmtNumber(lang, history.length)} icon={LuActivity} />
        <StatCard label={t("overview.macros")} value={fmtNumber(lang, data.macros.length)} icon={LuWorkflow} />
        <StatCard label={t("overview.automatedTime")} value={fmtHoursCompact(automatedMs)} icon={LuClock} />
        <StatCard
          label={t("overview.activeTasks")}
          value={String(tasks.length).padStart(2, "0")}
          icon={LuZap}
          live={tasks.length > 0}
        />
      </div>

      <div className="mt-3.5">
        <ActivityChart />
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader title={t("overview.quickAccess")} description={t("overview.quickAccessDesc", { profile: profile.name })} />
          <div className="flex flex-col gap-2">
            <QuickTile
              target={{ kind: "autoClicker" }}
              title={t("nav.autoclicker")}
              subtitle={ac.timing === "cps" ? `${fmtNumber(lang, ac.cps, 2)} CPS` : `${fmtNumber(lang, ac.intervalMs)} ms`}
              hotkey={ac.hotkey}
              icon={KIND_ICON.autoClicker}
            />
            <QuickTile
              target={{ kind: "multiClicker" }}
              title={t("nav.multiclicker")}
              subtitle={t("overview.points", { n: profile.multiclicker.points.length })}
              hotkey={profile.multiclicker.hotkey}
              icon={KIND_ICON.multiClicker}
            />
            <QuickTile
              target={{ kind: "keyPresser" }}
              title={t("nav.keypresser")}
              subtitle={`${fmtNumber(lang, profile.keypresser.intervalMs)} ms`}
              hotkey={profile.keypresser.hotkey}
              icon={KIND_ICON.keyPresser}
            />
            {favorites.map((m) => (
              <QuickTile
                key={m.id}
                target={{ kind: "macro", id: m.id }}
                title={m.name || t("studio.untitled")}
                subtitle={t("overview.steps", { n: m.steps.length })}
                hotkey={m.hotkey}
                icon={LuStar}
              />
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title={t("overview.recent")}
            action={
              history.length > 0 && (
                <Button size="sm" variant="ghost" iconRight={LuArrowRight} onClick={() => navigate("activity")}>
                  {t("overview.viewAll")}
                </Button>
              )
            }
          />
          {recent.length === 0 ? (
            <EmptyState icon={LuHistory} title={t("overview.noActivity")} description={t("overview.noActivityDesc")} className="py-8" />
          ) : (
            <div className="-mx-1.5 flex flex-col">
              {recent.map((h) => {
                const Icon = KIND_ICON[h.kind];
                return (
                  <div key={h.id} className="flex items-center gap-3 rounded-lg px-1.5 py-2">
                    <Icon className="size-4 shrink-0 text-fg-3" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-fg">{h.name}</div>
                      <div className="text-[11.5px] text-fg-3">
                        {fmtRelative(lang, h.startedAt)} · {fmtDuration(h.durationMs)}
                      </div>
                    </div>
                    {h.outcome === "failed" ? (
                      <Badge tone="danger">{t("outcome.failed")}</Badge>
                    ) : h.outcome === "stopped" ? (
                      <Badge>{t("outcome.stopped")}</Badge>
                    ) : (
                      <LuCircleCheck className="size-4 text-success" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
