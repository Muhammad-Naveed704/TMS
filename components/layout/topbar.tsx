"use client";

import { usePathname } from "next/navigation";
import { Bell, CalendarDays, Command, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import type { SessionUser } from "@/components/auth/auth-provider";

const titles: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Control tower", subtitle: "Live operational overview" },
  "/shipments": { title: "Shipments", subtitle: "Manage loads and delivery execution" },
  "/tracking": { title: "Live tracking", subtitle: "Real-time vehicle visibility" },
  "/routes": { title: "Routes & dispatch", subtitle: "Plan and optimize daily movement" },
  "/fleet": { title: "Fleet", subtitle: "Vehicles, assets and utilization" },
  "/drivers": { title: "Drivers", subtitle: "Performance, hours and availability" },
  "/clients": { title: "Customer CRM", subtitle: "Shippers, contacts and commercial terms" },
  "/maintenance": { title: "Maintenance", subtitle: "Service schedules and work orders" },
  "/expenses": { title: "Fuel & expenses", subtitle: "Cost control and transaction analysis" },
  "/invoices": { title: "Accounts & billing", subtitle: "Invoices, receivables and reconciliation" },
  "/analytics": { title: "Analytics", subtitle: "Network performance intelligence" },
  "/compliance": { title: "Safety & compliance", subtitle: "Risk, incidents and documentation" },
  "/settings": { title: "Settings", subtitle: "Configure your operation" },
};

export function Topbar({ onMenu, user }: { onMenu: () => void; user: SessionUser }) {
  const pathname = usePathname();
  const current = titles[pathname] ?? titles["/"];
  return <header className="sticky top-0 z-30 flex min-h-[76px] items-center gap-4 border-b border-[#dce8e3] bg-white/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
    <button className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-600 lg:hidden" onClick={onMenu}><Menu size={20} /></button>
    <div className="min-w-0"><h1 className="truncate text-lg font-extrabold tracking-[-.025em] text-[#102d27] sm:text-xl">{current.title}</h1><p className="hidden text-[12px] text-[#789088] sm:block">{current.subtitle}</p></div>
    <div className="ml-auto flex items-center gap-2.5">
      <button className="hidden h-10 w-[260px] items-center gap-2 rounded-xl border border-[#dce8e3] bg-[#f5f9f7] px-3 text-left text-sm text-[#8ba099] transition hover:border-[#b6cdc5] hover:bg-white md:flex"><Search size={17} /><span className="flex-1">Search or ask FleetPulse...</span><span className="flex items-center gap-1 rounded-md border border-[#dce8e3] bg-white px-1.5 py-0.5 text-[10px] text-[#698078]"><Command size={10} /> K</span></button>
      <Button variant="secondary" size="sm" className="hidden sm:inline-flex"><CalendarDays size={16} />Today</Button>
      <button aria-label="Notifications" className="relative grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"><Bell size={18} /><span className="absolute right-2.5 top-2 size-2 rounded-full border-2 border-white bg-rose-500" /></button>
      <div className="hidden items-center gap-2 rounded-xl border border-[#dce8e3] bg-white py-1.5 pl-1.5 pr-3 lg:flex"><span className="grid size-8 place-items-center rounded-lg bg-[#0f5448] text-[11px] font-black text-white">{user.name.split(" ").map((part) => part[0]).slice(0,2).join("")}</span><span><span className="block max-w-32 truncate text-xs font-black text-[#153d34]">{user.name}</span><span className="block max-w-32 truncate text-[10px] text-[#789088]">{user.roles[0]?.name ?? user.jobTitle}</span></span></div>
    </div>
  </header>;
}
