import { LuArrowRight, LuArrowRightLeft, LuInfo, LuPlus, LuTrash2 } from "react-icons/lu";
import { Button, IconButton } from "../components/ui/Button";
import { KeyInput } from "../components/ui/Capture";
import { Card, CardHeader } from "../components/ui/Card";
import { Badge, EmptyState, PageHeader } from "../components/ui/Misc";
import { Switch } from "../components/ui/Switch";
import { cx, uid } from "../lib/format";
import { useT } from "../lib/i18n";
import { sameKey } from "../lib/keys";
import { updateProfile, useProfile } from "../lib/store";
import type { Remap } from "../lib/types";

export default function KeyRemapper() {
  const t = useT();
  const profile = useProfile();
  const cfg = profile.remap;

  const set = (patch: Partial<typeof cfg>) => updateProfile((p) => ({ ...p, remap: { ...p.remap, ...patch } }));
  const setMapping = (id: string, patch: Partial<Remap>) => set({ mappings: cfg.mappings.map((m) => (m.id === id ? { ...m, ...patch } : m)) });

  const duplicates = new Set(
    cfg.mappings
      .filter((m, i) => m.from && cfg.mappings.findIndex((x) => sameKey(x.from, m.from)) !== i)
      .map((m) => m.id),
  );
  const active = cfg.mappings.filter((m) => m.enabled && m.from).length;

  return (
    <>
      <PageHeader
        title={t("nav.remapper")}
        description={t("remap.subtitle", { profile: profile.name })}
        actions={
          <Button
            variant="primary"
            icon={LuPlus}
            onClick={() => set({ mappings: [...cfg.mappings, { id: uid(), from: null, to: null, enabled: true }] })}
          >
            {t("remap.add")}
          </Button>
        }
      />

      <Card className="mb-3.5">
        <div className="flex items-center gap-4">
          <div
            className={cx(
              "inline-flex size-9 shrink-0 items-center justify-center rounded-lg",
              cfg.enabled ? "bg-success/12 text-success" : "bg-panel-2 text-fg-3",
            )}
          >
            <LuArrowRightLeft className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-medium text-fg">{cfg.enabled ? t("remap.on") : t("remap.off")}</div>
            <div className="text-[12.5px] text-fg-3">{t("remap.onDesc", { n: active })}</div>
          </div>
          <Switch checked={cfg.enabled} onChange={(enabled) => set({ enabled })} label={t("remap.toggle")} />
        </div>
      </Card>

      <Card>
        <CardHeader title={t("remap.mappings")} description={t("remap.mappingsDesc")} />
        {cfg.mappings.length === 0 ? (
          <EmptyState icon={LuArrowRightLeft} title={t("remap.emptyTitle")} description={t("remap.emptyDesc")} />
        ) : (
          <div className="flex flex-col gap-1.5">
            {cfg.mappings.map((m) => (
              <div
                key={m.id}
                className={cx(
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                  m.enabled ? "border-line bg-panel-2/50" : "border-line/60 bg-transparent opacity-70",
                )}
              >
                <KeyInput value={m.from} excludeLeft onChange={(from) => setMapping(m.id, { from })} width={200} />
                <LuArrowRight className="size-4 shrink-0 text-fg-3" />
                <KeyInput
                  value={m.to}
                  allowNone
                  noneLabel={t("remap.disabledKey")}
                  onChange={(to) => setMapping(m.id, { to })}
                  width={200}
                />
                <div className="flex min-w-0 flex-1 justify-start">
                  {duplicates.has(m.id) && <Badge tone="warning">{t("remap.duplicate")}</Badge>}
                  {!m.from && <Badge>{t("remap.incomplete")}</Badge>}
                  {m.from && !m.to && <Badge tone="danger">{t("remap.blocks")}</Badge>}
                </div>
                <Switch size="sm" checked={m.enabled} onChange={(enabled) => setMapping(m.id, { enabled })} />
                <IconButton
                  icon={LuTrash2}
                  size="sm"
                  tone="danger"
                  label={t("common.remove")}
                  onClick={() => set({ mappings: cfg.mappings.filter((x) => x.id !== m.id) })}
                />
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-panel-2/60 px-3.5 py-3 text-[12px] leading-relaxed text-fg-3">
          <LuInfo className="mt-0.5 size-3.5 shrink-0 text-accent" />
          <span>{t("remap.note")}</span>
        </div>
      </Card>
    </>
  );
}
