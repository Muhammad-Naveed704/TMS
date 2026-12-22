"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AlertTriangle, Bell, CalendarDays, CheckCheck, CornerDownLeft, Info, Menu, Search, X } from "lucide-react";
import type { SessionUser } from "@/components/auth/auth-provider";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { OPEN_SEARCH_EVENT } from "./sidebar";
import { useLanguage, useT } from "@/components/i18n/language-provider";
import { useNotifications } from "./use-notifications";
import { ProfileMenu } from "./profile-menu";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

const titles: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Dashboard", subtitle: "Today's work at a glance" },
  "/shipments": { title: "Shipments", subtitle: "Bookings, trucks and deliveries" },
  "/tracking": { title: "Live tracking", subtitle: "Fleet positions and planned trips" },
  "/routes": { title: "Trip planning", subtitle: "Put shipments on trucks" },
  "/fleet": { title: "Vehicles", subtitle: "Trucks, capacity and service dates" },
  "/drivers": { title: "Drivers", subtitle: "Driving hours, safety and who is free" },
  "/clients": { title: "Customer CRM", subtitle: "Contacts, credit and balances" },
  "/maintenance": { title: "Old maintenance records", subtitle: "Work orders entered before job cards" },
  "/maintenance/workshop": { title: "Maintenance", subtitle: "Job cards, MRER bills and preventive service" },
  "/expenses": { title: "Fuel & expenses", subtitle: "Fuel, tolls and other costs" },
  "/invoices": { title: "Invoices & payments", subtitle: "Invoices and money to receive" },
  "/analytics": { title: "Reports", subtitle: "Business reports" },
  "/profit": { title: "Trip profit", subtitle: "Kiraya minus trip expenses, by trip, truck, route or customer." },
  "/compliance": { title: "Safety & documents", subtitle: "Accidents and expiring papers" },
  "/import": { title: "Excel import & export", subtitle: "Add, export and update many records with Excel" },
  "/settings": { title: "Settings", subtitle: "Company settings and users" },
};
const pagePermissions: Record<string, string> = { "/": "nav.control_tower", "/shipments": "nav.shipments", "/tracking": "nav.tracking", "/routes": "nav.routes", "/fleet": "nav.fleet", "/drivers": "nav.drivers", "/clients": "nav.clients", "/maintenance": "nav.maintenance", "/maintenance/workshop": "nav.maintenance", "/expenses": "nav.expenses", "/invoices": "nav.invoices", "/analytics": "nav.analytics", "/profit": "nav.profit", "/compliance": "nav.compliance", "/import": "data.import" };

type Hit = { group: string; label: string; sub: string; href: string };
const SEEN_KEY = "fleetpulse.seenNotifications";
const readSeen = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"); } catch { return []; } };

export function Topbar({ onMenu, user }: { onMenu: () => void; user: SessionUser }) {
  const pathname = usePathname();
  const current = titles[pathname] ?? titles["/"];
  const { t, locale } = useLanguage();
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen(true); } };
    const onOpen = () => setSearchOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_SEARCH_EVENT, onOpen); };
  }, []);
  const today = new Intl.DateTimeFormat(locale === "ur" ? "ur-PK" : "en-PK", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(new Date());

  return <header className="sticky top-0 z-30 flex min-h-[76px] items-center gap-2 border-b border-(--fp-ln-dce8e3) bg-surface/95 px-3 backdrop-blur-xl sm:gap-4 sm:px-6 lg:px-8">
    <button aria-label={t("Open menu")} className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-600 lg:hidden" onClick={onMenu}><Menu size={20} /></button>
    <div className="min-w-0"><h1 className="truncate text-lg font-bold tracking-[-.025em] text-(--fp-tx-102d27) sm:text-xl">{t(current.title)}</h1><p className="hidden text-[12px] text-(--fp-tx-789088) sm:block">{t(current.subtitle)}</p></div>
    <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
      <button onClick={() => setSearchOpen(true)} aria-label={t("Search")} className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 md:hidden"><Search size={18} /></button>
      <span className="hidden h-9 items-center gap-2 whitespace-nowrap rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-bold text-(--fp-tx-45665d) xl:inline-flex"><CalendarDays size={15} />{today}</span>
      <LanguageToggle />
      <ThemeToggle />
      <NotificationBell />
      <ProfileMenu user={user} />
    </div>
    <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} permissions={user.permissions} />
  </header>;
}

function NotificationBell() {
  const router = useRouter();
  const { items, loaded } = useNotifications();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>(() => (typeof window === "undefined" ? [] : readSeen()));
  const unread = items.filter((item) => !seen.includes(item.id)).length;
  function markAllRead() {
    const ids = items.map((item) => item.id);
    setSeen(ids);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(ids)); } catch { /* storage unavailable */ }
  }
  return <DropdownMenu.Root open={open} onOpenChange={setOpen} modal={false}>
    <DropdownMenu.Trigger asChild>
      <button aria-label={unread ? t("Notifications ({count} unread)", { count: unread }) : t("Notifications")} className="relative grid size-10 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 transition hover:bg-slate-50">
        <Bell size={18} />
        {unread > 0 && <span dir="ltr" className="absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-surface bg-rose-500 px-1 font-[family-name:var(--font-sans)] text-[10px] leading-none font-semibold text-white tabular-nums">{unread > 9 ? "9+" : unread}</span>}
      </button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content align="end" sideOffset={10} collisionPadding={16} className="z-50 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-2xl outline-none">
        <div className="flex items-center justify-between border-b border-(--fp-ln-edf2ef) px-4 py-3">
          <div><p className="text-sm font-semibold text-(--fp-tx-153d34)">{t("Notifications")}</p><p className="text-[11px] text-(--fp-tx-789088)">{t(items.length === 1 ? "{count} alert" : "{count} alerts", { count: items.length })} · {t("{count} unread", { count: unread })}</p></div>
          <button disabled={!unread} onClick={(e) => { e.preventDefault(); markAllRead(); }} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-edf7f4) disabled:opacity-40"><CheckCheck size={14} />{t("Mark all read")}</button>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {!loaded && <p className="p-6 text-center text-xs text-(--fp-tx-789088)">{t("Loading…")}</p>}
          {loaded && !items.length && <p className="p-8 text-center text-sm font-semibold text-(--fp-tx-789088)">{t("No new alerts")} 🎉</p>}
          {items.map((item) => <DropdownMenu.Item key={item.id} onSelect={() => router.push(item.href as Route)} className={cn("flex w-full cursor-pointer gap-3 outline-none data-[highlighted]:bg-(--fp-bg-f7faf9) border-b border-(--fp-ln-f1f5f3) px-4 py-3 text-start transition hover:bg-(--fp-bg-f7faf9)", !seen.includes(item.id) && "bg-(--fp-bg-fbfdfc)")}>
            <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", item.severity === "danger" ? "bg-rose-50 text-rose-600" : item.severity === "warning" ? "bg-amber-50 text-amber-600" : "bg-sky-50 text-sky-600")}>{item.severity === "info" ? <Info size={15} /> : <AlertTriangle size={15} />}</span>
            <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-[13px] font-bold text-(--fp-tx-153d34)">{item.title}</span>{!seen.includes(item.id) && <span className="size-1.5 shrink-0 rounded-full bg-(--fp-bg-ef6c3b)" />}</span><span className="mt-0.5 block truncate text-xs text-(--fp-tx-789088)">{item.detail}</span></span>
          </DropdownMenu.Item>)}
        </div>
        <div className="border-t border-(--fp-ln-edf2ef) px-4 py-2.5 text-center text-[11px] text-(--fp-tx-8ba099)">{t("Choose which alerts appear in")} <Link href="/settings" onClick={() => setOpen(false)} className="font-bold text-(--fp-tx-0f5448) hover:underline">{t("Settings → Notifications")}</Link></div>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

function SearchDialog({ open, onOpenChange, permissions }: { open: boolean; onOpenChange: (open: boolean) => void; permissions: string[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const t = useT();
  // Page shortcuts match the English or the translated page name.
  const pages = useMemo(() => Object.entries(titles).filter(([href]) => href !== "/settings" ? permissions.includes(pagePermissions[href]) : true)
    .filter(([, page]) => !query || page.title.toLowerCase().includes(query.toLowerCase()) || t(page.title).toLowerCase().includes(query.toLowerCase()))
    .map(([href, page]) => ({ group: "Go to page", label: t(page.title), sub: t(page.subtitle), href })), [permissions, query, t]);
  const results = useMemo(() => [...hits, ...pages], [hits, pages]);

  useEffect(() => {
    const term = query.trim();
    const timer = setTimeout(async () => {
      if (term.length < 2) { setHits([]); return; }
      setLoading(true);
      try { setHits(await api.get<Hit[]>(`/api/search?q=${encodeURIComponent(term)}`)); setActive(0); }
      catch { setHits([]); }
      finally { setLoading(false); }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  function go(hit: Hit) { onOpenChange(false); setQuery(""); router.push(hit.href as Route); }
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    if (event.key === "Enter" && results[active]) { event.preventDefault(); go(results[active]); }
  }
  let lastGroup = "";
  return <Dialog.Root open={open} onOpenChange={(value) => { onOpenChange(value); if (!value) setQuery(""); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/45 backdrop-blur-sm" />
      <Dialog.Content onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }} className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-2xl outline-none">
        <Dialog.Title className="sr-only">{t("Search FleetPulse")}</Dialog.Title>
        <Dialog.Description className="sr-only">{t("Search shipments, loads, customers, vehicles, drivers and invoices")}</Dialog.Description>
        <div className="flex items-center gap-3 border-b border-(--fp-ln-edf2ef) px-4">
          <Search size={18} className="text-(--fp-tx-8ba099)" />
          <input ref={inputRef} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown} placeholder={t("Search by order no., bilty no., truck no., customer, driver or invoice…")} className="h-14 flex-1 bg-transparent text-sm text-(--fp-tx-153d34) outline-none placeholder:text-(--fp-tx-a9bbb5)" />
          {loading && <span className="size-4 animate-spin rounded-full border-2 border-(--fp-ln-0f5448) border-t-transparent" />}
          <Dialog.Close aria-label={t("Close search")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-(--fp-bg-f2f7f5)"><X size={16} /></Dialog.Close>
        </div>
        <div className="max-h-[55vh] overflow-y-auto py-2">
          {query.trim().length >= 2 && !loading && !hits.length && <p className="px-4 py-3 text-xs text-(--fp-tx-789088)">{t("Nothing found for “{query}”.", { query })}</p>}
          {results.map((hit, index) => {
            const header = hit.group !== lastGroup ? hit.group : null; lastGroup = hit.group;
            return <div key={`${hit.group}-${hit.href}-${hit.label}`}>
              {header && <p className="px-4 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[.12em] text-(--fp-tx-8ba099)">{t(header)}</p>}
              <button onMouseEnter={() => setActive(index)} onClick={() => go(hit)} className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-start", index === active ? "bg-(--fp-bg-edf7f4)" : "hover:bg-(--fp-bg-f7faf9)")}>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-(--fp-tx-153d34)">{hit.label}</span><span className="block truncate text-xs text-(--fp-tx-789088)">{hit.sub}</span></span>
                {index === active && <CornerDownLeft size={14} className="text-(--fp-tx-0f5448) rtl:-scale-x-100" />}
              </button>
            </div>;
          })}
        </div>
        <div className="flex gap-4 border-t border-(--fp-ln-edf2ef) px-4 py-2 text-[11px] text-(--fp-tx-8ba099)"><span>{t("↑ ↓ to move")}</span><span>{t("Enter to open")}</span><span>{t("Esc to close")}</span></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
