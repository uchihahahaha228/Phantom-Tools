import { useMemo, useState } from "react";
import { LuCircleAlert, LuCircleCheck, LuCircleSlash, LuHistory, LuSearch, LuTrash2 } from "react-icons/lu";
import { Button } from "../components/ui/Button";
import { useErrorToast } from "../components/ui/Capture";
import { Card, CardHeader } from "../components/ui/Card";
import { BarList } from "../components/ui/Chart";
import { TextInput } from "../components/ui/Inputs";
import { EmptyState, PageHeader, Stat } from "../components/ui/Misc";
import { confirm } from "../components/ui/Modal";
import { Segmented } from "../components/ui/Segmented";
import { Select } from "../components/ui/Select";
import { Tooltip } from "../components/ui/Tooltip";
import { fmtDateTime, fmtDuration, fmtHoursCompact, fmtNumber } from "../lib/format";
import { errorText, useLang, useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { useApp } from "../lib/store";
import type { Outcome, TaskKind } from "../lib/types";
import { KIND_ICON } from "./shared";

type Range = "today" | "7" | "30" | "all";
const KINDS: TaskKind[] = ["autoClicker", "multiClicker", "keyPresser", "autoTyper", "macro", "pixel"];
const PAGE = 60;

export default function Activity() {
  const t = useT();
  const lang = useLang();
  const onError = useErrorToast();
  const history = useApp((s) => s.history);
  const [range, setRange] = useState<Range>("7");
  const [kind, setKind] = useState<TaskKind | "all">("all");
  const [outcome, setOutcome] = useState<Outcome | "all">("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const now = Date.now();
    const since =
      range === "all"
        ? 0
        : range === "today"
          ? new Date(new Date().setHours(0, 0, 0, 0)).getTime()
          : now - Number(range) * 86_400_000;
    const q = query.trim().toLowerCase();
    return history
      .filter(
        (h) =>
          h.startedAt >= since &&
          (kind === "all" || h.kind === kind) &&
          (outcome === "all" || h.outcome === outcome) &&
          (!q || h.name.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.startedAt - a.startedAt);
  }, [history, range, kind, outcome, query]);

  const stats = useMemo(() => {
    const total = filtered.length;
    const ms = filtered.reduce((a, h) => a + h.durationMs, 0);
    const actions = filtered.reduce((a, h) => a + h.actions, 0);
    const ok = filtered.filter((h) => h.outcome !== "failed").length;
    const byKind = KINDS.map((k) => ({ label: t(`kind.${k}`), value: filtered.filter((h) => h.kind === k).length })).filter((x) => x.value > 0);
    return { total, ms, actions, success: total ? (ok / total) * 100 : 0, byKind };
  }, [filtered, t]);

  return (
    <>
      <PageHeader
        title={t("nav.activity")}
        description={t("activity.subtitle")}
        actions={
          <Button
            variant="ghost"
            icon={LuTrash2}
            disabled={history.length === 0}
            onClick={async () => {
              if (await confirm({ title: t("activity.clearTitle"), message: t("activity.clearMsg"), confirmLabel: t("common.delete"), danger: true })) {
                api.clearHistory().catch(onError);
              }
            }}
          >
            {t("activity.clear")}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented
          value={range}
          onChange={(r) => {
            setRange(r);
            setLimit(PAGE);
          }}
          options={[
            { value: "today", label: t("activity.today") },
            { value: "7", label: t("overview.days7") },
            { value: "30", label: t("overview.days30") },
            { value: "all", label: t("activity.all") },
          ]}
        />
        <Select<TaskKind | "all">
          width={170}
          value={kind}
          onChange={setKind}
          options={[{ value: "all", label: t("activity.allModules") }, ...KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))]}
        />
        <Select<Outcome | "all">
          width={185}
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: "all", label: t("activity.allOutcomes") },
            { value: "completed", label: t("outcome.completed") },
            { value: "stopped", label: t("outcome.stopped") },
            { value: "failed", label: t("outcome.failed") },
          ]}
        />
        <span className="flex-1" />
        <div className="relative">
          <LuSearch className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-fg-3" />
          <TextInput value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder={t("common.search")} className="w-56 pl-8" />
        </div>
      </div>

      <div className="mb-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="flex items-center">
          <div className="grid w-full grid-cols-2 gap-x-6 gap-y-5">
            <Stat label={t("activity.runs")} value={fmtNumber(lang, stats.total)} />
            <Stat label={t("overview.automatedTime")} value={fmtHoursCompact(stats.ms)} />
            <Stat label={t("activity.actions")} value={fmtNumber(lang, stats.actions)} />
            <Stat label={t("activity.success")} value={`${fmtNumber(lang, stats.success, 0)}%`} />
          </div>
        </Card>
        <Card>
          {stats.byKind.length ? <BarList items={stats.byKind} /> : <p className="text-[12.5px] text-fg-3">{t("activity.noData")}</p>}
        </Card>
      </div>

      <Card padded={false}>
        <CardHeader title={t("activity.log")} description={t("activity.logDesc", { n: filtered.length })} className="mb-0 px-4.5 pt-4 pb-3" />
        {filtered.length === 0 ? (
          <EmptyState icon={LuHistory} title={t("activity.emptyTitle")} description={t("activity.emptyDesc")} />
        ) : (
          <>
            <div className="grid grid-cols-[minmax(0,1.6fr)_1fr_1fr_0.8fr_0.8fr_0.6fr] gap-3 border-y border-line bg-panel-2/40 px-4.5 py-2 text-[11px] font-semibold tracking-wide text-fg-3 uppercase">
              <span>{t("activity.colName")}</span>
              <span>{t("activity.colStart")}</span>
              <span>{t("activity.colTrigger")}</span>
              <span className="text-right">{t("activity.colDuration")}</span>
              <span className="text-right">{t("activity.colActions")}</span>
              <span className="text-right">{t("activity.colResult")}</span>
            </div>
            <div className="divide-y divide-line/70">
              {filtered.slice(0, limit).map((h) => {
                const Icon = KIND_ICON[h.kind];
                return (
                  <div key={h.id} className="grid grid-cols-[minmax(0,1.6fr)_1fr_1fr_0.8fr_0.8fr_0.6fr] items-center gap-3 px-4.5 py-2.5 text-[12.5px] hover:bg-hover/40">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="size-4 shrink-0 text-fg-3" />
                      <span className="truncate text-fg">{h.name}</span>
                    </span>
                    <span className="text-fg-2 tabular">{fmtDateTime(lang, h.startedAt)}</span>
                    <span className="text-fg-2">{t(`trigger.${h.trigger}`)}</span>
                    <span className="text-right text-fg-2 tabular">{fmtDuration(h.durationMs)}</span>
                    <span className="text-right text-fg-2 tabular">{fmtNumber(lang, h.actions)}</span>
                    <span className="flex justify-end">
                      {h.outcome === "completed" && (
                        <Tooltip content={t("outcome.completed")}>
                          <LuCircleCheck className="size-4 text-success" />
                        </Tooltip>
                      )}
                      {h.outcome === "stopped" && (
                        <Tooltip content={t("outcome.stopped")}>
                          <LuCircleSlash className="size-4 text-fg-3" />
                        </Tooltip>
                      )}
                      {h.outcome === "failed" && (
                        <Tooltip content={h.error ? errorText(t, h.error) : t("outcome.failed")}>
                          <LuCircleAlert className="size-4 text-danger" />
                        </Tooltip>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
            {filtered.length > limit && (
              <div className="border-t border-line p-2.5 text-center">
                <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + PAGE)}>
                  {t("activity.more", { n: filtered.length - limit })}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
