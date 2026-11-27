import { open, save } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { LuAppWindow, LuCheck, LuCopy, LuEllipsis, LuFileDown, LuFileUp, LuLayers, LuPencil, LuPlus, LuStar, LuTrash2 } from "react-icons/lu";
import { Button, IconButton } from "../components/ui/Button";
import { useErrorToast } from "../components/ui/Capture";
import { Card, CardHeader, Field } from "../components/ui/Card";
import { TextInput } from "../components/ui/Inputs";
import { Badge, Menu, PageHeader } from "../components/ui/Misc";
import { confirm, Modal } from "../components/ui/Modal";
import { Switch } from "../components/ui/Switch";
import { cx, fmtRelative } from "../lib/format";
import { useLang, useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { refreshData, toast, updateSettings, useData } from "../lib/store";
import type { Profile, WindowInfo } from "../lib/types";

function ProfileEditor({ profile, onClose }: { profile: Profile | null; onClose: () => void }) {
  const t = useT();
  const onError = useErrorToast();
  const [name, setName] = useState(profile?.name ?? "");
  const [process, setProcess] = useState(profile?.process ?? "");
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.listWindows().then(setWindows).catch(() => {});
  }, []);

  const submit = async () => {
    setSaving(true);
    try {
      if (profile) {
        await api.saveProfile({ ...profile, name: name.trim() || profile.name, process: process.trim() || null });
      } else {
        const created = await api.createProfile(name.trim() || t("profiles.newName"), null);
        if (process.trim()) await api.saveProfile({ ...created, process: process.trim() });
      }
      await refreshData();
      onClose();
    } catch (e) {
      onError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={profile ? t("profiles.edit") : t("profiles.new")}
      description={t("profiles.editorDesc")}
      width={500}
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
      <Field label={t("common.name")}>
        <TextInput autoFocus value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder={t("profiles.newName")} className="w-60" />
      </Field>
      <Field label={t("profiles.process")} hint={t("profiles.processHint")} stacked>
        <TextInput value={process} onChange={(e) => setProcess(e.currentTarget.value)} placeholder="game.exe" className="w-full font-mono" />
      </Field>
      {windows.length > 0 && (
        <div className="mt-1">
          <div className="mb-1.5 text-[11.5px] font-medium tracking-wide text-fg-3 uppercase">{t("profiles.openApps")}</div>
          <div className="flex max-h-44 flex-col gap-0.5 overflow-y-auto rounded-lg border border-line p-1">
            {windows.map((w) => (
              <button
                key={w.process}
                type="button"
                onClick={() => setProcess(w.process)}
                className={cx(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors",
                  process.toLowerCase() === w.process.toLowerCase() ? "bg-accent/12" : "hover:bg-hover",
                )}
              >
                <LuAppWindow className="size-3.5 shrink-0 text-fg-3" />
                <span className="w-40 shrink-0 truncate font-mono text-[12px] text-fg">{w.process}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-fg-3">{w.title}</span>
                {process.toLowerCase() === w.process.toLowerCase() && <LuCheck className="size-3.5 text-accent" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Profiles() {
  const t = useT();
  const lang = useLang();
  const data = useData();
  const onError = useErrorToast();
  const [editing, setEditing] = useState<Profile | "new" | null>(null);

  const exportProfile = async (p: Profile) => {
    const path = await save({ defaultPath: `${p.name}.phantom-profile.json`, filters: [{ name: "Phantom profile", extensions: ["json"] }] });
    if (path) api.exportProfile(p.id, path).then(() => toast("success", t("common.exported")), onError);
  };
  const importProfile = async () => {
    const path = await open({ multiple: false, filters: [{ name: "Phantom profile", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      const p = await api.importProfile(path);
      await refreshData();
      toast("success", t("profiles.imported", { name: p.name }));
    } catch (e) {
      onError(e);
    }
  };
  const duplicate = (p: Profile) =>
    api.createProfile(`${p.name} ${t("common.copySuffix")}`, p.id).then(refreshData, onError);
  const remove = async (p: Profile) => {
    if (!(await confirm({ title: t("profiles.deleteTitle"), message: t("common.deleteMsg", { name: p.name }), confirmLabel: t("common.delete"), danger: true }))) return;
    api.deleteProfile(p.id).then(refreshData, onError);
  };

  return (
    <>
      <PageHeader
        title={t("nav.profiles")}
        description={t("profiles.subtitle")}
        actions={
          <>
            <Button icon={LuFileUp} onClick={importProfile}>
              {t("common.import")}
            </Button>
            <Button variant="primary" icon={LuPlus} onClick={() => setEditing("new")}>
              {t("profiles.new")}
            </Button>
          </>
        }
      />

      <Card className="mb-3.5">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-medium text-fg">{t("profiles.autoSwitch")}</div>
            <div className="text-[12.5px] text-fg-3">{t("profiles.autoSwitchDesc")}</div>
          </div>
          <Switch checked={data.settings.autoSwitchProfiles} onChange={(autoSwitchProfiles) => updateSettings({ autoSwitchProfiles })} />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
        {data.profiles.map((p) => {
          const active = p.id === data.activeProfile;
          const isDefault = p.id === data.defaultProfile;
          const ac = p.autoclicker;
          const modules = [
            ac.timing === "cps" ? `${ac.cps} CPS` : `${ac.intervalMs} ms`,
            p.multiclicker.points.length > 0 && t("overview.points", { n: p.multiclicker.points.length }),
            p.remap.enabled && p.remap.mappings.length > 0 && t("profiles.remaps", { n: p.remap.mappings.length }),
          ].filter(Boolean);
          return (
            <Card key={p.id} padded={false} className={cx("flex flex-col transition-colors", active && "border-accent/45")}>
              <div className="flex items-start gap-3 p-4">
                <span
                  className={cx(
                    "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold uppercase",
                    active ? "bg-accent text-accent-fg" : "bg-panel-2 text-fg-2",
                  )}
                >
                  {p.name.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-medium text-fg">{p.name}</span>
                    {active && <Badge tone="accent">{t("profiles.activeBadge")}</Badge>}
                    {isDefault && <Badge>{t("profiles.defaultBadge")}</Badge>}
                  </div>
                  <div className="mt-1 truncate font-mono text-[12px] text-fg-3">{p.process ?? t("profiles.noProcess")}</div>
                </div>
                <Menu
                  items={[
                    { label: t("common.edit"), icon: LuPencil, onSelect: () => setEditing(p) },
                    { label: t("profiles.makeDefault"), icon: LuStar, disabled: isDefault, onSelect: () => api.setDefaultProfile(p.id).then(refreshData, onError) },
                    { label: t("common.duplicate"), icon: LuCopy, onSelect: () => duplicate(p) },
                    { label: t("common.export"), icon: LuFileDown, onSelect: () => exportProfile(p) },
                    { label: "", divider: true, onSelect: () => {} },
                    { label: t("common.delete"), icon: LuTrash2, danger: true, disabled: data.profiles.length <= 1, onSelect: () => remove(p) },
                  ]}
                  trigger={(toggle) => <IconButton icon={LuEllipsis} size="sm" label={t("common.more")} onClick={toggle} />}
                />
              </div>
              <div className="px-4 pb-4 text-[12px] text-fg-3">
                {modules.length ? modules.join(" · ") : t("profiles.noModules")} · {t("profiles.updated", { when: fmtRelative(lang, p.updatedAt) })}
              </div>
              <div className="mt-auto border-t border-line p-2.5">
                <Button
                  size="sm"
                  variant={active ? "ghost" : "secondary"}
                  icon={active ? LuCheck : LuLayers}
                  disabled={active}
                  className="w-full"
                  onClick={() => api.setActiveProfile(p.id).then(refreshData, onError)}
                >
                  {active ? t("profiles.inUse") : t("profiles.activate")}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="mt-3.5">
        <CardHeader title={t("profiles.backup")} description={t("profiles.backupDesc")} />
        <div className="flex gap-2">
          <Button
            icon={LuFileDown}
            onClick={async () => {
              const path = await save({ defaultPath: "phantom-backup.json", filters: [{ name: "Phantom backup", extensions: ["json"] }] });
              if (path) api.exportBackup(path).then(() => toast("success", t("common.exported")), onError);
            }}
          >
            {t("profiles.exportBackup")}
          </Button>
          <Button
            icon={LuFileUp}
            onClick={async () => {
              const path = await open({ multiple: false, filters: [{ name: "Phantom backup", extensions: ["json"] }] });
              if (typeof path !== "string") return;
              if (!(await confirm({ title: t("profiles.restoreTitle"), message: t("profiles.restoreMsg"), confirmLabel: t("profiles.restore"), danger: true }))) return;
              api.importBackup(path).then(async () => {
                await refreshData();
                toast("success", t("profiles.restored"));
              }, onError);
            }}
          >
            {t("profiles.importBackup")}
          </Button>
        </div>
      </Card>

      {editing && <ProfileEditor profile={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
