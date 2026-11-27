import { Reorder, useDragControls } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import {
  LuCircleDot,
  LuCopy,
  LuEllipsis,
  LuFileDown,
  LuGripVertical,
  LuPlus,
  LuRepeat,
  LuSlidersHorizontal,
  LuSquare,
  LuStar,
  LuTrash2,
  LuWandSparkles,
  LuWorkflow,
} from "react-icons/lu";
import { save } from "@tauri-apps/plugin-dialog";
import { Button, IconButton } from "../components/ui/Button";
import { HotkeyInput, KeyInput, PointPicker, useErrorToast } from "../components/ui/Capture";
import { Card, CardHeader, Divider, Field } from "../components/ui/Card";
import { Checkbox, NumberInput, TextArea, TextInput } from "../components/ui/Inputs";
import { Badge, EmptyState, Menu, PageHeader } from "../components/ui/Misc";
import { confirm } from "../components/ui/Modal";
import { LiveStrip, RunButton } from "../components/ui/RunControls";
import { Segmented } from "../components/ui/Segmented";
import { Select } from "../components/ui/Select";
import { Slider } from "../components/ui/Slider";
import { Switch } from "../components/ui/Switch";
import { cx, fmtDuration, uid } from "../lib/format";
import { useT } from "../lib/i18n";
import { api, currentWindow } from "../lib/ipc";
import { getState, onRecordedSteps, removeFromData, replaceInData, scheduleSave, setState, toast, useApp, useData } from "../lib/store";
import { MOD_ALT, MOD_CTRL, MOD_SHIFT, MOD_WIN, type Macro, type MacroActionType, type MacroStep, type MouseButton } from "../lib/types";
import { hotkeyLabel } from "../lib/keys";
import { ADDABLE, describe, newStep, STEP_ICON, stepDuration } from "./macroSteps";

function saveLater(id: string) {
  scheduleSave(`macro:${id}`, 300, () => {
    const m = getState().data?.macros.find((x) => x.id === id);
    return m ? api.saveMacro(m) : undefined;
  });
}

function newMacro(name: string): Macro {
  const now = Date.now();
  return {
    id: uid(),
    name,
    category: "",
    favorite: false,
    steps: [],
    loops: 1,
    loopDelayMs: 0,
    speed: 1,
    hotkey: null,
    createdAt: now,
    updatedAt: now,
    lastRun: null,
    runCount: 0,
  };
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

function TimelineBar({ steps, selected, onSelect }: { steps: MacroStep[]; selected: string | null; onSelect: (id: string) => void }) {
  const total = steps.reduce((a, s) => a + stepDuration(s), 0);
  const eps = Math.max(total / 90, 15);
  return (
    <div>
      <div className="flex h-9 w-full gap-[2px] overflow-hidden rounded-lg border border-line bg-panel-2 p-[3px]">
        {steps.map((s) => {
          const d = stepDuration(s);
          const isDelay = s.type === "delay";
          return (
            <button
              key={s.id}
              type="button"
              title={fmtDuration(d)}
              onClick={() => onSelect(s.id)}
              style={{ flexGrow: d + eps, flexBasis: 0 }}
              className={cx(
                "min-w-[3px] rounded-[4px] transition-[opacity,box-shadow] duration-150",
                !s.enabled && "opacity-30",
                isDelay
                  ? "bg-[repeating-linear-gradient(135deg,var(--c-line-2)_0_4px,transparent_4px_8px)]"
                  : "bg-accent/80 hover:bg-accent",
                s.id === selected && "ring-2 ring-fg/80",
              )}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-fg-3 tabular">
        <span>0 s</span>
        <span>{fmtDuration(total / 2)}</span>
        <span>{fmtDuration(total)}</span>
      </div>
    </div>
  );
}

function StepRow({
  step,
  index,
  selected,
  onSelect,
  onToggle,
  onDuplicate,
  onRemove,
}: {
  step: MacroStep;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onToggle: (v: boolean) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const controls = useDragControls();
  const Icon = STEP_ICON[step.type];
  const isDelay = step.type === "delay";
  return (
    <Reorder.Item
      value={step}
      dragListener={false}
      dragControls={controls}
      transition={{ duration: 0.18 }}
      onClick={onSelect}
      className={cx(
        "group relative flex items-center gap-2 rounded-lg border py-1.5 pr-1.5 pl-1 transition-colors duration-150",
        selected ? "border-accent/45 bg-accent/[0.09]" : "border-transparent hover:bg-hover/60",
        isDelay && !selected && "opacity-80",
      )}
    >
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        className="inline-flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-fg-3 opacity-50 group-hover:opacity-100 active:cursor-grabbing"
        aria-label={t("common.drag")}
      >
        <LuGripVertical className="size-3.5" />
      </button>
      <span className="w-6 shrink-0 text-right text-[11px] text-fg-3 tabular">{index + 1}</span>
      <span
        className={cx(
          "inline-flex size-7 shrink-0 items-center justify-center rounded-md",
          isDelay ? "bg-panel-2 text-fg-3" : "bg-accent/12 text-accent",
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className={cx("min-w-0 flex-1 truncate text-[13px]", step.enabled ? "text-fg" : "text-fg-3 line-through")}>
        {describe(t, step)}
      </span>
      <span onClick={(e) => e.stopPropagation()} className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <IconButton icon={LuCopy} size="sm" label={t("common.duplicate")} onClick={onDuplicate} />
        <IconButton icon={LuTrash2} size="sm" tone="danger" label={t("common.remove")} onClick={onRemove} />
      </span>
      <span onClick={(e) => e.stopPropagation()} className="px-1.5">
        <Checkbox checked={step.enabled} onChange={onToggle} label={t("studio.enabled")} />
      </span>
    </Reorder.Item>
  );
}

// ---------------------------------------------------------------------------
// Inspector
// ---------------------------------------------------------------------------

const MODS = [
  { bit: MOD_CTRL, label: "Ctrl" },
  { bit: MOD_ALT, label: "Alt" },
  { bit: MOD_SHIFT, label: "Shift" },
  { bit: MOD_WIN, label: "Win" },
];

function Inspector({ step, onChange }: { step: MacroStep; onChange: (s: MacroStep) => void }) {
  const t = useT();
  const set = (patch: Partial<MacroStep>) => onChange({ ...step, ...patch } as MacroStep);
  const buttonSelect = (value: MouseButton) => (
    <Select<MouseButton>
      width={150}
      value={value}
      onChange={(button) => set({ button } as Partial<MacroStep>)}
      options={(["left", "right", "middle", "x1", "x2"] as MouseButton[]).map((b) => ({ value: b, label: t(`mouse.${b}`) }))}
    />
  );
  const positionFields = (pos: { x: number; y: number } | null) => (
    <>
      <Field label={t("studio.fixedPos")} hint={t("studio.fixedPosHint")}>
        <Switch checked={!!pos} onChange={(v) => set({ pos: v ? { x: 0, y: 0 } : null } as Partial<MacroStep>)} />
      </Field>
      {pos && (
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <NumberInput value={pos.x} min={-32000} max={32000} suffix="X" width={96} onChange={(x) => set({ pos: { ...pos, x } } as Partial<MacroStep>)} />
          <NumberInput value={pos.y} min={-32000} max={32000} suffix="Y" width={96} onChange={(y) => set({ pos: { ...pos, y } } as Partial<MacroStep>)} />
          <PointPicker size="sm" variant="ghost" label={t("pick.short")} onPick={(p) => set({ pos: { x: p.x, y: p.y } } as Partial<MacroStep>)} />
        </div>
      )}
    </>
  );

  switch (step.type) {
    case "keyTap":
      return (
        <>
          <Field label={t("studio.key")}>
            <KeyInput value={step.key} onChange={(key) => key && set({ key })} width={160} />
          </Field>
          <Field label={t("kp.modifiers")} stacked>
            <div className="flex gap-1.5">
              {MODS.map((m) => (
                <button
                  key={m.bit}
                  type="button"
                  onClick={() => set({ mods: step.mods ^ m.bit })}
                  className={cx(
                    "h-7 rounded-md border px-2.5 text-[12px] font-medium transition-colors",
                    step.mods & m.bit ? "border-accent/40 bg-accent/12 text-accent" : "border-line bg-panel-2 text-fg-3 hover:text-fg",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t("kp.hold")}>
            <NumberInput value={step.holdMs} min={0} max={60_000} onChange={(holdMs) => set({ holdMs })} suffix="ms" width={110} />
          </Field>
        </>
      );
    case "keyDown":
    case "keyUp":
      return (
        <Field label={t("studio.key")}>
          <KeyInput value={step.key} onChange={(key) => key && set({ key })} width={160} />
        </Field>
      );
    case "click":
      return (
        <>
          <Field label={t("ac.button")}>{buttonSelect(step.button)}</Field>
          <Field label={t("ac.double")}>
            <Switch checked={step.double} onChange={(double) => set({ double })} />
          </Field>
          {positionFields(step.pos)}
        </>
      );
    case "mouseDown":
    case "mouseUp":
      return (
        <>
          <Field label={t("ac.button")}>{buttonSelect(step.button)}</Field>
          {positionFields(step.pos)}
        </>
      );
    case "move":
      return (
        <div className="flex flex-wrap items-center gap-2 py-2">
          <NumberInput value={step.x} min={-32000} max={32000} suffix="X" width={96} onChange={(x) => set({ x })} />
          <NumberInput value={step.y} min={-32000} max={32000} suffix="Y" width={96} onChange={(y) => set({ y })} />
          <PointPicker size="sm" variant="ghost" label={t("pick.short")} onPick={(p) => set({ x: p.x, y: p.y })} />
        </div>
      );
    case "scroll":
      return (
        <>
          <Field label={t("studio.scrollAmount")} hint={t("studio.scrollHint")}>
            <NumberInput value={step.amount} min={-100} max={100} onChange={(amount) => set({ amount })} width={96} />
          </Field>
          <Field label={t("studio.horizontal")}>
            <Switch checked={step.horizontal} onChange={(horizontal) => set({ horizontal })} />
          </Field>
        </>
      );
    case "delay":
      return (
        <>
          <Field label={t("studio.duration")}>
            <NumberInput value={step.ms} min={0} max={86_400_000} onChange={(ms) => set({ ms })} suffix="ms" width={120} />
          </Field>
          <Slider value={Math.min(Math.max(step.ms, 1), 10_000)} min={1} max={10_000} log onChange={(ms) => set({ ms: Math.round(ms) })} format={(v) => `${Math.round(v)} ms`} />
        </>
      );
    case "text":
      return (
        <Field label={t("studio.text")} hint={t("studio.textHint")} stacked>
          <TextArea rows={5} value={step.text} onChange={(e) => set({ text: e.currentTarget.value })} className="w-full font-mono text-[12.5px]" />
        </Field>
      );
  }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function MacroStudio() {
  const t = useT();
  const data = useData();
  const onError = useErrorToast();
  const recording = useApp((s) => s.recording);
  const storeId = useApp((s) => s.studioMacroId);
  const macroId = storeId && data.macros.some((m) => m.id === storeId) ? storeId : (data.macros[0]?.id ?? null);
  const macro = data.macros.find((m) => m.id === macroId) ?? null;
  const [selected, setSelected] = useState<string | null>(null);

  const selectedStep = macro?.steps.find((s) => s.id === selected) ?? null;

  const update = (patch: Partial<Macro>) => {
    if (!macro) return;
    replaceInData("macros", { ...macro, ...patch });
    saveLater(macro.id);
  };
  const setSteps = (steps: MacroStep[]) => update({ steps });

  // Steps coming back from a recording stopped with the global shortcut.
  useEffect(() => {
    onRecordedSteps((steps) => {
      const m = getState().data?.macros.find((x) => x.id === macroId);
      if (!m || steps.length === 0) return;
      replaceInData("macros", { ...m, steps: [...m.steps, ...steps] });
      saveLater(m.id);
      setSelected(steps[0].id);
      toast("success", t("studio.recorded", { n: steps.length }));
    });
    return () => onRecordedSteps(null);
  }, [macroId, onError, t]);

  const create = () => {
    const m = newMacro(t("studio.newName"));
    replaceInData("macros", m);
    setState({ studioMacroId: m.id });
    setSelected(null);
    api.saveMacro(m).catch(onError);
  };

  const toggleRecording = async () => {
    try {
      if (recording.active) {
        const steps = await api.stopRecording(true);
        if (macro && steps.length) {
          setSteps([...macro.steps, ...steps]);
          setSelected(steps[0].id);
          toast("success", t("studio.recorded", { n: steps.length }));
        } else if (!steps.length) {
          toast("warning", t("studio.recordEmpty"));
        }
        return;
      }
      await api.startRecording();
      const hk = data.settings.recordHotkey;
      toast("info", hk ? t("studio.recordingHint", { key: hotkeyLabel(hk) }) : t("studio.recordingHintNoKey"), 5000);
      setTimeout(() => currentWindow().minimize().catch(() => {}), 400);
    } catch (e) {
      onError(e);
    }
  };

  const insert = (type: MacroActionType) => {
    if (!macro) return;
    const step = newStep(type);
    const idx = selectedStep ? macro.steps.findIndex((s) => s.id === selectedStep.id) + 1 : macro.steps.length;
    const steps = [...macro.steps.slice(0, idx), step, ...macro.steps.slice(idx)];
    setSteps(steps);
    setSelected(step.id);
  };

  const remove = async () => {
    if (!macro) return;
    if (!(await confirm({ title: t("studio.deleteTitle"), message: t("common.deleteMsg", { name: macro.name }), confirmLabel: t("common.delete"), danger: true }))) return;
    removeFromData("macros", macro.id);
    setState({ studioMacroId: null });
    api.deleteMacro(macro.id).catch(onError);
  };

  const exportMacro = async () => {
    if (!macro) return;
    const path = await save({ defaultPath: `${macro.name || "macro"}.phantom-macro.json`, filters: [{ name: "Phantom macro", extensions: ["json"] }] });
    if (!path) return;
    api.exportMacros([macro.id], path).then(() => toast("success", t("common.exported")), onError);
  };

  const duplicate = async () => {
    if (!macro) return;
    try {
      const copy = await api.duplicateMacro(macro.id, t("common.copySuffix"));
      replaceInData("macros", copy);
      setState({ studioMacroId: copy.id });
    } catch (e) {
      onError(e);
    }
  };

  const scaleDelays = (f: number) =>
    macro && setSteps(macro.steps.map((s) => (s.type === "delay" ? { ...s, ms: Math.max(0, Math.round(s.ms * f)) } : s)));

  const totals = useMemo(() => {
    if (!macro) return { ms: 0, actions: 0 };
    return {
      ms: macro.steps.reduce((a, s) => a + stepDuration(s), 0) / (macro.speed || 1),
      actions: macro.steps.filter((s) => s.type !== "delay" && s.enabled).length,
    };
  }, [macro]);

  const recordButton = (
    <Button
      variant={recording.active ? "danger" : "secondary"}
      size="lg"
      icon={recording.active ? LuSquare : LuCircleDot}
      onClick={toggleRecording}
      disabled={!macro && !recording.active}
      className={cx(!recording.active && "[&_svg]:text-danger")}
    >
      {recording.active ? t("studio.stopRecording", { n: recording.events }) : t("studio.record")}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={t("nav.studio")}
        description={t("studio.subtitle")}
        actions={
          <>
            {data.macros.length > 0 && (
              <Select
                width={220}
                value={macroId}
                onChange={(id) => {
                  setState({ studioMacroId: id });
                  setSelected(null);
                }}
                options={data.macros.map((m) => ({ value: m.id, label: m.name || t("studio.untitled"), hint: m.category || undefined }))}
              />
            )}
            <Button icon={LuPlus} onClick={create}>
              {t("studio.new")}
            </Button>
          </>
        }
      />

      {!macro ? (
        <Card>
          <EmptyState
            icon={LuWorkflow}
            title={t("studio.emptyTitle")}
            description={t("studio.emptyDesc")}
            action={
              <Button variant="primary" icon={LuPlus} onClick={create}>
                {t("studio.new")}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="mb-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <TextInput
                value={macro.name}
                placeholder={t("studio.namePlaceholder")}
                onChange={(e) => update({ name: e.currentTarget.value })}
                className="h-10 min-w-[180px] flex-1 text-[14px] font-medium"
              />
              <TextInput
                value={macro.category}
                placeholder={t("common.category")}
                onChange={(e) => update({ category: e.currentTarget.value })}
                className="h-10 w-40"
              />
              <IconButton
                icon={LuStar}
                label={macro.favorite ? t("library.unfavorite") : t("library.favorite")}
                onClick={() => update({ favorite: !macro.favorite })}
                className={cx("size-10", macro.favorite && "text-warning [&_svg]:fill-current")}
              />
              {recordButton}
              <RunButton target={{ kind: "macro", id: macro.id }} hotkey={macro.hotkey} disabled={macro.steps.length === 0} />
              <Menu
                items={[
                  { label: t("common.duplicate"), icon: LuCopy, onSelect: duplicate },
                  { label: t("common.export"), icon: LuFileDown, onSelect: exportMacro },
                  { label: "", divider: true, onSelect: () => {} },
                  { label: t("common.delete"), icon: LuTrash2, danger: true, onSelect: remove },
                ]}
                trigger={(toggle) => <IconButton icon={LuEllipsis} label={t("common.more")} onClick={toggle} className="size-10" />}
              />
            </div>
          </Card>
          <LiveStrip target={{ kind: "macro", id: macro.id }} unit={t("common.actions")} />

          <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_310px]">
            <Card>
              <CardHeader
                title={t("studio.timeline")}
                description={t("studio.timelineDesc", { n: macro.steps.length, actions: totals.actions, time: fmtDuration(totals.ms) })}
                action={
                  <Menu
                    items={ADDABLE.map((type) => ({ label: t(`step.${type}`), icon: STEP_ICON[type], onSelect: () => insert(type) }))}
                    trigger={(toggle) => (
                      <Button size="sm" variant="primary" icon={LuPlus} onClick={toggle}>
                        {t("studio.addAction")}
                      </Button>
                    )}
                  />
                }
              />
              {macro.steps.length === 0 ? (
                <EmptyState icon={LuCircleDot} title={t("studio.noStepsTitle")} description={t("studio.noStepsDesc")} className="py-10" />
              ) : (
                <>
                  <TimelineBar steps={macro.steps} selected={selected} onSelect={setSelected} />
                  <Divider className="my-4" />
                  <Reorder.Group axis="y" values={macro.steps} onReorder={setSteps} className="flex max-h-[520px] flex-col gap-0.5 overflow-y-auto pr-1">
                    {macro.steps.map((s, i) => (
                      <StepRow
                        key={s.id}
                        step={s}
                        index={i}
                        selected={s.id === selected}
                        onSelect={() => setSelected(s.id)}
                        onToggle={(enabled) => setSteps(macro.steps.map((x) => (x.id === s.id ? { ...x, enabled } : x)))}
                        onDuplicate={() => {
                          const copy = { ...s, id: uid() };
                          setSteps([...macro.steps.slice(0, i + 1), copy, ...macro.steps.slice(i + 1)]);
                          setSelected(copy.id);
                        }}
                        onRemove={() => {
                          setSteps(macro.steps.filter((x) => x.id !== s.id));
                          if (selected === s.id) setSelected(null);
                        }}
                      />
                    ))}
                  </Reorder.Group>
                </>
              )}
            </Card>

            <div className="flex flex-col gap-3.5">
              <Card>
                <CardHeader
                  icon={LuSlidersHorizontal}
                  title={selectedStep ? t(`step.${selectedStep.type}`) : t("studio.inspector")}
                  description={selectedStep ? undefined : t("studio.inspectorDesc")}
                  action={selectedStep && <Badge>#{macro.steps.findIndex((s) => s.id === selectedStep.id) + 1}</Badge>}
                />
                {selectedStep && (
                  <Inspector
                    key={selectedStep.id}
                    step={selectedStep}
                    onChange={(ns) => setSteps(macro.steps.map((s) => (s.id === ns.id ? ns : s)))}
                  />
                )}
              </Card>

              <Card>
                <CardHeader icon={LuRepeat} title={t("studio.playback")} />
                <Field label={t("studio.loops")} hint={t("mc.loopsHint")}>
                  <NumberInput value={macro.loops} min={0} max={1_000_000} onChange={(loops) => update({ loops })} suffix="×" width={100} />
                </Field>
                <Field label={t("mc.loopDelay")}>
                  <NumberInput value={macro.loopDelayMs} min={0} max={3_600_000} onChange={(loopDelayMs) => update({ loopDelayMs })} suffix="ms" width={100} />
                </Field>
                <Field label={t("studio.speed")} stacked>
                  <Segmented
                    full
                    size="sm"
                    value={String(macro.speed)}
                    onChange={(v) => update({ speed: Number(v) })}
                    options={["0.25", "0.5", "1", "1.5", "2", "4"].map((v) => ({ value: v, label: `${v}×` }))}
                  />
                </Field>
                <Field label={t("common.shortcut")}>
                  <HotkeyInput owner={{ kind: "macro", id: macro.id }} value={macro.hotkey} width={170} />
                </Field>
              </Card>

              <Card>
                <CardHeader icon={LuWandSparkles} title={t("studio.tools")} />
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" onClick={() => scaleDelays(0.5)}>
                    {t("studio.delaysHalf")}
                  </Button>
                  <Button size="sm" onClick={() => scaleDelays(2)}>
                    {t("studio.delaysDouble")}
                  </Button>
                  <Button size="sm" onClick={() => macro && setSteps(macro.steps.filter((s) => !(s.type === "delay" && s.ms < 30)))}>
                    {t("studio.dropShortDelays")}
                  </Button>
                  <Button size="sm" onClick={() => macro && setSteps(macro.steps.filter((s) => s.type !== "move"))}>
                    {t("studio.dropMoves")}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    className="col-span-2"
                    disabled={macro.steps.length === 0}
                    onClick={async () => {
                      if (await confirm({ title: t("studio.clearTitle"), message: t("studio.clearMsg"), confirmLabel: t("studio.clear"), danger: true })) {
                        setSteps([]);
                        setSelected(null);
                      }
                    }}
                  >
                    {t("studio.clear")}
                  </Button>
                </div>
              </Card>
            </div>
          </div>
        </>
      )}
    </>
  );
}
