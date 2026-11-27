import { useEffect, useState } from "react";
import { LuPencil, LuPipette, LuPlus, LuTrash2 } from "react-icons/lu";
import { Button, IconButton } from "../components/ui/Button";
import { KeyInput, PointPicker, useErrorToast } from "../components/ui/Capture";
import { Card, Field } from "../components/ui/Card";
import { NumberInput, TextInput } from "../components/ui/Inputs";
import { Badge, EmptyState, PageHeader } from "../components/ui/Misc";
import { confirm, Modal } from "../components/ui/Modal";
import { Select } from "../components/ui/Select";
import { Slider } from "../components/ui/Slider";
import { Switch } from "../components/ui/Switch";
import { cx, fmtRelative, uid } from "../lib/format";
import { useLang, useT, type TFn } from "../lib/i18n";
import { api } from "../lib/ipc";
import { keyName } from "../lib/keys";
import { removeFromData, replaceInData, useData } from "../lib/store";
import { isHex } from "../lib/theme";
import type { AppData, MouseButton, PixelAction, PixelStatus, PixelWatcher } from "../lib/types";

function Swatch({ color, size = 28, className }: { color: string | null; size?: number; className?: string }) {
  return (
    <span
      className={cx("inline-block shrink-0 rounded-md border border-line-2", !color && "bg-[repeating-linear-gradient(45deg,var(--c-line-2)_0_3px,transparent_3px_6px)]", className)}
      style={{ width: size, height: size, background: color ?? undefined }}
    />
  );
}

function actionLabel(t: TFn, data: AppData, a: PixelAction): string {
  switch (a.type) {
    case "runMacro":
      return `${t("pixel.actRunMacro")}: ${data.macros.find((m) => m.id === a.id)?.name ?? t("common.deleted")}`;
    case "typeTemplate":
      return `${t("pixel.actType")}: ${data.templates.find((m) => m.id === a.id)?.name ?? t("common.deleted")}`;
    case "click":
      return `${t("pixel.actClick")} (${t(`mouse.${a.button}`).toLowerCase()})`;
    case "pressKey":
      return `${t("pixel.actKey")}: ${keyName(a.key)}`;
    case "notify":
      return t("pixel.actNotify");
  }
}

function Editor({ initial, data, onClose }: { initial: PixelWatcher; data: AppData; onClose: () => void }) {
  const t = useT();
  const onError = useErrorToast();
  const [w, setW] = useState(initial);
  const [hex, setHex] = useState(initial.color);
  const [live, setLive] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<PixelWatcher>) => setW((x) => ({ ...x, ...p }));

  // Live colour under the configured coordinates while the editor is open.
  useEffect(() => {
    let alive = true;
    const tick = () => api.readPixel(w.x, w.y).then((c) => alive && setLive(c)).catch(() => {});
    tick();
    const id = window.setInterval(tick, 400);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [w.x, w.y]);

  const actionType = w.action.type;
  const setAction = (type: PixelAction["type"]) => {
    const a: PixelAction =
      type === "runMacro"
        ? { type, id: data.macros[0]?.id ?? "" }
        : type === "typeTemplate"
          ? { type, id: data.templates[0]?.id ?? "" }
          : type === "click"
            ? { type, button: "left" }
            : type === "pressKey"
              ? { type, key: { kind: "key", vk: 0x20 }, mods: 0 }
              : { type: "notify" };
    set({ action: a });
  };

  const submit = async () => {
    if (!isHex(w.color)) return onError("invalid_color");
    if ((w.action.type === "runMacro" || w.action.type === "typeTemplate") && !w.action.id) return onError("not_found");
    setSaving(true);
    try {
      const saved = await api.saveWatcher({ ...w, name: w.name.trim() || t("pixel.defaultName", { x: w.x, y: w.y }) });
      replaceInData("watchers", saved);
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
      width={560}
      title={initial.createdAt ? t("pixel.edit") : t("pixel.new")}
      description={t("pixel.editorDesc")}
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
        <TextInput value={w.name} onChange={(e) => set({ name: e.currentTarget.value })} placeholder={t("pixel.defaultName", { x: w.x, y: w.y })} className="w-64" />
      </Field>
      <Field label={t("pixel.position")} hint={t("pixel.positionHint")} stacked>
        <div className="flex items-center gap-2">
          <NumberInput value={w.x} min={-32000} max={32000} suffix="X" width={100} onChange={(x) => set({ x })} />
          <NumberInput value={w.y} min={-32000} max={32000} suffix="Y" width={100} onChange={(y) => set({ y })} />
          <PointPicker
            size="md"
            onPick={(p) => {
              set({ x: p.x, y: p.y, ...(p.color ? { color: p.color } : {}) });
              if (p.color) setHex(p.color);
            }}
          />
        </div>
      </Field>
      <Field label={t("pixel.targetColor")} hint={t("pixel.targetColorHint")} stacked>
        <div className="flex items-center gap-2">
          <Swatch color={isHex(w.color) ? w.color : null} size={34} />
          <TextInput
            value={hex}
            onChange={(e) => {
              const v = e.currentTarget.value.trim();
              setHex(v);
              const norm = v.startsWith("#") ? v : `#${v}`;
              if (isHex(norm)) set({ color: norm.toLowerCase() });
            }}
            className="w-28 font-mono"
          />
          <span className="mx-2 h-6 w-px bg-line" />
          <Swatch color={live} size={34} />
          <div className="text-[12px] leading-tight">
            <div className="text-fg-3">{t("pixel.now")}</div>
            <div className="font-mono text-fg-2">{live ?? "—"}</div>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={!live}
            onClick={() => {
              if (live) {
                set({ color: live });
                setHex(live);
              }
            }}
          >
            {t("pixel.useCurrent")}
          </Button>
        </div>
      </Field>
      <Field label={t("pixel.tolerance")} hint={t("pixel.toleranceHint")} stacked>
        <div className="flex items-center gap-4">
          <Slider className="flex-1" value={w.tolerance} min={0} max={120} onChange={(tolerance) => set({ tolerance })} />
          <span className="w-10 text-right text-[13px] font-medium text-fg tabular">{w.tolerance}</span>
        </div>
      </Field>
      <Field label={t("pixel.interval")} hint={t("pixel.intervalHint")}>
        <NumberInput value={w.intervalMs} min={20} max={60_000} onChange={(intervalMs) => set({ intervalMs })} suffix="ms" />
      </Field>
      <Field label={t("pixel.action")} stacked>
        <div className="flex flex-wrap items-center gap-2">
          <Select<PixelAction["type"]>
            width={210}
            value={actionType}
            onChange={setAction}
            options={[
              { value: "runMacro", label: t("pixel.actRunMacro") },
              { value: "typeTemplate", label: t("pixel.actType") },
              { value: "click", label: t("pixel.actClick") },
              { value: "pressKey", label: t("pixel.actKey") },
              { value: "notify", label: t("pixel.actNotify") },
            ]}
          />
          {w.action.type === "runMacro" && (
            <Select
              width={220}
              value={w.action.id || null}
              placeholder={t("pixel.noMacros")}
              onChange={(id) => set({ action: { type: "runMacro", id } })}
              options={data.macros.map((m) => ({ value: m.id, label: m.name || t("studio.untitled") }))}
            />
          )}
          {w.action.type === "typeTemplate" && (
            <Select
              width={220}
              value={w.action.id || null}
              placeholder={t("pixel.noTemplates")}
              onChange={(id) => set({ action: { type: "typeTemplate", id } })}
              options={data.templates.map((m) => ({ value: m.id, label: m.name || t("studio.untitled") }))}
            />
          )}
          {w.action.type === "click" && (
            <Select<MouseButton>
              width={160}
              value={w.action.button}
              onChange={(button) => set({ action: { type: "click", button } })}
              options={(["left", "right", "middle"] as MouseButton[]).map((b) => ({ value: b, label: t(`mouse.${b}`) }))}
            />
          )}
          {w.action.type === "pressKey" && (
            <KeyInput value={w.action.key} onChange={(key) => key && set({ action: { type: "pressKey", key, mods: 0 } })} />
          )}
        </div>
      </Field>
      <Field label={t("pixel.rearm")} hint={w.rearm ? t("pixel.rearmOn") : t("pixel.rearmOff")}>
        <Switch checked={w.rearm} onChange={(rearm) => set({ rearm })} />
      </Field>
      {w.rearm && (
        <Field label={t("pixel.cooldown")} hint={t("pixel.cooldownHint")}>
          <NumberInput value={w.cooldownMs} min={0} max={3_600_000} onChange={(cooldownMs) => set({ cooldownMs })} suffix="ms" />
        </Field>
      )}
    </Modal>
  );
}

export default function PixelDetection() {
  const t = useT();
  const lang = useLang();
  const data = useData();
  const onError = useErrorToast();
  const [editing, setEditing] = useState<PixelWatcher | null>(null);
  const [status, setStatus] = useState<Record<string, PixelStatus>>({});

  useEffect(() => {
    let alive = true;
    const tick = () => api.pixelStatus().then((s) => alive && setStatus(s)).catch(() => {});
    tick();
    const id = window.setInterval(tick, 500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const blank = (): PixelWatcher => ({
    id: uid(),
    name: "",
    enabled: true,
    x: 0,
    y: 0,
    color: "#ffffff",
    tolerance: 12,
    intervalMs: 100,
    action: { type: "notify" },
    rearm: true,
    cooldownMs: 1000,
    createdAt: 0,
  });

  const toggle = async (w: PixelWatcher, enabled: boolean) => {
    try {
      replaceInData("watchers", await api.saveWatcher({ ...w, enabled }));
    } catch (e) {
      onError(e);
    }
  };

  const remove = async (w: PixelWatcher) => {
    if (!(await confirm({ title: t("pixel.deleteTitle"), message: t("common.deleteMsg", { name: w.name }), confirmLabel: t("common.delete"), danger: true }))) return;
    removeFromData("watchers", w.id);
    api.deleteWatcher(w.id).catch(onError);
  };

  return (
    <>
      <PageHeader
        title={t("nav.pixel")}
        description={t("pixel.subtitle")}
        actions={
          <Button variant="primary" icon={LuPlus} onClick={() => setEditing(blank())}>
            {t("pixel.new")}
          </Button>
        }
      />
      <Card padded={false}>
        {data.watchers.length === 0 ? (
          <EmptyState
            icon={LuPipette}
            title={t("pixel.emptyTitle")}
            description={t("pixel.emptyDesc")}
            action={
              <Button variant="primary" icon={LuPlus} onClick={() => setEditing(blank())}>
                {t("pixel.new")}
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {data.watchers.map((w) => {
              const st = status[w.id];
              return (
                <div key={w.id} className={cx("flex items-center gap-4 px-4.5 py-3.5", !w.enabled && "opacity-60")}>
                  <div className="flex items-center gap-1.5">
                    <Swatch color={w.enabled ? (st?.color ?? null) : null} />
                    <span className="text-fg-3">→</span>
                    <Swatch color={w.color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium text-fg">{w.name}</span>
                      {w.enabled && st && (st.matched ? <Badge tone="success">{t("pixel.matching")}</Badge> : <Badge>{t("pixel.watching")}</Badge>)}
                      {!w.rearm && <Badge tone="accent">{t("pixel.oneShot")}</Badge>}
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-fg-3">
                      ({w.x}, {w.y}) · ±{w.tolerance} · {w.intervalMs} ms · {actionLabel(t, data, w.action)}
                    </div>
                  </div>
                  <div className="w-36 shrink-0 text-right text-[12px] text-fg-3">
                    {st?.lastFired ? t("pixel.firedAgo", { when: fmtRelative(lang, st.lastFired), n: st.firedCount }) : t("pixel.neverFired")}
                  </div>
                  <Switch checked={w.enabled} onChange={(v) => toggle(w, v)} />
                  <IconButton icon={LuPencil} size="sm" label={t("common.edit")} onClick={() => setEditing(w)} />
                  <IconButton icon={LuTrash2} size="sm" tone="danger" label={t("common.delete")} onClick={() => remove(w)} />
                </div>
              );
            })}
          </div>
        )}
      </Card>
      {editing && <Editor initial={editing} data={data} onClose={() => setEditing(null)} />}
    </>
  );
}
