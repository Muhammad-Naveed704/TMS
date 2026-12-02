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
  CircleDollarSign,
  ClipboardList,
  FileText,
  Gauge,
  LifeBuoy,
  Map,
  PanelLeftClose,
  Settings,
  ShieldCheck,
  Truck,
  TrendingUp,
  Upload,
  Users,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/components/auth/auth-provider";
import { useT } from "@/components/i18n/language-provider";
import { useNotifications } from "./use-notifications";
import { HelpDialog } from "./help-dialog";

const operations = [
  {
    label: "Dashboard",
    href: "/",
    icon: Gauge,
    permission: "nav.control_tower",
  },
  {
    label: "Shipments",
    href: "/shipments",
    icon: Boxes,
    permission: "nav.shipments",
  },
  {
    label: "Live tracking",
    href: "/tracking",
    icon: Map,
    permission: "nav.tracking",
  },
  {
    label: "Trip planning",
    href: "/routes",
    icon: ClipboardList,
    permission: "nav.routes",
  },
];
const management = [
  { label: "Vehicles", href: "/fleet", icon: Truck, permission: "nav.fleet" },
  {
    label: "Drivers",
    href: "/drivers",
    icon: Users,
    permission: "nav.drivers",
  },
  {
    label: "Customer CRM",
    href: "/clients",
    icon: Building2,
    permission: "nav.clients",
  },
  {
    label: "Maintenance",
    href: "/maintenance",
    icon: Wrench,
    permission: "nav.maintenance",
  },
  {
    label: "Fuel & expenses",
    href: "/expenses",
    icon: CircleDollarSign,
    permission: "nav.expenses",
  },
  {
    label: "Invoices & payments",
    href: "/invoices",
    icon: FileText,
    permission: "nav.invoices",
  },
];
const intelligence = [
  {
    label: "Reports",
    href: "/analytics",
    icon: BarChart3,
    permission: "nav.analytics",
  },
  {
    label: "Trip profit",
    href: "/profit",
    icon: TrendingUp,
    permission: "nav.profit",
  },
  {
    label: "Safety & documents",
    href: "/compliance",
    icon: ShieldCheck,
    permission: "nav.compliance",
  },
  {
    label: "Excel upload",
    href: "/import",
    icon: Upload,
    permission: "data.import",
  },
];

function NavGroup({
  label,
  items,
  permissions,
}: {
  label: string;
  items: typeof operations;
  permissions: string[];
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(true);
  const { counts } = useNotifications();
  const t = useT();
  return (
    <section className="mb-5" aria-labelledby={`nav-${label.toLowerCase().replaceAll(" ", "-")}`}>
      <button
        id={`nav-${label.toLowerCase().replaceAll(" ", "-")}`}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="mb-2 flex w-full items-center justify-between rounded-lg px-3 py-1 text-[11px] font-bold uppercase tracking-[.12em] text-emerald-100/45 transition hover:bg-white/[.05] hover:text-emerald-100"
      >
        <span>{t(label)}</span>
        <ChevronDown
          size={13}
          className={cn("transition-transform", !open && "-rotate-90 rtl:rotate-90")}
        />
      </button>
      <nav
        aria-label={t("{group} navigation", { group: t(label) })}
        className={cn(
          "grid space-y-1 overflow-hidden transition-[grid-template-rows,opacity] duration-300",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-60",
        )}
      >
        <div className="min-h-0 space-y-1 overflow-hidden">
          {items
            .filter((item) => permissions.includes(item.permission))
            .map(({ label: itemLabel, href, icon: Icon }) => {
              const count = counts[href] ?? 0;
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href as Route}
                  className={cn(
                    "group flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                    active
                      ? "bg-[#1f7a68] font-semibold text-white ring-1 ring-inset ring-white/10"
                      : "text-emerald-100/65 hover:bg-white/[.08] hover:text-white",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-lg",
                      active
                        ? "text-white"
                        : "group-hover:text-white",
                    )}
                  >
                    <Icon size={18} strokeWidth={active ? 2.3 : 1.9} />
                  </span>
                  <span className="flex-1">{t(itemLabel)}</span>
                  {count > 0 && (
                    <span
                      dir="ltr"
                      className={cn(
                        // Fixed height + line-height 1 + grid centring keeps the number in the middle (also in Urdu).
                        "inline-grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 font-[family-name:var(--font-sans)] text-[11px] leading-none font-bold tabular-nums",
                        active
                          ? "bg-white text-[#0f5448]"
                          : "bg-white/[.08] text-emerald-100/60",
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

export function Sidebar({
  mobileOpen,
  closeMobile,
  user,
}: {
  mobileOpen: boolean;
  closeMobile: () => void;
  user: SessionUser;
}) {
  const t = useT();
  return (
    <>
      {mobileOpen && (
        <button
          aria-label={t("Close navigation")}
          className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-sm lg:hidden"
          onClick={closeMobile}
        />
      )}
      <aside
        className={cn(
          // start-0 = left edge in English, right edge in Urdu (RTL). Hidden mobile drawer slides out past that edge.
          "fixed inset-y-0 start-0 z-50 flex w-[268px] flex-col bg-[var(--sidebar)] px-3.5 py-4 text-white transition-transform duration-300",
          mobileOpen ? "translate-x-0" : "max-lg:-translate-x-full max-lg:rtl:translate-x-full",
        )}
      >
        <div className="mb-4 flex min-h-12 shrink-0 items-center gap-3 px-2">
          <div className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#ef6c3b]">
            <Truck size={22} strokeWidth={2.5} />
            <span className="absolute -bottom-2 -end-1 size-5 rounded-full bg-cyan-400/50 blur-md" />
          </div>
          <div>
            <div className="text-[17px] font-semibold tracking-[-.03em]">
              FleetPulse
            </div>
            <div className="text-[10px] font-bold uppercase tracking-[.16em] text-orange-200">
              {t("Transport & customer system")}
            </div>
          </div>
          <button
            aria-label={t("Close navigation")}
            className="ms-auto rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white lg:hidden"
            onClick={closeMobile}
          >
            <PanelLeftClose size={19} className="rtl:-scale-x-100" />
          </button>
        </div>
        <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto pe-1">
          <NavGroup
            label="Daily work"
            items={operations}
            permissions={user.permissions}
          />
          <NavGroup
            label="Records"
            items={management}
            permissions={user.permissions}
          />
          <NavGroup
            label="Reports"
            items={intelligence}
            permissions={user.permissions}
          />
        </div>
        <div className="mt-2 grid shrink-0 grid-cols-2 gap-1 border-t border-white/[.07] pt-3">
          <Link
            href="/settings"
            onClick={closeMobile}
            className="flex h-10 items-center justify-center gap-2 rounded-xl px-2 text-[13px] font-medium text-emerald-100/65 hover:bg-white/[.08] hover:text-white"
          >
            <Settings size={17} />
            <span>{t("Settings")}</span>
          </Link>
          <HelpDialog>
            <button className="flex h-10 w-full items-center justify-center gap-2 rounded-xl px-2 text-[13px] font-medium text-emerald-100/65 hover:bg-white/[.08] hover:text-white">
              <LifeBuoy size={17} />
              <span>{t("Help")}</span>
            </button>
          </HelpDialog>
        </div>
      </aside>
    </>
  );
}
