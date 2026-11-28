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
  Upload,
  Users,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/components/auth/auth-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { useRouter } from "next/navigation";
import { useNotifications } from "./use-notifications";
import { HelpDialog } from "./help-dialog";

const operations = [
  {
    label: "Control tower",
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
    label: "Routes & dispatch",
    href: "/routes",
    icon: ClipboardList,
    permission: "nav.routes",
  },
];
const management = [
  { label: "Fleet", href: "/fleet", icon: Truck, permission: "nav.fleet" },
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
    label: "Accounts & billing",
    href: "/invoices",
    icon: FileText,
    permission: "nav.invoices",
  },
];
const intelligence = [
  {
    label: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    permission: "nav.analytics",
  },
  {
    label: "Safety & compliance",
    href: "/compliance",
    icon: ShieldCheck,
    permission: "nav.compliance",
  },
  {
    label: "Data import",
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
  return (
    <section className="mb-5" aria-labelledby={`nav-${label.toLowerCase()}`}>
      <button
        id={`nav-${label.toLowerCase()}`}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="mb-2 flex w-full items-center justify-between rounded-lg px-3 py-1 text-[11px] font-bold uppercase tracking-[.12em] text-emerald-100/45 transition hover:bg-white/[.05] hover:text-emerald-100"
      >
        <span>{label}</span>
        <ChevronDown
          size={13}
          className={cn("transition-transform", !open && "-rotate-90")}
        />
      </button>
      <nav
        aria-label={`${label} navigation`}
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
                      ? "bg-white text-[#103f36] shadow-[0_8px_22px_rgba(4,39,33,.2)]"
                      : "text-emerald-100/65 hover:bg-white/[.08] hover:text-white",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-lg",
                      active
                        ? "bg-[#ef6c3b] text-white shadow-lg shadow-orange-950/20"
                        : "group-hover:text-white",
                    )}
                  >
                    <Icon size={18} strokeWidth={active ? 2.3 : 1.9} />
                  </span>
                  <span className="flex-1">{itemLabel}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "min-w-6 rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold",
                        active
                          ? "bg-orange-50 text-[#db5729]"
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
  const { logout } = useAuth();
  const router = useRouter();
  const [accountOpen, setAccountOpen] = useState(false);
  async function signOut() {
    await logout();
    router.replace("/login");
  }
  return (
    <>
      {mobileOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-sm lg:hidden"
          onClick={closeMobile}
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col bg-[var(--sidebar)] px-3.5 py-4 text-white transition-transform duration-300 lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-6 flex h-12 items-center gap-3 px-2">
          <div className="relative grid size-10 place-items-center overflow-hidden rounded-xl bg-[#ef6c3b] shadow-[0_8px_28px_rgba(239,108,59,.3)]">
            <Truck size={22} strokeWidth={2.5} />
            <span className="absolute -bottom-2 -right-1 size-5 rounded-full bg-cyan-400/50 blur-md" />
          </div>
          <div>
            <div className="text-[17px] font-extrabold tracking-[-.03em]">
              FleetPulse
            </div>
            <div className="text-[10px] font-bold uppercase tracking-[.16em] text-orange-200">
              Enterprise TMS + CRM
            </div>
          </div>
          <button
            className="ml-auto rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white lg:hidden"
            onClick={closeMobile}
          >
            <PanelLeftClose size={19} />
          </button>
        </div>
        <div className="sidebar-scroll flex-1 overflow-y-auto pr-1">
          <NavGroup
            label="Operations"
            items={operations}
            permissions={user.permissions}
          />
          <NavGroup
            label="Management"
            items={management}
            permissions={user.permissions}
          />
          <NavGroup
            label="Intelligence"
            items={intelligence}
            permissions={user.permissions}
          />
        </div>
        <div className="space-y-1 border-t border-white/[.07] pt-3">
          <Link
            href="/settings"
            className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-emerald-100/65 hover:bg-white/[.08] hover:text-white"
          >
            <Settings size={18} />
            <span>Settings</span>
          </Link>
          <HelpDialog>
            <button className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-emerald-100/65 hover:bg-white/[.08] hover:text-white">
              <LifeBuoy size={18} />
              <span>Help &amp; support</span>
            </button>
          </HelpDialog>
        </div>
        <div className="relative mt-3 rounded-2xl border border-white/[.07] bg-white/[.045] p-2">
          {accountOpen && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-white/10 bg-[#083e35] p-2 shadow-xl">
              <p className="px-2 py-1 text-[11px] text-emerald-100/50">
                {user.email}
              </p>
              <button
                onClick={signOut}
                className="mt-1 w-full rounded-lg px-2 py-2 text-left text-xs font-bold text-orange-200 hover:bg-white/10"
              >
                Sign out
              </button>
            </div>
          )}
          <button
            onClick={() => setAccountOpen((value) => !value)}
            className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-white/[.05]"
          >
            <div className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#ff8a5f] to-[#d94e20] text-xs font-extrabold">
              {user.name
                .split(" ")
                .map((part) => part[0])
                .slice(0, 2)
                .join("")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{user.name}</p>
              <p className="truncate text-[11px] text-emerald-100/45">
                {user.roles[0]?.name ?? user.jobTitle}
              </p>
            </div>
            <ChevronDown
              size={15}
              className={cn(
                "text-emerald-100/45 transition",
                accountOpen && "rotate-180",
              )}
            />
          </button>
        </div>
      </aside>
    </>
  );
}
