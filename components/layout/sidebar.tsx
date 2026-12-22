"use client";

import { useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Building2,
  ChevronDown,
  ChevronsLeft,
  CircleDollarSign,
  ClipboardList,
  FileText,
  Gauge,
  LifeBuoy,
  Map,
  Menu,
  PanelLeftClose,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  TrendingUp,
  Upload,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/components/auth/auth-provider";
import { useT } from "@/components/i18n/language-provider";
import { useNotifications } from "./use-notifications";
import { HelpDialog } from "./help-dialog";

/** Opens the topbar search (Ctrl + K) from anywhere, e.g. the sidebar. */
export const OPEN_SEARCH_EVENT = "fleetpulse:open-search";
const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));

type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  permission: string;
  /** One line shown in the tooltip when the sidebar is closed. */
  hint: string;
  /** What the badge number means, e.g. "{count} invoices overdue". */
  countText?: string;
};

const operations: NavItem[] = [
  { label: "Dashboard", href: "/", icon: Gauge, permission: "nav.control_tower", hint: "Today's work and money at a glance" },
  { label: "Shipments", href: "/shipments", icon: Boxes, permission: "nav.shipments", hint: "Bookings, bilty and delivery status", countText: "{count} bookings in progress" },
  { label: "Live tracking", href: "/tracking", icon: Map, permission: "nav.tracking", hint: "Where every truck is right now" },
  { label: "Trip planning", href: "/routes", icon: ClipboardList, permission: "nav.routes", hint: "Give bookings a truck and driver", countText: "{count} bookings without a truck" },
];
const management: NavItem[] = [
  { label: "Vehicles", href: "/fleet", icon: Truck, permission: "nav.fleet", hint: "Trucks, papers and status" },
  { label: "Drivers", href: "/drivers", icon: Users, permission: "nav.drivers", hint: "Drivers, licences and duty" },
  { label: "Customer CRM", href: "/clients", icon: Building2, permission: "nav.clients", hint: "Customers, contacts and balances" },
  { label: "Maintenance", href: "/maintenance/workshop", icon: Wrench, permission: "nav.maintenance", hint: "Truck service and repairs", countText: "{count} services due" },
  { label: "Fuel & expenses", href: "/expenses", icon: CircleDollarSign, permission: "nav.expenses", hint: "Diesel, tolls and trip costs" },
  { label: "Invoices & payments", href: "/invoices", icon: FileText, permission: "nav.invoices", hint: "Bills, payments and receipts", countText: "{count} invoices overdue" },
];
const intelligence: NavItem[] = [
  { label: "Reports", href: "/analytics", icon: BarChart3, permission: "nav.analytics", hint: "Business reports and charts" },
  { label: "Trip profit", href: "/profit", icon: TrendingUp, permission: "nav.profit", hint: "Profit or loss of each trip" },
  { label: "Safety & documents", href: "/compliance", icon: ShieldCheck, permission: "nav.compliance", hint: "Expiring papers and problems", countText: "{count} open problems" },
  { label: "Excel upload", href: "/import", icon: Upload, permission: "data.import", hint: "Add many records from Excel" },
];

type Tip = { label: string; hint?: string; count?: string; top: number };
type ShowTip = (tip: Omit<Tip, "top">, element: HTMLElement) => void;

/** Tooltip handlers for an item in the closed (icon-only) sidebar. */
function tipProps(rail: boolean, tip: Omit<Tip, "top">, showTip: ShowTip, hideTip: () => void) {
  if (!rail) return {};
  return {
    onMouseEnter: (event: React.MouseEvent<HTMLElement>) => showTip(tip, event.currentTarget),
    onFocus: (event: React.FocusEvent<HTMLElement>) => showTip(tip, event.currentTarget),
    onMouseLeave: hideTip,
    onBlur: hideTip,
  };
}

function NavGroup({
  label,
  items,
  permissions,
  rail,
  first,
  showTip,
  hideTip,
  onNavigate,
}: {
  label: string;
  items: NavItem[];
  permissions: string[];
  rail: boolean;
  first: boolean;
  showTip: ShowTip;
  hideTip: () => void;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(true);
  const { counts } = useNotifications();
  const t = useT();
  const visible = items.filter((item) => permissions.includes(item.permission));
  if (!visible.length) return null;
  const id = `nav-${label.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <section className={rail ? cn(!first && "mt-2 border-t border-(--fp-ln-e8f0ed) pt-2") : "mb-4"} aria-labelledby={rail ? undefined : id} aria-label={rail ? t(label) : undefined}>
      {!rail && (
        <button
          id={id}
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="mb-1 flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[.14em] text-(--fp-tx-8aa098) transition hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-36574e)"
        >
          <span>{t(label)}</span>
          <ChevronDown size={13} className={cn("transition-transform", !open && "-rotate-90 rtl:rotate-90")} />
        </button>
      )}
      <nav
        aria-label={t("{group} navigation", { group: t(label) })}
        className={cn(
          "grid overflow-hidden transition-[grid-template-rows,opacity] duration-300",
          open || rail ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-60",
        )}
      >
        <div className="min-h-0 space-y-1 overflow-hidden">
          {visible.map(({ label: itemLabel, href, icon: Icon, hint, countText }) => {
            const count = counts[href] ?? 0;
            const active = pathname === href || (href.startsWith("/maintenance") && pathname.startsWith("/maintenance"));
            const countLabel = count > 0 ? t(countText ?? "{count} need attention", { count }) : undefined;
            return (
              <Link
                key={href}
                href={href as Route}
                onClick={() => { hideTip(); onNavigate(); }}
                aria-label={rail ? [t(itemLabel), countLabel].filter(Boolean).join(" · ") : undefined}
                {...tipProps(rail, { label: t(itemLabel), hint: t(hint), count: countLabel }, showTip, hideTip)}
                className={cn(
                  "group relative flex h-10 items-center rounded-xl text-sm font-medium transition-colors",
                  rail ? "mx-auto w-10 justify-center" : "gap-2.5 px-2.5",
                  active
                    ? "bg-(--fp-bg-e9f5f1) font-semibold text-(--fp-tx-0f5448)"
                    : "text-(--fp-tx-36574e) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34)",
                )}
              >
                <span className={cn("relative grid size-7 place-items-center rounded-lg", active ? "text-(--fp-tx-0f5448)" : "text-(--fp-tx-5f7e75) group-hover:text-(--fp-tx-153d34)")}>
                  <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
                  {rail && count > 0 && <span className="absolute end-0.5 top-0.5 size-2 rounded-full bg-(--fp-bg-ef6c3b) ring-2 ring-surface" />}
                </span>
                {!rail && <span className="flex-1">{t(itemLabel)}</span>}
                {!rail && count > 0 && (
                  <span
                    dir="ltr"
                    title={countLabel}
                    className={cn(
                      // Fixed height + line-height 1 + grid centring keeps the number in the middle (also in Urdu).
                      "inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-md px-1.5 font-[family-name:var(--font-sans)] text-[11px] leading-none font-semibold tabular-nums",
                      active ? "bg-surface text-(--fp-tx-0f5448) ring-1 ring-(--fp-ln-cfe6de)" : "bg-(--fp-bg-eef3f1) text-(--fp-tx-5f7e75)",
                    )}
                  >
                    {count > 999 ? "999+" : count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </section>
  );
}

/**
 * Left menu. On a computer it can be closed to a slim icon bar (hover an icon for its name and details; the ☰ button
 * opens it again). On a phone it is a drawer that is always shown in full.
 */
export function Sidebar({
  mobileOpen,
  closeMobile,
  user,
  collapsed,
  onToggleCollapsed,
}: {
  mobileOpen: boolean;
  closeMobile: () => void;
  user: SessionUser;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const t = useT();
  const [tip, setTip] = useState<Tip | null>(null);
  // The phone drawer is always full width; the icon bar is only for larger screens.
  const rail = collapsed && !mobileOpen;
  const showTip: ShowTip = (next, element) => {
    const box = element.getBoundingClientRect();
    setTip({ ...next, top: box.top + box.height / 2 });
  };
  const hideTip = () => setTip(null);
  const groups = [
    { label: "Daily work", items: operations },
    { label: "Records", items: management },
    { label: "Reports", items: intelligence },
  ];
  const footerButton = cn(
    "flex h-10 items-center rounded-xl text-[13px] font-medium text-(--fp-tx-36574e) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34)",
    rail ? "mx-auto w-10 justify-center" : "justify-center gap-2 px-2",
  );

  return (
    <>
      {mobileOpen && (
        <button aria-label={t("Close navigation")} className="fixed inset-0 z-40 bg-ink-950/55 backdrop-blur-sm lg:hidden" onClick={closeMobile} />
      )}
      <aside
        className={cn(
          // start-0 = left edge in English, right edge in Urdu (RTL). Hidden mobile drawer slides out past that edge.
          "fixed inset-y-0 start-0 z-50 flex flex-col border-e border-(--fp-ln-e3ece8) bg-surface py-4 text-(--fp-tx-153d34) transition-[width,transform] duration-300",
          rail ? "w-[72px] px-2" : "w-[260px] px-3",
          mobileOpen ? "translate-x-0" : "max-lg:-translate-x-full max-lg:rtl:translate-x-full",
        )}
      >
        {rail ? (
          <div className="mb-2 flex shrink-0 flex-col items-center gap-1 border-b border-(--fp-ln-e8f0ed) pb-2">
            <Link
              href="/"
              aria-label={t("Dashboard")}
              onClick={hideTip}
              {...tipProps(true, { label: t("Dashboard") }, showTip, hideTip)}
              className="mb-1 grid size-8 place-items-center rounded-lg bg-(--fp-bg-ef6c3b) text-white"
            >
              <Truck size={16} strokeWidth={2.4} />
            </Link>
            <button
              type="button"
              onClick={() => { hideTip(); onToggleCollapsed(); }}
              aria-label={t("Open menu")}
              aria-expanded={false}
              {...tipProps(true, { label: t("Open menu"), hint: t("Show page names") }, showTip, hideTip)}
              className="grid size-10 place-items-center rounded-xl text-(--fp-tx-36574e) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34)"
            >
              <Menu size={20} />
            </button>
            <button
              type="button"
              onClick={() => { hideTip(); openSearch(); }}
              aria-label={t("Search")}
              {...tipProps(true, { label: t("Search"), hint: "Ctrl + K" }, showTip, hideTip)}
              className="grid size-10 place-items-center rounded-xl text-(--fp-tx-5f7e75) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34)"
            >
              <Search size={18} />
            </button>
          </div>
        ) : (
          <>
            <div className="mb-4 flex min-h-12 shrink-0 items-center gap-3 px-2">
              <Link href="/" onClick={closeMobile} aria-label={t("Dashboard")} title={t("Dashboard")} className="flex min-w-0 items-center gap-3 rounded-xl">
                <div className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-(--fp-bg-ef6c3b) text-white">
                  <Truck size={17} strokeWidth={2.4} />
                </div>
                <div className="min-w-0">
                  <div className="text-[17px] font-bold tracking-[-.03em] text-(--fp-tx-153d34)">FleetPulse</div>
                  <div className="truncate text-[10px] font-semibold uppercase tracking-[.14em] text-(--fp-tx-8aa098)">{t("Transport & customer system")}</div>
                </div>
              </Link>
              <button
                type="button"
                aria-label={t("Close menu")}
                title={t("Close menu")}
                className="ms-auto hidden rounded-lg p-2 text-(--fp-tx-8aa098) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34) lg:block"
                onClick={onToggleCollapsed}
              >
                <ChevronsLeft size={18} className="rtl:-scale-x-100" />
              </button>
              <button aria-label={t("Close navigation")} className="ms-auto rounded-lg p-2 text-(--fp-tx-8aa098) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34) lg:hidden" onClick={closeMobile}>
                <PanelLeftClose size={19} className="rtl:-scale-x-100" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => { closeMobile(); openSearch(); }}
              className="mb-4 flex h-10 shrink-0 items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f6faf8) px-3 text-start text-sm text-(--fp-tx-789088) transition-colors hover:border-(--fp-ln-b9d3ca) hover:bg-surface"
            >
              <Search size={16} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{t("Search...")}</span>
              <kbd dir="ltr" className="rounded-md border border-(--fp-ln-dce8e3) bg-surface px-1.5 py-0.5 font-[family-name:var(--font-sans)] text-[10px] text-(--fp-tx-789088)">Ctrl K</kbd>
            </button>
          </>
        )}

        <div className={cn("sidebar-scroll min-h-0 flex-1 overflow-y-auto", rail ? "overflow-x-hidden" : "pe-1")} onScroll={hideTip}>
          {groups.map((group, index) => (
            <NavGroup
              key={group.label}
              label={group.label}
              items={group.items}
              permissions={user.permissions}
              rail={rail}
              first={index === 0}
              showTip={showTip}
              hideTip={hideTip}
              onNavigate={closeMobile}
            />
          ))}
        </div>

        <div className={cn("mt-2 grid shrink-0 gap-1 border-t border-(--fp-ln-e8f0ed) pt-3", rail ? "grid-cols-1" : "grid-cols-2")}>
          <Link
            href="/settings"
            onClick={() => { hideTip(); closeMobile(); }}
            aria-label={rail ? t("Settings") : undefined}
            {...tipProps(rail, { label: t("Settings"), hint: t("Company, users and security") }, showTip, hideTip)}
            className={footerButton}
          >
            <Settings size={17} />
            {!rail && <span>{t("Settings")}</span>}
          </Link>
          <HelpDialog>
            <button
              type="button"
              aria-label={rail ? t("Help") : undefined}
              {...tipProps(rail, { label: t("Help"), hint: t("How each page works") }, showTip, hideTip)}
              className={cn(footerButton, !rail && "w-full")}
            >
              <LifeBuoy size={17} />
              {!rail && <span>{t("Help")}</span>}
            </button>
          </HelpDialog>
        </div>
      </aside>

      {rail && tip && (
        <div
          role="tooltip"
          style={{ top: tip.top, insetInlineStart: 76 }}
          className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg bg-(--fp-bg-0b2a24) px-2.5 py-1.5 text-xs font-semibold text-white shadow-md"
        >
          {tip.label}
        </div>
      )}
    </>
  );
}
