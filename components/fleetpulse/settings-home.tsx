"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  BellRing, CheckCircle2, ChevronRight, CircleUserRound, FileSpreadsheet, History, KeyRound, LayoutGrid, MonitorSmartphone, Navigation, Pencil, Plus, Search, Settings2,
  Archive, ShieldCheck, Smartphone, Trash2, TriangleAlert, Users, type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

// Settings stays in English.

export type SectionId = "general" | "notifications" | "tracking" | "team" | "profiles" | "security" | "sessions" | "audit" | "errors" | "archive" | "two-factor";
export type SectionGroup = "Company" | "Team & access" | "Data" | "Logs";
export type Section = { id: SectionId; group: SectionGroup; label: string; description: string; icon: LucideIcon };

/** Every settings screen, in the order shown on the hub. */
export const SETTINGS_SECTIONS: Section[] = [
  { id: "general", group: "Company", label: "Company details", description: "Name, phone, NTN, address, and opening documents by QR scan", icon: Settings2 },
  { id: "notifications", group: "Company", label: "Notifications", description: "Which alerts the team gets and when", icon: BellRing },
  { id: "tracking", group: "Company", label: "Tracking & trips", description: "Live tracking and trip defaults", icon: Navigation },
  { id: "team", group: "Team & access", label: "Users & roles", description: "Add staff, set roles and what each role can open", icon: Users },
  { id: "profiles", group: "Team & access", label: "Profiles", description: "Staff profiles and their activity", icon: CircleUserRound },
  { id: "security", group: "Team & access", label: "Change password", description: "Update your own login password", icon: KeyRound },
  { id: "two-factor", group: "Team & access", label: "Two-step login", description: "A code from your phone after the password", icon: Smartphone },
  { id: "sessions", group: "Team & access", label: "Login sessions", description: "Devices signed in; sign out any you do not know", icon: MonitorSmartphone },
  { id: "archive", group: "Data", label: "Archive", description: "Deleted records for 30 days; restore or delete forever", icon: Archive },
  { id: "audit", group: "Logs", label: "Activity history", description: "Who changed what and when, with old and new values", icon: History },
  { id: "errors", group: "Logs", label: "Error log", description: "Failed requests with status, message and Error ID", icon: TriangleAlert },
];
const GROUPS: SectionGroup[] = ["Company", "Team & access", "Data", "Logs"];

// ---------- "Recently opened" (kept in this browser only)
const RECENT_KEY = "fp.settings.recent";
const listeners = new Set<() => void>();
function readRecent(): string {
  try { return localStorage.getItem(RECENT_KEY) ?? "[]"; } catch { return "[]"; }
}
/** Remember a section the user opened (newest first, max 5). */
export function rememberSection(id: SectionId) {
  try {
    const list = (JSON.parse(readRecent()) as SectionId[]).filter((item) => item !== id);
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...list].slice(0, 5)));
    listeners.forEach((listener) => listener());
  } catch { /* storage blocked: nothing to remember */ }
}
function useRecent(): SectionId[] {
  const raw = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    readRecent,
    () => "[]",
  );
  try { return JSON.parse(raw) as SectionId[]; } catch { return []; }
}

// ---------- overview data
type AuditRow = { id: string; action: string; entity_type: string; actor_name: string | null; created_at: string; metadata: Record<string, unknown> };
type ErrorRow = { id: string; status: number; level: "error" | "warning"; message: string; path: string | null; user_name: string | null; created_at: string };
type Session = { id: string; user_id: string; current: boolean };

const short = (value: string) => new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value));
const verb = (action: string) => {
  const last = action.split(".").pop() ?? "";
  if (last.includes("created") || last.includes("received")) return { text: "Add", tone: "bg-emerald-50 text-emerald-700", Icon: Plus };
  if (last.includes("deleted") || last.includes("removed") || last.includes("cancelled") || last.includes("void") || last.includes("ended")) return { text: "Remove", tone: "bg-rose-50 text-rose-700", Icon: Trash2 };
  if (last === "login" || last === "logout") return { text: last === "login" ? "Login" : "Logout", tone: "bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)", Icon: KeyRound };
  return { text: "Edit", tone: "bg-sky-50 text-sky-700", Icon: Pencil };
};
const title = (row: AuditRow) => {
  const words = row.action.split(".").map((part) => part.replaceAll("_", " "));
  const reference = ["shipment_number", "receipt_number", "invoice_number", "email"].map((key) => row.metadata?.[key]).find(Boolean);
  return `${words[0].charAt(0).toUpperCase()}${words[0].slice(1)} ${words.slice(1).join(" ")}${reference ? ` · ${String(reference)}` : ""}`;
};

/** Fetch once for a URL; null while loading or when not allowed. */
function useOnce<T>(url: string | null) {
  const [data, setData] = useState<{ url: string; value: T } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    api.get<T>(url).then((value) => { if (alive) setData({ url, value }); }).catch(() => undefined);
    return () => { alive = false; };
  }, [url]);
  return data && data.url === url ? data.value : null;
}

const cardClass = "min-w-0 rounded-2xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,.04)]";
const cardHead = "mb-3 flex items-center justify-between gap-3";
const linkClass = "text-xs font-semibold text-(--fp-tx-0f5448) hover:underline";

/** Pages outside Settings that belong with it (shown as tiles when the user may open them). */
const LINKS: { href: "/import"; group: SectionGroup; label: string; description: string; icon: LucideIcon; permission: string }[] = [
  { href: "/import", group: "Data", label: "Excel import & export", description: "Add or update many clients, trucks and drivers from Excel", icon: FileSpreadsheet, permission: "data.import" },
];

/** Settings landing page: account health, overview cards, search, recently opened, and a tile for every settings screen. */
export function SettingsHome({ sections, onOpen, canLogs, canManageUsers, mustChangePassword = false }: {
  sections: Section[]; onOpen: (id: SectionId) => void; canLogs: boolean; canManageUsers: boolean; mustChangePassword?: boolean;
}) {
  const { user, can } = useAuth();
  const [group, setGroup] = useState<"All" | SectionGroup>("All");
  const [query, setQuery] = useState("");
  const recent = useRecent().map((id) => sections.find((section) => section.id === id)).filter(Boolean) as Section[];
  const audit = useOnce<{ rows: AuditRow[]; total: number }>(canLogs ? "/api/audit?page=1&pageSize=5" : null);
  const errors = useOnce<{ rows: ErrorRow[]; total: number; last24h: { errors: number; warnings: number } }>(canLogs ? "/api/errors?page=1&pageSize=4" : null);
  const sessions = useOnce<Session[]>(`/api/auth/sessions${canManageUsers ? "?scope=company" : ""}`);
  const links = LINKS.filter((link) => can(link.permission));
  const groups = GROUPS.filter((name) => sections.some((section) => section.group === name) || links.some((link) => link.group === name));
  const people = new Set((sessions ?? []).map((row) => row.user_id)).size;
  const q = query.trim().toLowerCase();
  const match = (item: { label: string; description: string }) => !q || `${item.label} ${item.description}`.toLowerCase().includes(q);
  const shown = (group === "All" ? groups : [group]).filter((name) => sections.some((s) => s.group === name && match(s)) || links.some((l) => l.group === name && match(l)));
  const ownerAccount = Boolean(user?.isOwner);

  // Account health: the three things every user should keep in order.
  const health = [
    !ownerAccount && { id: "security" as const, icon: KeyRound, label: "Password", ok: !mustChangePassword, value: mustChangePassword ? "Still the given password" : "Your own password", action: mustChangePassword ? "Change now" : "Change" },
    !ownerAccount && { id: "two-factor" as const, icon: ShieldCheck, label: "Two-step login", ok: Boolean(user?.twoFactorEnabled), value: user?.twoFactorEnabled ? "On" : "Off: only a password protects this account", action: user?.twoFactorEnabled ? "Manage" : "Turn on" },
    { id: "sessions" as const, icon: MonitorSmartphone, label: canManageUsers ? "Signed in (company)" : "Your devices", ok: true,
      value: sessions ? `${sessions.length} device${sessions.length === 1 ? "" : "s"}${canManageUsers ? ` · ${people} ${people === 1 ? "person" : "people"}` : ""}` : "Loading…", action: "View" },
  ].filter(Boolean) as { id: SectionId; icon: LucideIcon; label: string; ok: boolean; value: string; action: string }[];
  const issues = health.filter((item) => !item.ok).length;

  return <div className="space-y-6">
    {/* account health */}
    <section className={cn(cardClass, "overflow-hidden p-0")}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-(--fp-bg-0f5448) text-sm font-bold text-white">{(user?.name ?? "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-slate-900">{user?.name ?? "—"}</p>
          <p className="truncate text-xs text-slate-500">{[user?.email, user?.roles?.map((role) => role.name).join(", ")].filter(Boolean).join(" · ")}</p>
        </div>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1", issues ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200")}>
          {issues ? <TriangleAlert size={13} /> : <CheckCircle2 size={13} />}{issues ? `${issues} thing${issues === 1 ? "" : "s"} to fix` : "Account is secure"}
        </span>
      </div>
      <div className={cn("grid divide-y divide-slate-100 sm:divide-x sm:divide-y-0", health.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-1")}>
        {health.map(({ id, icon: Icon, label, ok, value, action }) => <button key={id} type="button" onClick={() => onOpen(id)} className="group flex items-center gap-3 px-5 py-4 text-start transition hover:bg-slate-50">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", ok ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700")}><Icon size={17} /></span>
          <span className="min-w-0 flex-1"><span className="block text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{label}</span><span className={cn("block truncate text-sm font-semibold", ok ? "text-slate-900" : "text-amber-800")}>{value}</span></span>
          <span className={cn("shrink-0 text-xs font-semibold", ok ? "text-slate-500 group-hover:text-slate-900" : "text-amber-800")}>{action} →</span>
        </button>)}
      </div>
    </section>

    {/* logs overview (only for people who may see the logs) */}
    {canLogs && <div className="grid gap-4 xl:grid-cols-2">
      <section className={cardClass}>
        <div className={cardHead}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><span className="grid size-7 place-items-center rounded-lg bg-slate-100 text-slate-600"><History size={15} /></span>Recent changes</h3>
          <button type="button" onClick={() => onOpen("audit")} className={linkClass}>Activity history</button>
        </div>
        <ul className="space-y-2.5">
          {(audit?.rows ?? []).map((row) => { const v = verb(row.action); return <li key={row.id} className="flex items-start gap-2.5">
            <span className={cn("mt-0.5 inline-flex h-5 w-16 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold", v.tone)}>{v.text}</span>
            <div className="min-w-0"><p className="truncate text-[13px] font-medium text-slate-700">{title(row)}</p><p className="text-[11px] text-slate-400">{row.actor_name ?? "System"} · {short(row.created_at)}</p></div>
          </li>; })}
          {audit && !audit.rows.length && <li className="py-4 text-center text-xs text-slate-400">No changes yet.</li>}
          {!audit && <li className="py-4 text-center text-xs text-slate-400">Loading…</li>}
        </ul>
      </section>
      <section className={cardClass}>
        <div className={cardHead}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span className="grid size-7 place-items-center rounded-lg bg-rose-50 text-rose-600"><TriangleAlert size={15} /></span>Errors
            {errors && <span className={cn("rounded-full px-2 text-[11px] font-semibold tabular-nums", errors.last24h.errors ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{errors.last24h.errors ? `${errors.last24h.errors} today` : "none today"}</span>}
          </h3>
          <button type="button" onClick={() => onOpen("errors")} className={linkClass}>Error log</button>
        </div>
        <ul className="space-y-2.5">
          {(errors?.rows ?? []).map((row) => <li key={row.id} className="flex items-start gap-2.5">
            <span className={cn("mt-0.5 inline-flex h-5 w-12 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold tabular-nums", row.level === "error" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700")}>{row.status}</span>
            <div className="min-w-0"><p className="truncate text-[13px] font-medium text-slate-700" title={row.message}>{row.message}</p><p className="truncate text-[11px] text-slate-400">{row.user_name ?? "—"} · {short(row.created_at)}{row.path ? ` · ${row.path}` : ""}</p></div>
          </li>)}
          {errors && !errors.rows.length && <li className="py-4 text-center text-xs text-emerald-700">No errors. Everything is running fine.</li>}
          {!errors && <li className="py-4 text-center text-xs text-slate-400">Loading…</li>}
        </ul>
      </section>
    </div>}

    {/* search + category chips */}
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-0 flex-1 sm:max-w-xs">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search settings" aria-label="Search settings"
          className="h-9 w-full rounded-xl border border-slate-200 bg-surface ps-9 pe-3 text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100" />
      </label>
      {(["All", ...groups] as const).map((name) => {
        const count = name === "All" ? sections.length + links.length : sections.filter((s) => s.group === name).length + links.filter((l) => l.group === name).length;
        const active = group === name;
        return <button key={name} type="button" aria-pressed={active} onClick={() => setGroup(name)}
          className={cn("inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors", active ? "border-(--fp-ln-0f5448) bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448) ring-2 ring-(--fp-ln-0f5448)/10" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>
          {name === "All" && <LayoutGrid size={15} />}{name}
          <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-(--fp-bg-0f5448) text-white" : "bg-slate-100 text-slate-500")}>{count}</span>
        </button>;
      })}
    </div>

    {/* recently opened */}
    {recent.length > 0 && !q && <div className="flex flex-wrap items-center gap-2">
      <span className="me-1 text-xs font-medium text-slate-500">Recently opened</span>
      {recent.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => onOpen(id)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-surface px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"><Icon size={13} className="text-slate-500" />{label}</button>)}
    </div>}

    {/* tiles */}
    {shown.map((name) => <section key={name}>
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[.12em] text-slate-500">{name}</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {sections.filter((section) => section.group === name && match(section)).map(({ id, label, description, icon: Icon }) => <button key={id} type="button" onClick={() => onOpen(id)} className={tileClass}>
          <span className={tileIcon}><Icon size={18} /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{label}</span><span className="mt-0.5 block text-xs leading-snug text-slate-500">{description}</span></span>
          <ChevronRight size={16} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
        </button>)}
        {links.filter((link) => link.group === name && match(link)).map(({ href, label, description, icon: Icon }) => <Link key={href} href={href} className={tileClass}>
          <span className={tileIcon}><Icon size={18} /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{label}</span><span className="mt-0.5 block text-xs leading-snug text-slate-500">{description}</span></span>
          <ChevronRight size={16} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
        </Link>)}
      </div>
    </section>)}
    {!shown.length && <p className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">No settings match “{query}”.</p>}
  </div>;
}
const tileClass = "group flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-surface p-4 text-start shadow-[0_1px_2px_rgba(15,23,42,.04)] transition hover:border-slate-300 hover:shadow-md";
const tileIcon = "grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 transition group-hover:bg-(--fp-bg-edf7f4) group-hover:text-(--fp-tx-0f5448)";
