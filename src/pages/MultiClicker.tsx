import { Reorder, useDragControls } from "motion/react";
import { LuCrosshair, LuGripVertical, LuListOrdered, LuPower, LuRepeat, LuTrash2 } from "react-icons/lu";
import { IconButton } from "../components/ui/Button";
import { HotkeyInput, PointPicker } from "../components/ui/Capture";
import { Card, CardHeader, Field } from "../components/ui/Card";
import { NumberInput } from "../components/ui/Inputs";
import { EmptyState, PageHeader } from "../components/ui/Misc";
import { LiveStrip, RunButton } from "../components/ui/RunControls";
import { Select } from "../components/ui/Select";
import { Switch } from "../components/ui/Switch";
import { fmtDuration, uid } from "../lib/format";
import { useT } from "../lib/i18n";
import { updateProfile, useProfile } from "../lib/store";
import type { ClickPoint, ClickType, MouseButton, MultiClickerConfig } from "../lib/types";

function useConfig(): [MultiClickerConfig, (p: Partial<MultiClickerConfig>) => void] {
  const profile = useProfile();
  return [profile.multiclicker, (patch) => updateProfile((p) => ({ ...p, multiclicker: { ...p.multiclicker, ...patch } }))];
}

function PointRow({
  point,
  index,
  onChange,
  onRemove,
}: {
  point: ClickPoint;
  index: number;
  onChange: (p: ClickPoint) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={point}
      dragListener={false}
      dragControls={controls}
      transition={{ duration: 0.2 }}
      className="relative flex items-center gap-2 rounded-lg border border-line bg-panel-2/60 py-2 pr-2 pl-1.5"
    >
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        className="inline-flex h-7 w-5 cursor-grab touch-none items-center justify-center text-fg-3 hover:text-fg-2 active:cursor-grabbing"
        aria-label={t("common.drag")}
      >
        <LuGripVertical className="size-4" />
      </button>
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-accent/12 text-[11.5px] font-semibold text-accent tabular">
        {index + 1}
      </span>
      <NumberInput value={point.x} min={-32000} max={32000} suffix="X" width={100} onChange={(x) => onChange({ ...point, x })} />
      <NumberInput value={point.y} min={-32000} max={32000} suffix="Y" width={100} onChange={(y) => onChange({ ...point, y })} />
      <Select<MouseButton>
        width={120}
        value={point.button}
        onChange={(button) => onChange({ ...point, button })}
        options={[
          { value: "left", label: t("mouse.left") },
          { value: "right", label: t("mouse.right") },
          { value: "middle", label: t("mouse.middle") },
        ]}
      />
      <Select<ClickType>
        width={110}
        value={point.clickType}
        onChange={(clickType) => onChange({ ...point, clickType })}
        options={[
          { value: "single", label: t("ac.single") },
          { value: "double", label: t("ac.double") },
        ]}
      />
      <NumberInput value={point.delayMs} min={0} max={3_600_000} suffix="ms" width={112} onChange={(delayMs) => onChange({ ...point, delayMs })} />
      <span className="flex-1" />
      <PointPicker size="sm" variant="ghost" label={t("mc.repick")} onPick={(p) => onChange({ ...point, x: p.x, y: p.y })} />
      <IconButton icon={LuTrash2} size="sm" tone="danger" label={t("common.remove")} onClick={onRemove} />
    </Reorder.Item>
  );
}

export default function MultiClicker() {
  const t = useT();
  const [c, set] = useConfig();
  const cycle = c.points.reduce((a, p) => a + p.delayMs, 0);

  const add = (x: number, y: number) =>
    set({ points: [...c.points, { id: uid(), x, y, button: "left", clickType: "single", delayMs: 250 }] });

  return (
    <>
      <PageHeader
        title={t("nav.multiclicker")}
        description={t("mc.subtitle")}
        actions={<RunButton target={{ kind: "multiClicker" }} hotkey={c.hotkey} disabled={c.points.length === 0} />}
      />
      <LiveStrip target={{ kind: "multiClicker" }} unit={t("ac.clicks")} />

      <Card className="mb-3.5">
        <CardHeader
          icon={LuListOrdered}
          title={t("mc.sequence")}
          description={c.points.length ? t("mc.sequenceDesc", { n: c.points.length, time: fmtDuration(cycle) }) : t("mc.sequenceEmptyDesc")}
          action={<PointPicker size="sm" variant="primary" label={t("mc.addPoint")} onPick={(p) => add(p.x, p.y)} />}
        />
        {c.points.length === 0 ? (
          <EmptyState icon={LuCrosshair} title={t("mc.emptyTitle")} description={t("mc.emptyDesc")} />
        ) : (
          <>
            <div className="mb-2 flex items-center gap-2 pl-[62px] text-[11px] font-medium tracking-wide text-fg-3 uppercase">
              <span className="w-[100px]">X</span>
              <span className="w-[100px]">Y</span>
              <span className="w-[120px]">{t("ac.button")}</span>
              <span className="w-[110px]">{t("ac.type")}</span>
              <span className="w-[112px]">{t("mc.delayAfter")}</span>
            </div>
            <Reorder.Group axis="y" values={c.points} onReorder={(points: ClickPoint[]) => set({ points })} className="flex flex-col gap-1.5">
              {c.points.map((p, i) => (
                <PointRow
                  key={p.id}
                  point={p}
                  index={i}
                  onChange={(np) => set({ points: c.points.map((q) => (q.id === p.id ? np : q)) })}
                  onRemove={() => set({ points: c.points.filter((q) => q.id !== p.id) })}
                />
              ))}
            </Reorder.Group>
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <Card>
          <CardHeader icon={LuRepeat} title={t("mc.repeat")} />
          <Field label={t("mc.loops")} hint={t("mc.loopsHint")}>
            <NumberInput value={c.loops} min={0} max={1_000_000} onChange={(loops) => set({ loops })} suffix="×" />
          </Field>
          <Field label={t("mc.loopDelay")}>
            <NumberInput value={c.loopDelayMs} min={0} max={3_600_000} onChange={(loopDelayMs) => set({ loopDelayMs })} suffix="ms" />
          </Field>
          <Field label={t("mc.restore")} hint={t("mc.restoreHint")}>
            <Switch checked={c.restoreCursor} onChange={(restoreCursor) => set({ restoreCursor })} />
          </Field>
        </Card>
        <Card>
          <CardHeader icon={LuPower} title={t("ac.activation")} description={t("activation.toggleDesc")} />
          <Field label={t("common.shortcut")}>
            <HotkeyInput owner={{ kind: "multiClicker" }} value={c.hotkey} />
          </Field>
        </Card>
      </div>
    </>
  );
}
