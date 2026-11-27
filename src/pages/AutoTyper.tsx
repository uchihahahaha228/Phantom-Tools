import { useMemo, useRef, useState } from "react";
import { LuCopy, LuEllipsis, LuFileText, LuPlus, LuSearch, LuSettings2, LuTrash2, LuType } from "react-icons/lu";
import { Button, IconButton } from "../components/ui/Button";
import { HotkeyInput, useErrorToast } from "../components/ui/Capture";
import { Card, CardHeader, Field } from "../components/ui/Card";
import { NumberInput, TextArea, TextInput } from "../components/ui/Inputs";
import { EmptyState, Menu, PageHeader } from "../components/ui/Misc";
import { confirm } from "../components/ui/Modal";
import { LiveStrip, RunButton } from "../components/ui/RunControls";
import { Switch } from "../components/ui/Switch";
import { cx, fmtDuration, uid } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { getState, removeFromData, replaceInData, scheduleSave, useData } from "../lib/store";
import type { Template } from "../lib/types";

const VARS = ["{date}", "{time}", "{datetime}", "{clipboard}", "{n}"];

function saveLater(id: string) {
  scheduleSave(`template:${id}`, 300, () => {
    const tpl = getState().data?.templates.find((x) => x.id === id);
    return tpl ? api.saveTemplate(tpl) : undefined;
  });
}

function preview(text: string, lang: string, clipboard: string) {
  const now = new Date();
  const date = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }).format(now);
  const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  return text
    .split("{date}").join(date)
    .split("{time}").join(time)
    .split("{datetime}").join(`${date} ${time}`)
    .split("{clipboard}").join(clipboard)
    .split("{n}").join("1");
}

function Editor({ tpl }: { tpl: Template }) {
  const t = useT();
  const lang = useLang();
  const area = useRef<HTMLTextAreaElement>(null);

  const set = (patch: Partial<Template>) => {
    replaceInData("templates", { ...tpl, ...patch });
    saveLater(tpl.id);
  };

  const insertVar = (v: string) => {
    const el = area.current;
    const start = el?.selectionStart ?? tpl.text.length;
    const end = el?.selectionEnd ?? tpl.text.length;
    const text = tpl.text.slice(0, start) + v + tpl.text.slice(end);
    set({ text });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + v.length, start + v.length);
    });
  };

  const estimated = tpl.text.length * (tpl.charDelayMs + 1) * Math.max(1, tpl.repeat) + tpl.startDelayMs + (tpl.repeat - 1) * tpl.repeatDelayMs;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3.5">
      <LiveStrip target={{ kind: "template", id: tpl.id }} unit={t("at.chars")} />
      <Card>
        <div className="mb-4 flex items-center gap-3">
          <TextInput
            value={tpl.name}
            placeholder={t("at.namePlaceholder")}
            onChange={(e) => set({ name: e.currentTarget.value })}
            className="h-9 min-w-0 flex-1 text-[14px] font-medium"
          />
          <TextInput
            value={tpl.category}
            placeholder={t("common.category")}
            onChange={(e) => set({ category: e.currentTarget.value })}
            className="h-9 w-36 shrink-0"
          />
          <RunButton target={{ kind: "template", id: tpl.id }} hotkey={tpl.hotkey} disabled={!tpl.text} />
        </div>
        <TextArea
          ref={area}
          rows={9}
          value={tpl.text}
          placeholder={t("at.textPlaceholder")}
          onChange={(e) => set({ text: e.currentTarget.value })}
          className="w-full font-mono text-[13px]"
        />
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] text-fg-3">{t("at.variables")}</span>
          {VARS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => insertVar(v)}
              className="h-6 rounded-md border border-line bg-panel-2 px-2 font-mono text-[11.5px] text-fg-2 transition-colors hover:border-accent/40 hover:text-accent"
            >
              {v}
            </button>
          ))}
          <span className="ml-auto text-[12px] text-fg-3 tabular">
            {t("at.length", { n: tpl.text.length })} · ≈ {fmtDuration(estimated)}
          </span>
        </div>
        {tpl.text && /\{(date|time|datetime|clipboard|n)\}/.test(tpl.text) && (
          <div className="mt-3 rounded-lg border border-line bg-panel-2/50 px-3.5 py-2.5">
            <div className="mb-1 text-[11px] font-semibold tracking-wide text-fg-3 uppercase">{t("at.preview")}</div>
            <p className="font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-fg-2">{preview(tpl.text, lang, t("at.clipboardSample"))}</p>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <Card>
          <CardHeader icon={LuSettings2} title={t("at.typing")} />
          <Field label={t("at.charDelay")} hint={t("at.charDelayHint")}>
            <NumberInput value={tpl.charDelayMs} min={0} max={5000} onChange={(charDelayMs) => set({ charDelayMs })} suffix="ms" />
          </Field>
          <Field label={t("at.startDelay")} hint={t("at.startDelayHint")}>
            <NumberInput value={tpl.startDelayMs} min={0} max={600_000} onChange={(startDelayMs) => set({ startDelayMs })} suffix="ms" />
          </Field>
          <Field label={t("at.pressEnter")}>
            <Switch checked={tpl.pressEnter} onChange={(pressEnter) => set({ pressEnter })} />
          </Field>
        </Card>
        <Card>
          <CardHeader icon={LuType} title={t("at.repeatAndShortcut")} />
          <Field label={t("at.repeat")}>
            <NumberInput value={tpl.repeat} min={1} max={100_000} onChange={(repeat) => set({ repeat })} suffix="×" />
          </Field>
          <Field label={t("at.repeatDelay")}>
            <NumberInput value={tpl.repeatDelayMs} min={0} max={3_600_000} onChange={(repeatDelayMs) => set({ repeatDelayMs })} suffix="ms" />
          </Field>
          <Field label={t("common.shortcut")}>
            <HotkeyInput owner={{ kind: "template", id: tpl.id }} value={tpl.hotkey} width={200} />
          </Field>
        </Card>
      </div>
    </div>
  );
}

export default function AutoTyper() {
  const t = useT();
  const data = useData();
  const onError = useErrorToast();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(data.templates[0]?.id ?? null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.templates
      .filter((x) => !q || x.name.toLowerCase().includes(q) || x.category.toLowerCase().includes(q) || x.text.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.templates, query]);

  const current = data.templates.find((x) => x.id === selected) ?? null;

  const create = async () => {
    const now = Date.now();
    const tpl: Template = {
      id: uid(),
      name: t("at.newName"),
      category: "",
      text: "",
      hotkey: null,
      charDelayMs: 15,
      startDelayMs: 1500,
      pressEnter: false,
      repeat: 1,
      repeatDelayMs: 1000,
      createdAt: now,
      updatedAt: now,
    };
    replaceInData("templates", tpl);
    setSelected(tpl.id);
    api.saveTemplate(tpl).catch(onError);
  };

  const remove = async (tpl: Template) => {
    if (!(await confirm({ title: t("at.deleteTitle"), message: t("common.deleteMsg", { name: tpl.name }), confirmLabel: t("common.delete"), danger: true }))) return;
    removeFromData("templates", tpl.id);
    if (selected === tpl.id) setSelected(null);
    api.deleteTemplate(tpl.id).catch(onError);
  };

  const duplicate = async (tpl: Template) => {
    try {
      const copy = await api.duplicateTemplate(tpl.id, t("common.copySuffix"));
      replaceInData("templates", copy);
      setSelected(copy.id);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <>
      <PageHeader
        title={t("nav.autotyper")}
        description={t("at.subtitle")}
        actions={
          <Button variant="primary" icon={LuPlus} onClick={create}>
            {t("at.new")}
          </Button>
        }
      />
      {data.templates.length === 0 ? (
        <Card>
          <EmptyState
            icon={LuFileText}
            title={t("at.emptyTitle")}
            description={t("at.emptyDesc")}
            action={
              <Button variant="primary" icon={LuPlus} onClick={create}>
                {t("at.new")}
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="flex items-start gap-3.5">
          <Card padded={false} className="flex w-[260px] shrink-0 flex-col">
            <div className="relative border-b border-line p-2.5">
              <LuSearch className="pointer-events-none absolute top-1/2 left-5 size-3.5 -translate-y-1/2 text-fg-3" />
              <TextInput value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder={t("common.search")} className="w-full pl-8" />
            </div>
            <div className="flex max-h-[560px] flex-col gap-0.5 overflow-y-auto p-1.5">
              {list.map((x) => (
                <div
                  key={x.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelected(x.id)}
                  className={cx(
                    "group flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors duration-150",
                    x.id === selected ? "bg-accent/[0.12]" : "hover:bg-hover/70",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className={cx("truncate text-[13px]", x.id === selected ? "text-fg" : "text-fg-2")}>{x.name || t("studio.untitled")}</div>
                    <div className="truncate text-[11.5px] text-fg-3">{x.category || x.text.replace(/\s+/g, " ").slice(0, 40) || "—"}</div>
                  </div>
                  <Menu
                    items={[
                      { label: t("common.duplicate"), icon: LuCopy, onSelect: () => duplicate(x) },
                      { label: t("common.delete"), icon: LuTrash2, danger: true, onSelect: () => remove(x) },
                    ]}
                    trigger={(toggle) => (
                      <IconButton
                        icon={LuEllipsis}
                        size="sm"
                        label={t("common.more")}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle();
                        }}
                        className="opacity-0 group-hover:opacity-100"
                      />
                    )}
                  />
                </div>
              ))}
              {list.length === 0 && <p className="px-2.5 py-6 text-center text-[12.5px] text-fg-3">{t("common.noResults")}</p>}
            </div>
          </Card>
          {current ? (
            <Editor key={current.id} tpl={current} />
          ) : (
            <Card className="flex-1">
              <EmptyState icon={LuType} title={t("at.selectTitle")} description={t("at.selectDesc")} />
            </Card>
          )}
        </div>
      )}
    </>
  );
}
