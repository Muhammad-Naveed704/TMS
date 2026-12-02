"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  BellRing, CircleUserRound, History, KeyRound, LayoutGrid, MonitorSmartphone, Navigation, Pencil, Plus, Settings2,
  Archive, Smartphone, Trash2, TriangleAlert, Users, type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

// Settings stays in English.

export type SectionId = "general" | "notifications" | "tracking" | "team" | "profiles" | "security" | "sessions" | "audit" | "errors" | "archive" | "two-factor";
export type SectionGroup = "Company" | "Team & access" | "Data" | "Logs";
export type Section = { id: SectionId; group: SectionGroup; label: string; description: string; icon: LucideIcon };

/** Every settings screen, in the order shown on the hub. */
export const SETTINGS_SECTIONS: Section[] = [
  { id: "general", group: "Company", label: "Company details", description: "Name, phone, NTN and address printed on bilty & invoice", icon: Settings2 },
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
  if (last === "login" || last === "logout") return { text: last === "login" ? "Login" : "Logout", tone: "bg-[#f2f6f4] text-[#5f7e75]", Icon: KeyRound };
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

const cardClass = "rounded-[16px] border border-[#d8e5e0] bg-white p-4";
const cardHead = "mb-3 flex items-center justify-between gap-3";
const linkClass = "text-xs font-semibold text-[#0f5448] hover:underline";

/** Settings landing page: overview cards, recently opened, and a tile for every settings screen. */
export function SettingsHome({ sections, onOpen, canLogs, canManageUsers, mustChangePassword = false }: {
  sections: Section[]; onOpen: (id: SectionId) => void; canLogs: boolean; canManageUsers: boolean; mustChangePassword?: boolean;
}) {
  const [group, setGroup] = useState<"All" | SectionGroup>("All");
  const recent = useRecent().map((id) => sections.find((section) => section.id === id)).filter(Boolean) as Section[];
  const audit = useOnce<{ rows: AuditRow[]; total: number }>(canLogs ? "/api/audit?page=1&pageSize=5" : null);
  const errors = useOnce<{ rows: ErrorRow[]; total: number; last24h: { errors: number; warnings: number } }>(canLogs ? "/api/errors?page=1&pageSize=4" : null);
  const sessions = useOnce<Session[]>(`/api/auth/sessions${canManageUsers ? "?scope=company" : ""}`);
  const groups = GROUPS.filter((name) => sections.some((section) => section.group === name));
  const shown = group === "All" ? groups : [group];
  const people = new Set((sessions ?? []).map((row) => row.user_id)).size;

  return <div className="space-y-6">
    {mustChangePassword && <div className="flex flex-wrap items-center gap-3 rounded-[16px] border border-amber-200 bg-amber-50 px-4 py-3">
      <KeyRound size={18} className="shrink-0 text-amber-700" />
      <p className="min-w-0 flex-1 text-sm text-amber-900"><b className="font-semibold">Please set your own password.</b> You are still using the password you were given.</p>
      <button type="button" onClick={() => onOpen("security")} className="inline-flex h-9 items-center rounded-xl bg-[#0f5448] px-4 text-xs font-semibold text-white hover:bg-[#0b4239]">Change password</button>
    </div>}
    {/* category chips */}
    <div className="flex flex-wrap gap-2">
      {(["All", ...groups] as const).map((name) => {
        const count = name === "All" ? sections.length : sections.filter((section) => section.group === name).length;
        const active = group === name;
        return <button key={name} type="button" onClick={() => setGroup(name)}
          className={cn("inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors", active ? "border-[#0f5448] bg-[#0f5448] text-white" : "border-[#d8e5e0] bg-white text-[#36574e] hover:bg-[#f2f7f5]")}>
          {name === "All" && <LayoutGrid size={15} />}{name}
          <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-white/20" : "bg-[#eef4f1] text-[#5f7e75]")}>{count}</span>
        </button>;
      })}
    </div>

    {/* overview */}
    <div className={cn("grid gap-4", canLogs ? "xl:grid-cols-[1fr_1fr_minmax(260px,.8fr)]" : "")}>
      {canLogs && <section className={cardClass}>
        <div className={cardHead}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#153d34]"><span className="grid size-7 place-items-center rounded-lg bg-[#e9f5f1] text-[#0f5448]"><History size={15} /></span>Recent changes</h3>
          <button type="button" onClick={() => onOpen("audit")} className={linkClass}>Activity history</button>
        </div>
        <ul className="space-y-2.5">
          {(audit?.rows ?? []).map((row) => { const v = verb(row.action); return <li key={row.id} className="flex items-start gap-2.5">
            <span className={cn("mt-0.5 inline-flex h-5 w-16 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold", v.tone)}>{v.text}</span>
            <div className="min-w-0"><p className="truncate text-[13px] font-medium text-[#36574e]">{title(row)}</p><p className="text-[11px] text-[#89a099]">{row.actor_name ?? "System"} · {short(row.created_at)}</p></div>
          </li>; })}
          {audit && !audit.rows.length && <li className="py-4 text-center text-xs text-[#89a099]">No changes yet.</li>}
          {!audit && <li className="py-4 text-center text-xs text-[#89a099]">Loading…</li>}
        </ul>
      </section>}
      {canLogs && <section className={cardClass}>
        <div className={cardHead}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#153d34]">
            <span className="grid size-7 place-items-center rounded-lg bg-rose-50 text-rose-600"><TriangleAlert size={15} /></span>Errors
            {errors && errors.total > 0 && <span className="rounded-full bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 tabular-nums">{errors.total.toLocaleString()}</span>}
          </h3>
          <button type="button" onClick={() => onOpen("errors")} className={linkClass}>Error log</button>
        </div>
        <ul className="space-y-2.5">
          {(errors?.rows ?? []).map((row) => <li key={row.id} className="flex items-start gap-2.5">
            <span className={cn("mt-0.5 inline-flex h-5 w-12 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold tabular-nums", row.level === "error" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700")}>{row.status}</span>
            <div className="min-w-0"><p className="truncate text-[13px] font-medium text-[#36574e]" title={row.message}>{row.message}</p><p className="truncate text-[11px] text-[#89a099]">{row.user_name ?? "—"} · {short(row.created_at)}{row.path ? ` · ${row.path}` : ""}</p></div>
          </li>)}
          {errors && !errors.rows.length && <li className="py-4 text-center text-xs text-emerald-700">No errors. Everything is running fine.</li>}
          {!errors && <li className="py-4 text-center text-xs text-[#89a099]">Loading…</li>}
        </ul>
      </section>}
      <section className={cardClass}>
        <div className={cardHead}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#153d34]"><span className="grid size-7 place-items-center rounded-lg bg-[#e9f5f1] text-[#0f5448]"><MonitorSmartphone size={15} /></span>Login sessions</h3>
          <button type="button" onClick={() => onOpen("sessions")} className={linkClass}>Sessions</button>
        </div>
        <div className="rounded-xl bg-[#f2f8f5] p-3">
          <p className="text-sm font-semibold text-[#0f5448]">{sessions ? `${sessions.length} device${sessions.length === 1 ? "" : "s"} signed in` : "Loading…"}</p>
          <p className="mt-0.5 text-xs text-[#5f7e75]">{canManageUsers ? `${people} team member${people === 1 ? "" : "s"} active in the last 24 hours` : "Your account on all devices"}</p>
        </div>
        {errors && <div className={cn("mt-3 rounded-xl p-3", errors.last24h.errors ? "bg-rose-50" : "bg-[#f7faf9]")}>
          <p className={cn("text-sm font-semibold", errors.last24h.errors ? "text-rose-700" : "text-[#36574e]")}>{errors.last24h.errors ? `${errors.last24h.errors} server error${errors.last24h.errors === 1 ? "" : "s"} today` : "No server errors today"}</p>
          <p className="mt-0.5 text-xs text-[#789088]">{errors.last24h.warnings} request{errors.last24h.warnings === 1 ? "" : "s"} refused in the last 24 hours</p>
        </div>}
      </section>
    </div>

    {/* recently opened */}
    {recent.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <span className="me-1 text-xs font-medium text-[#789088]">Recently opened</span>
      {recent.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => onOpen(id)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#d8e5e0] bg-white px-3 text-xs font-medium text-[#36574e] hover:bg-[#f2f7f5]"><Icon size={13} className="text-[#0f5448]" />{label}</button>)}
    </div>}

    {/* tiles */}
    {shown.map((name) => <section key={name}>
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[.12em] text-[#5f7e75]">{name}</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {sections.filter((section) => section.group === name).map(({ id, label, description, icon: Icon }) => <button key={id} type="button" onClick={() => onOpen(id)}
          className="flex min-w-0 items-center gap-3 rounded-[14px] border border-[#d8e5e0] bg-white p-4 text-start transition-colors hover:border-[#0f5448]/40 hover:bg-[#f9fbfa]">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e9f5f1] text-[#0f5448]"><Icon size={18} /></span>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-[#153d34]">{label}</span><span className="mt-0.5 block text-xs leading-snug text-[#789088]">{description}</span></span>
        </button>)}
      </div>
    </section>)}
  </div>;
}
