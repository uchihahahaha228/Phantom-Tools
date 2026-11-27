import { useState } from "react";
import { LuCalendarClock, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import { Button, IconButton } from "../components/ui/Button";
import { useErrorToast } from "../components/ui/Capture";
import { Card, Field } from "../components/ui/Card";
import { NumberInput, TextInput } from "../components/ui/Inputs";
import { Badge, EmptyState, PageHeader } from "../components/ui/Misc";
import { confirm, Modal } from "../components/ui/Modal";
import { Segmented } from "../components/ui/Segmented";
import { Select } from "../components/ui/Select";
import { Switch } from "../components/ui/Switch";
import { cx, fmtDateTime, fmtRelative, uid } from "../lib/format";
import { useLang, useT, type TFn } from "../lib/i18n";
import { api } from "../lib/ipc";
import { removeFromData, replaceInData, useData } from "../lib/store";
import type { AppData, Schedule, ScheduleTrigger, TaskTarget } from "../lib/types";
import { targetLabel } from "./shared";

const DAYS = [0, 1, 2, 3, 4, 5, 6];

function dayName(lang: string, d: number) {
  // 2024-01-01 was a Monday
  return new Intl.DateTimeFormat(lang, { weekday: "short" }).format(new Date(2024, 0, 1 + d)).replace(".", "");
}

function triggerText(t: TFn, lang: string, tr: ScheduleTrigger) {
  switch (tr.type) {
    case "once":
      return t("sched.onceAt", { when: fmtDateTime(lang as never, tr.at) });
    case "interval":
      return t("sched.everyN", { n: tr.minutes });
    case "daily": {
      const days = tr.days.length === 0 || tr.days.length === 7 ? t("sched.everyDay") : tr.days.map((d) => dayName(lang, d)).join(", ");
      return `${days} · ${tr.time}`;
    }
  }
}

function targetKey(tg: TaskTarget) {
  return "id" in tg ? `${tg.kind}:${tg.id}` : tg.kind;
}
function parseTarget(v: string): TaskTarget {
  const [kind, id] = v.split(":");
  return (id ? { kind, id } : { kind }) as TaskTarget;
}

function toLocalInput(ts: number) {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Editor({ initial, data, onClose }: { initial: Schedule; data: AppData; onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const onError = useErrorToast();
  const [s, setS] = useState<Schedule>(initial);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Schedule>) => setS((x) => ({ ...x, ...patch }));

  const targets = [
    { value: "autoClicker", label: t("nav.autoclicker") },
    { value: "multiClicker", label: t("nav.multiclicker") },
    { value: "keyPresser", label: t("nav.keypresser") },
    ...data.macros.map((m) => ({ value: `macro:${m.id}`, label: m.name || t("studio.untitled"), hint: t("owner.macro") })),
    ...data.templates.map((x) => ({ value: `template:${x.id}`, label: x.name || t("studio.untitled"), hint: t("owner.template") })),
  ];
  const infiniteTarget = ["autoClicker", "multiClicker", "keyPresser"].includes(s.target.kind);

  const submit = async () => {
    setSaving(true);
    try {
      const saved = await api.saveSchedule({ ...s, name: s.name.trim() || targetLabel(t, data, s.target) });
      replaceInData("schedules", saved);
      onClose();
    } catch (e) {
      onError(e);
    } finally {
      setSaving(false);
    }
  };

  const tr = s.trigger;
  return (
    <Modal
      open
      onClose={onClose}
      width={520}
      title={initial.createdAt ? t("sched.edit") : t("sched.new")}
      description={t("sched.editorDesc")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" loading={saving} onClick={submit}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <Field label={t("common.name")}>
          <TextInput value={s.name} onChange={(e) => set({ name: e.currentTarget.value })} placeholder={targetLabel(t, data, s.target)} className="w-64" />
        </Field>
        <Field label={t("sched.target")}>
          <Select width={256} value={targetKey(s.target)} options={targets} onChange={(v) => set({ target: parseTarget(v) })} />
        </Field>
        <Field label={t("sched.when")} stacked>
          <Segmented
            full
            value={tr.type}
            onChange={(type) =>
              set({
                trigger:
                  type === "once"
                    ? { type, at: Date.now() + 3_600_000 }
                    : type === "daily"
                      ? { type, time: "09:00", days: [0, 1, 2, 3, 4] }
                      : { type, minutes: 30 },
              })
            }
            options={[
              { value: "once", label: t("sched.once") },
              { value: "daily", label: t("sched.daily") },
              { value: "interval", label: t("sched.interval") },
            ]}
          />
        </Field>
        {tr.type === "once" && (
          <Field label={t("sched.dateTime")}>
            <TextInput
              type="datetime-local"
              value={toLocalInput(tr.at)}
              onChange={(e) => {
                const v = new Date(e.currentTarget.value).getTime();
                if (Number.isFinite(v)) set({ trigger: { type: "once", at: v } });
              }}
              className="w-56"
            />
          </Field>
        )}
        {tr.type === "daily" && (
          <>
            <Field label={t("sched.time")}>
              <TextInput type="time" value={tr.time} onChange={(e) => set({ trigger: { ...tr, time: e.currentTarget.value } })} className="w-32" />
            </Field>
            <Field label={t("sched.days")} stacked>
              <div className="flex gap-1.5">
                {DAYS.map((d) => {
                  const on = tr.days.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => set({ trigger: { ...tr, days: on ? tr.days.filter((x) => x !== d) : [...tr.days, d].sort() } })}
                      className={cx(
                        "h-8 flex-1 rounded-md border text-[12px] font-medium capitalize transition-colors",
                        on ? "border-accent/40 bg-accent/12 text-accent" : "border-line bg-panel-2 text-fg-3 hover:text-fg",
                      )}
                    >
                      {dayName(lang, d)}
                    </button>
                  );
                })}
              </div>
            </Field>
          </>
        )}
        {tr.type === "interval" && (
          <Field label={t("sched.every")}>
            <NumberInput value={tr.minutes} min={1} max={10_080} onChange={(minutes) => set({ trigger: { type: "interval", minutes } })} suffix="min" />
          </Field>
        )}
        <Field label={t("sched.stopAfter")} hint={infiniteTarget ? t("sched.stopAfterHintInfinite") : t("sched.stopAfterHint")}>
          <NumberInput value={s.stopAfterSecs} min={0} max={86_400} onChange={(stopAfterSecs) => set({ stopAfterSecs })} suffix="s" />
        </Field>
        <Field label={t("common.enabled")}>
          <Switch checked={s.enabled} onChange={(enabled) => set({ enabled })} />
        </Field>
      </div>
    </Modal>
  );
}

export default function Scheduler() {
  const t = useT();
  const lang = useLang();
  const data = useData();
  const onError = useErrorToast();
  const [editing, setEditing] = useState<Schedule | null>(null);

  const blank = (): Schedule => ({
    id: uid(),
    name: "",
    enabled: true,
    target: data.macros[0] ? { kind: "macro", id: data.macros[0].id } : { kind: "autoClicker" },
    trigger: { type: "daily", time: "09:00", days: [0, 1, 2, 3, 4] },
    stopAfterSecs: 0,
    lastRun: null,
    nextRun: null,
    createdAt: 0,
  });

  const toggle = async (s: Schedule, enabled: boolean) => {
    try {
      const saved = await api.saveSchedule({ ...s, enabled });
      replaceInData("schedules", saved);
    } catch (e) {
      onError(e);
    }
  };

  const remove = async (s: Schedule) => {
    if (!(await confirm({ title: t("sched.deleteTitle"), message: t("common.deleteMsg", { name: s.name }), confirmLabel: t("common.delete"), danger: true }))) return;
    removeFromData("schedules", s.id);
    api.deleteSchedule(s.id).catch(onError);
  };

  const sorted = [...data.schedules].sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.nextRun ?? Infinity) - (b.nextRun ?? Infinity));

  return (
    <>
      <PageHeader
        title={t("nav.scheduler")}
        description={t("sched.subtitle")}
        actions={
          <Button variant="primary" icon={LuPlus} onClick={() => setEditing(blank())}>
            {t("sched.new")}
          </Button>
        }
      />
      <Card padded={false}>
        {sorted.length === 0 ? (
          <EmptyState
            icon={LuCalendarClock}
            title={t("sched.emptyTitle")}
            description={t("sched.emptyDesc")}
            action={
              <Button variant="primary" icon={LuPlus} onClick={() => setEditing(blank())}>
                {t("sched.new")}
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {sorted.map((s) => (
              <div key={s.id} className={cx("flex items-center gap-4 px-4.5 py-3.5", !s.enabled && "opacity-60")}>
                <div className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <LuCalendarClock className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13.5px] font-medium text-fg">{s.name}</span>
                    <Badge>{targetLabel(t, data, s.target)}</Badge>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-fg-3">
                    {triggerText(t, lang, s.trigger)}
                    {s.stopAfterSecs > 0 && ` · ${t("sched.stopsAfter", { n: s.stopAfterSecs })}`}
                  </div>
                </div>
                <div className="w-44 shrink-0 text-right text-[12px]">
                  {s.enabled && s.nextRun ? (
                    <>
                      <div className="text-fg-2">{fmtRelative(lang, s.nextRun)}</div>
                      <div className="text-fg-3 tabular">{fmtDateTime(lang, s.nextRun)}</div>
                    </>
                  ) : (
                    <div className="text-fg-3">{s.lastRun ? t("sched.lastRun", { when: fmtRelative(lang, s.lastRun) }) : t("sched.paused")}</div>
                  )}
                </div>
                <Switch checked={s.enabled} onChange={(v) => toggle(s, v)} />
                <IconButton icon={LuPencil} size="sm" label={t("common.edit")} onClick={() => setEditing(s)} />
                <IconButton icon={LuTrash2} size="sm" tone="danger" label={t("common.delete")} onClick={() => remove(s)} />
              </div>
            ))}
          </div>
        )}
      </Card>
      {editing && <Editor initial={editing} data={data} onClose={() => setEditing(null)} />}
    </>
  );
}
