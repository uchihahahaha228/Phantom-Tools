import { motion } from "motion/react";
import { LuChevronsUpDown, LuLayers } from "react-icons/lu";
import { cx } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { api } from "../../lib/ipc";
import { navigate, useApp, useData, type Page } from "../../lib/store";
import { NAV, SETTINGS_NAV, type NavItem } from "../../pages/shared";
import { Menu } from "../ui/Misc";

function Item({ item, active }: { item: NavItem; active: boolean }) {
  const t = useT();
  const running = useApp((s) => (item.kinds ? s.tasks.some((x) => item.kinds!.includes(x.kind)) : false));
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={() => navigate(item.page)}
      className={cx(
        "relative flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors duration-150",
        active ? "text-fg" : "text-fg-2 hover:bg-hover/60 hover:text-fg",
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: 0.22 }}
          className="absolute inset-0 rounded-md bg-accent/[0.13] ring-1 ring-accent/10 ring-inset"
        />
      )}
      <Icon className={cx("relative size-4 shrink-0", active ? "text-accent" : "text-fg-3")} />
      <span className="relative flex-1 truncate">{t(`nav.${item.page}`)}</span>
      {running && <span className="nx-pulse relative size-1.5 rounded-full bg-success" />}
    </button>
  );
}

function ProfileSwitcher() {
  const t = useT();
  const data = useData();
  const active = data.profiles.find((p) => p.id === data.activeProfile) ?? data.profiles[0];
  return (
    <Menu
      align="start"
      items={[
        ...data.profiles.map((p) => ({
          label: (
            <span className="flex w-full items-center justify-between gap-3">
              <span className="truncate">{p.name}</span>
              {p.id === active.id && <span className="size-1.5 rounded-full bg-accent" />}
            </span>
          ),
          onSelect: () => api.setActiveProfile(p.id),
        })),
        { label: "", divider: true, onSelect: () => {} },
        { label: t("profiles.manage"), icon: LuLayers, onSelect: () => navigate("profiles") },
      ]}
      trigger={(toggle) => (
        <button
          type="button"
          onClick={toggle}
          className="flex h-11 w-[208px] items-center gap-2.5 rounded-lg border border-line bg-panel px-2.5 text-left transition-colors hover:border-line-2"
        >
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-accent/15 text-[11px] font-semibold text-accent uppercase">
            {active.name.slice(0, 1)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10.5px] tracking-wide text-fg-3 uppercase">{t("profiles.active")}</span>
            <span className="block truncate text-[12.5px] font-medium text-fg">{active.name}</span>
          </span>
          <LuChevronsUpDown className="size-3.5 shrink-0 text-fg-3" />
        </button>
      )}
    />
  );
}

export function Sidebar() {
  const t = useT();
  const page = useApp((s) => s.page) as Page;
  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-r border-line bg-bg">
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-3">
        {NAV.map((g) => (
          <div key={g.group} className="mb-4">
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.08em] text-fg-3 uppercase">
              {t(`navGroup.${g.group}`)}
            </div>
            <div className="flex flex-col gap-0.5">
              {g.items.map((it) => (
                <Item key={it.page} item={it} active={page === it.page} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="flex flex-col gap-2 border-t border-line px-3 pt-3 pb-3">
        <Item item={SETTINGS_NAV} active={page === "settings"} />
        <ProfileSwitcher />
      </div>
    </aside>
  );
}
