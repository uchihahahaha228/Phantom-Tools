import { open, save } from "@tauri-apps/plugin-dialog";
import { useMemo, useState } from "react";
import {
  LuCirclePlay,
  LuCircleStop,
  LuCopy,
  LuEllipsis,
  LuFileDown,
  LuFileUp,
  LuLibrary,
  LuPencil,
  LuPlus,
  LuSearch,
  LuStar,
  LuTrash2,
} from "react-icons/lu";
import { Button, IconButton } from "../components/ui/Button";
import { useErrorToast } from "../components/ui/Capture";
import { Card } from "../components/ui/Card";
import { TextInput } from "../components/ui/Inputs";
import { Badge, EmptyState, KeyCombo, Menu, PageHeader } from "../components/ui/Misc";
import { confirm } from "../components/ui/Modal";
import { Select } from "../components/ui/Select";
import { cx, fmtDuration, fmtNumber, fmtRelative } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { hotkeyParts } from "../lib/keys";
import { navigate, refreshData, removeFromData, replaceInData, setState, toast, useApp, useData } from "../lib/store";
import type { Macro } from "../lib/types";
import { stepDuration } from "./macroSteps";
import { runningTask, toggleFromUi } from "./shared";

type Sort = "recent" | "name" | "runs" | "lastRun";

function MacroCard({ m }: { m: Macro }) {
  const t = useT();
  const lang = useLang();
  const onError = useErrorToast();
  const running = useApp((s) => !!runningTask(s.tasks, { kind: "macro", id: m.id }));
  const duration = m.steps.reduce((a, s) => a + stepDuration(s), 0) / (m.speed || 1);

  const edit = () => {
    setState({ studioMacroId: m.id });
    navigate("studio");
  };
  const toggleFav = () => {
    const next = { ...m, favorite: !m.favorite };
    replaceInData("macros", next);
    api.saveMacro(next).catch(onError);
  };
  const duplicate = () =>
    api.duplicateMacro(m.id, t("common.copySuffix")).then((c) => {
      replaceInData("macros", c);
      toast("success", t("library.duplicated"));
    }, onError);
  const exportOne = async () => {
    const path = await save({ defaultPath: `${m.name || "macro"}.phantom-macro.json`, filters: [{ name: "Phantom macro", extensions: ["json"] }] });
    if (path) api.exportMacros([m.id], path).then(() => toast("success", t("common.exported")), onError);
  };
  const remove = async () => {
    if (!(await confirm({ title: t("studio.deleteTitle"), message: t("common.deleteMsg", { name: m.name }), confirmLabel: t("common.delete"), danger: true }))) return;
    removeFromData("macros", m.id);
    api.deleteMacro(m.id).catch(onError);
  };

  return (
    <Card padded={false} className={cx("group flex flex-col transition-colors duration-150 hover:border-line-2", running && "border-success/35")}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={edit} className="block max-w-full truncate text-left text-[14px] font-medium text-fg hover:text-accent">
            {m.name || t("studio.untitled")}
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {m.category && <Badge>{m.category}</Badge>}
            {m.loops === 0 && <Badge tone="accent">{t("library.infinite")}</Badge>}
            {running && <Badge tone="success">{t("common.running")}</Badge>}
          </div>
        </div>
        <IconButton
          icon={LuStar}
          size="sm"
          label={m.favorite ? t("library.unfavorite") : t("library.favorite")}
          onClick={toggleFav}
          className={cx(m.favorite ? "text-warning [&_svg]:fill-current" : "opacity-60 group-hover:opacity-100")}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 px-4 pt-4 pb-3.5 text-[11.5px]">
        <div>
          <div className="text-fg-3">{t("library.steps")}</div>
          <div className="mt-0.5 font-medium text-fg-2 tabular">{fmtNumber(lang, m.steps.length)}</div>
        </div>
        <div>
          <div className="text-fg-3">{t("library.duration")}</div>
          <div className="mt-0.5 font-medium text-fg-2 tabular">{fmtDuration(duration)}</div>
        </div>
        <div>
          <div className="text-fg-3">{t("library.runs")}</div>
          <div className="mt-0.5 font-medium text-fg-2 tabular">{fmtNumber(lang, m.runCount)}</div>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2 border-t border-line px-3 py-2.5">
        <div className="min-w-0 flex-1 truncate text-[11.5px] text-fg-3">
          {m.hotkey ? <KeyCombo parts={hotkeyParts(m.hotkey)} /> : m.lastRun ? t("library.lastRun", { when: fmtRelative(lang, m.lastRun) }) : t("library.neverRun")}
        </div>
        <Menu
          items={[
            { label: t("common.edit"), icon: LuPencil, onSelect: edit },
            { label: t("common.duplicate"), icon: LuCopy, onSelect: duplicate },
            { label: t("common.export"), icon: LuFileDown, onSelect: exportOne },
            { label: "", divider: true, onSelect: () => {} },
            { label: t("common.delete"), icon: LuTrash2, danger: true, onSelect: remove },
          ]}
          trigger={(toggle) => <IconButton icon={LuEllipsis} size="sm" label={t("common.more")} onClick={toggle} />}
        />
        <Button
          size="sm"
          variant={running ? "danger" : "secondary"}
          icon={running ? LuCircleStop : LuCirclePlay}
          disabled={m.steps.length === 0}
          onClick={() => toggleFromUi({ kind: "macro", id: m.id }, t)}
        >
          {running ? t("common.stop") : t("common.run")}
        </Button>
      </div>
    </Card>
  );
}

export default function MacroLibrary() {
  const t = useT();
  const data = useData();
  const onError = useErrorToast();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("recent");

  const categories = useMemo(
    () => [...new Set(data.macros.map((m) => m.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [data.macros],
  );

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = data.macros.filter(
      (m) =>
        (!q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)) &&
        (!category || m.category === category) &&
        (!favOnly || m.favorite),
    );
    const by: Record<Sort, (a: Macro, b: Macro) => number> = {
      recent: (a, b) => b.updatedAt - a.updatedAt,
      name: (a, b) => a.name.localeCompare(b.name),
      runs: (a, b) => b.runCount - a.runCount,
      lastRun: (a, b) => (b.lastRun ?? 0) - (a.lastRun ?? 0),
    };
    return out.sort((a, b) => Number(b.favorite) - Number(a.favorite) || by[sort](a, b));
  }, [data.macros, query, category, favOnly, sort]);

  const importFile = async () => {
    const path = await open({ multiple: false, filters: [{ name: "Phantom macro", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      const n = await api.importMacros(path);
      await refreshData();
      toast("success", t("library.imported", { n }));
    } catch (e) {
      onError(e);
    }
  };

  const exportAll = async () => {
    const path = await save({ defaultPath: "phantom-macros.json", filters: [{ name: "Phantom macros", extensions: ["json"] }] });
    if (path) api.exportMacros(list.map((m) => m.id), path).then(() => toast("success", t("common.exported")), onError);
  };

  const chip = (label: string, active: boolean, onClick: () => void, key: string) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className={cx(
        "h-7 rounded-full border px-3 text-[12px] font-medium transition-colors duration-150",
        active ? "border-accent/40 bg-accent/12 text-accent" : "border-line bg-panel text-fg-2 hover:border-line-2 hover:text-fg",
      )}
    >
      {label}
    </button>
  );

  return (
    <>
      <PageHeader
        title={t("nav.library")}
        description={t("library.subtitle", { n: data.macros.length })}
        actions={
          <>
            <Button icon={LuFileUp} onClick={importFile}>
              {t("common.import")}
            </Button>
            <Button icon={LuFileDown} onClick={exportAll} disabled={list.length === 0}>
              {t("library.exportVisible")}
            </Button>
            <Button
              variant="primary"
              icon={LuPlus}
              onClick={() => {
                setState({ studioMacroId: null });
                navigate("studio");
              }}
            >
              {t("library.openStudio")}
            </Button>
          </>
        }
      />

      {data.macros.length === 0 ? (
        <Card>
          <EmptyState icon={LuLibrary} title={t("library.emptyTitle")} description={t("library.emptyDesc")} />
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative">
              <LuSearch className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-fg-3" />
              <TextInput value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder={t("library.search")} className="w-64 pl-8" />
            </div>
            {chip(t("library.all"), !category && !favOnly, () => {
              setCategory(null);
              setFavOnly(false);
            }, "all")}
            {chip(`★ ${t("library.favorites")}`, favOnly, () => setFavOnly((f) => !f), "fav")}
            {categories.map((c) => chip(c, category === c, () => setCategory(category === c ? null : c), c))}
            <span className="flex-1" />
            <Select<Sort>
              width={170}
              value={sort}
              onChange={setSort}
              options={[
                { value: "recent", label: t("library.sortRecent") },
                { value: "name", label: t("library.sortName") },
                { value: "runs", label: t("library.sortRuns") },
                { value: "lastRun", label: t("library.sortLastRun") },
              ]}
            />
          </div>
          {list.length === 0 ? (
            <Card>
              <EmptyState icon={LuSearch} title={t("common.noResults")} description={t("library.noResultsDesc")} />
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
              {list.map((m) => (
                <MacroCard key={m.id} m={m} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
