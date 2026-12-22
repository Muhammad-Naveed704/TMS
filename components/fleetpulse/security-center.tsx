"use client";

import { Fragment, useEffect, useState } from "react";
import { ChevronDown, Laptop, LogOut, RefreshCw, RotateCcw, Search, Smartphone, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { api, archiveApi } from "@/lib/api-client";
import { confirmToastEn } from "@/lib/confirm-toast";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput } from "@/components/ui/floating-input";
import { Pagination } from "@/components/ui/pagination";

// Settings stays in English, so these screens use plain English text.

const when = (value: string) => new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const ago = (value: string, now: number) => {
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60_000));
  if (minutes < 2) return "active now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
};

/** "Chrome on Windows" from a user-agent string. */
function device(userAgent: string | null) {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone / iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "unknown device";
  return { label: ua ? `${browser} on ${os}` : "Unknown device", mobile: /Android|iPhone|iPad|Mobile/.test(ua) };
}

const card = "overflow-hidden rounded-[16px] border border-(--fp-ln-d8e5e0) bg-surface";
const head = "flex flex-wrap items-start justify-between gap-3 border-b border-(--fp-ln-e8f0ed) px-5 py-4";
const smallButton = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-semibold text-(--fp-tx-36574e) transition-colors hover:bg-(--fp-bg-f2f7f5) disabled:opacity-50";
const input = "h-10 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-sm text-(--fp-tx-153d34) outline-none focus:border-(--fp-ln-0f5448)";

/** Load JSON for a key; `loading` is true until the answer for the current key arrives. */
function useLoad<T>(url: string, version: number) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  const key = `${url}#${version}`;
  useEffect(() => {
    let alive = true;
    api.get<T>(url)
      .then((data) => { if (alive) setState({ key, data, error: null }); })
      .catch((error) => { if (alive) setState({ key, data: null, error: error instanceof Error ? error.message : "Could not load" }); });
    return () => { alive = false; };
  }, [url, key]);
  return { data: state.data, error: state.error, loading: state.key !== key };
}

/** Wait until typing stops before searching. */
function useDebounced(value: string, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setDebounced(value), delay); return () => clearTimeout(timer); }, [value, delay]);
  return debounced;
}

// ---------------------------------------------------------------- login sessions

type Session = { id: string; user_id: string; user_name: string; user_email: string; ip_address: string | null; user_agent: string | null; created_at: string; last_seen_at: string; current: boolean };

/** Where the account is signed in, with sign-out per device. Admins (users.manage) can also see the whole company. */
export function LoginSessions({ canManage }: { canManage: boolean }) {
  const [scope, setScope] = useState<"mine" | "company">("mine");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const { data, loading } = useLoad<Session[]>(`/api/auth/sessions${scope === "company" ? "?scope=company" : ""}`, version);
  const rows = data ?? [];

  async function end(session: Session) {
    const yes = await confirmToastEn(scope === "company" && !session.current ? `Sign out ${session.user_name} on this device?` : "Sign out this device?", { description: `${device(session.user_agent).label}${session.ip_address ? ` · ${session.ip_address}` : ""}`, danger: true });
    if (!yes) return;
    setBusy(session.id);
    try { await api.delete(`/api/auth/sessions/${session.id}`); toast.success("Device signed out"); setVersion((v) => v + 1); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not sign out the device"); }
    finally { setBusy(null); }
  }
  async function endOthers() {
    const yes = await confirmToastEn("Sign out all your other devices?", { description: "You stay signed in on this device only.", danger: true });
    if (!yes) return;
    setBusy("others");
    try { const result = await api.delete<{ ended: number }>("/api/auth/sessions/others"); toast.success(`${result.ended} device(s) signed out`); setVersion((v) => v + 1); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not sign out the devices"); }
    finally { setBusy(null); }
  }
  async function endUser(session: Session) {
    const yes = await confirmToastEn(`Sign out ${session.user_name} everywhere?`, { description: "Every device of this user is signed out. They must log in again.", danger: true });
    if (!yes) return;
    setBusy(session.user_id);
    try { const result = await api.delete<{ ended: number }>(`/api/users/${session.user_id}/sessions`); toast.success(`${result.ended} device(s) signed out`); setVersion((v) => v + 1); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not sign out the user"); }
    finally { setBusy(null); }
  }

  const others = rows.filter((row) => !row.current && (scope === "mine" || row.user_id === rows.find((r) => r.current)?.user_id)).length;
  return <section className={card}>
    <header className={head}>
      <div>
        <h3 className="font-semibold text-(--fp-tx-153d34)">Login sessions</h3>
        <p className="mt-1 text-xs text-(--fp-tx-789088)">Devices where {scope === "mine" ? "your account" : "your team"} is signed in. Sign out any device you do not know.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canManage && <div className="grid grid-cols-2 gap-1 rounded-xl bg-(--fp-bg-f1f6f4) p-1 text-xs font-semibold">
          {(["mine", "company"] as const).map((value) => <button key={value} type="button" onClick={() => setScope(value)} className={cn("h-7 rounded-lg px-3 transition-colors", scope === value ? "bg-surface text-(--fp-tx-0f5448)" : "text-(--fp-tx-6b847c) hover:text-(--fp-tx-0f5448)")}>{value === "mine" ? "My devices" : "Whole company"}</button>)}
        </div>}
        <button type="button" onClick={() => setVersion((v) => v + 1)} className={smallButton} aria-label="Refresh"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
        {scope === "mine" && others > 0 && <button type="button" onClick={endOthers} disabled={busy === "others"} className={cn(smallButton, "text-rose-600 hover:bg-rose-50")}><LogOut size={14} />Sign out other devices</button>}
      </div>
    </header>
    <ul className="divide-y divide-(--fp-ln-e8f0ed)">
      {rows.map((row) => {
        const info = device(row.user_agent);
        const Icon = info.mobile ? Smartphone : Laptop;
        return <li key={row.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px]", row.current ? "bg-(--fp-bg-0f5448) text-white" : "bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)")}><Icon size={17} /></span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-(--fp-tx-31584f)">
              {scope === "company" && <span>{row.user_name} ·</span>}{info.label}
              {row.current && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">This device</span>}
            </p>
            <p className="mt-0.5 text-xs text-(--fp-tx-789088)">IP {row.ip_address ?? "not recorded"} · signed in {when(row.created_at)} · {ago(row.last_seen_at, now)}</p>
          </div>
          {!row.current && <button type="button" onClick={() => end(row)} disabled={busy === row.id} className={smallButton}><LogOut size={14} />Sign out</button>}
          {scope === "company" && !row.current && <button type="button" onClick={() => endUser(row)} disabled={busy === row.user_id} className={cn(smallButton, "text-rose-600 hover:bg-rose-50")}>Everywhere</button>}
        </li>;
      })}
      {!rows.length && <li className="p-8 text-center text-sm text-(--fp-tx-789088)">{loading ? "Loading sessions…" : "No active sessions."}</li>}
    </ul>
  </section>;
}

// ---------------------------------------------------------------- activity history (audit log)

type AuditRow = { id: string; action: string; entity_type: string; entity_id: string | null; metadata: Record<string, unknown>; created_at: string; ip_address: string | null; user_agent: string | null; actor_name: string | null; actor_email: string | null };
type AuditPage = { rows: AuditRow[]; total: number; entities: string[] };

const show = (value: unknown) => value === null || value === undefined || value === "" ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value);
const words = (value: string) => value.replaceAll("_", " ").replaceAll(".", " · ");

/** Who changed what and when, with old → new values. */
export function AuditLogPanel() {
  const [search, setSearch] = useState("");
  const [entity, setEntity] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const q = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (q) params.set("q", q);
  if (entity !== "all") params.set("entity", entity);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const { data, loading } = useLoad<AuditPage>(`/api/audit?${params}`, version);

  return <section className={card}>
    <header className={head}>
      <div>
        <h3 className="font-semibold text-(--fp-tx-153d34)">Activity history</h3>
        <p className="mt-1 text-xs text-(--fp-tx-789088)">Every important change: who did it, when, from which IP, and the old and new values.</p>
      </div>
      <button type="button" onClick={() => setVersion((v) => v + 1)} className={smallButton} aria-label="Refresh"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b border-(--fp-ln-e8f0ed) px-5 py-3">
      <label className="relative min-w-[200px] flex-1">
        <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-89a099)" />
        <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search action, user, invoice no., amount…" className={cn(input, "w-full ps-9")} />
      </label>
      <div className="w-44"><CustomSelect label="Record type" value={entity} onValueChange={(value) => { setEntity(value); setPage(1); }} options={[{ value: "all", label: "All records" }, ...(data?.entities ?? []).map((value) => ({ value, label: words(value) }))]} /></div>
      <FloatingInput type="date" label="From date" value={from} max={to || undefined} onChange={(event) => { setFrom(event.target.value); setPage(1); }} containerClassName="w-44" className="h-10" />
      <FloatingInput type="date" label="To date" value={to} min={from || undefined} onChange={(event) => { setTo(event.target.value); setPage(1); }} containerClassName="w-44" className="h-10" />
    </div>
    <ul className="divide-y divide-(--fp-ln-e8f0ed)">
      {(data?.rows ?? []).map((row) => {
        const changes = row.metadata?.changes as Record<string, { from: unknown; to: unknown }> | undefined;
        const record = row.metadata?.record as Record<string, unknown> | undefined;
        const extra = Object.fromEntries(Object.entries(row.metadata ?? {}).filter(([key]) => key !== "changes" && key !== "record"));
        const expanded = open === row.id;
        return <li key={row.id}>
          <button type="button" onClick={() => setOpen(expanded ? null : row.id)} className="flex w-full items-center gap-3 px-5 py-3 text-start hover:bg-(--fp-bg-f9fbfa)">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold capitalize text-(--fp-tx-31584f)">{words(row.action)}</p>
              <p className="mt-0.5 truncate text-xs text-(--fp-tx-789088)">{row.actor_name ?? "System"} · {row.entity_type}{changes ? ` · ${Object.keys(changes).length} field(s) changed` : ""}{row.ip_address ? ` · IP ${row.ip_address}` : ""}</p>
            </div>
            <time className="shrink-0 text-xs font-medium text-(--fp-tx-8aa098)">{when(row.created_at)}</time>
            <ChevronDown size={15} className={cn("shrink-0 text-(--fp-tx-9fb2ac) transition-transform", expanded && "rotate-180")} />
          </button>
          {expanded && <div className="space-y-3 bg-(--fp-bg-f9fbfa) px-5 pb-4 text-xs">
            {changes && Object.keys(changes).length > 0 && <table className="w-full table-fixed overflow-hidden rounded-lg border border-(--fp-ln-e3ece8) bg-surface">
              <thead><tr className="bg-(--fp-bg-f4f8f6) text-[10px] font-semibold uppercase tracking-wider text-(--fp-tx-89a099)"><th className="w-1/4 px-3 py-2 text-start">Field</th><th className="px-3 py-2 text-start">Old value</th><th className="px-3 py-2 text-start">New value</th></tr></thead>
              <tbody className="divide-y divide-(--fp-ln-edf2ef)">{Object.entries(changes).map(([field, change]) => <tr key={field}><td className="px-3 py-2 font-semibold text-(--fp-tx-36574e)">{words(field)}</td><td className="break-words px-3 py-2 text-rose-700">{show(change.from)}</td><td className="break-words px-3 py-2 text-emerald-700">{show(change.to)}</td></tr>)}</tbody>
            </table>}
            {record && <dl className="grid gap-x-4 gap-y-1.5 rounded-lg border border-(--fp-ln-e3ece8) bg-surface p-3 sm:grid-cols-2">{Object.entries(record).filter(([, value]) => value !== null && value !== "").slice(0, 30).map(([key, value]) => <div key={key} className="flex gap-2"><dt className="shrink-0 text-(--fp-tx-89a099)">{words(key)}:</dt><dd className="min-w-0 break-words font-medium text-(--fp-tx-36574e)">{show(value)}</dd></div>)}</dl>}
            {Object.keys(extra).length > 0 && <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">{Object.entries(extra).map(([key, value]) => <div key={key} className="flex gap-2"><dt className="shrink-0 text-(--fp-tx-89a099)">{words(key)}:</dt><dd className="min-w-0 break-words font-medium text-(--fp-tx-36574e)">{show(value)}</dd></div>)}</dl>}
            <p className="text-(--fp-tx-89a099)">{row.actor_email ?? ""}{row.user_agent ? ` · ${device(row.user_agent).label}` : ""}</p>
          </div>}
        </li>;
      })}
      {!data?.rows.length && <li className="p-8 text-center text-sm text-(--fp-tx-789088)">{loading ? "Loading activity…" : "No activity found."}</li>}
    </ul>
    {(data?.total ?? 0) > 25 && <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPageChange={setPage} />}
  </section>;
}

// ---------------------------------------------------------------- error log

type ErrorRow = { id: string; request_id: string | null; method: string | null; path: string | null; status: number; level: "error" | "warning"; message: string; error_code: string | null; details: unknown; stack: string | null; ip_address: string | null; user_agent: string | null; created_at: string; user_name: string | null; user_email: string | null };
type ErrorPage = { rows: ErrorRow[]; total: number; last24h: { errors: number; warnings: number } };

/** Failed API requests: server errors (red) and refused requests such as validation or permission problems (amber). */
export function ErrorLogPanel() {
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("all");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const q = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (q) params.set("q", q);
  if (level !== "all") params.set("level", level);
  const { data, loading } = useLoad<ErrorPage>(`/api/errors?${params}`, version);

  return <section className={card}>
    <header className={head}>
      <div>
        <h3 className="font-semibold text-(--fp-tx-153d34)">Error log</h3>
        <p className="mt-1 text-xs text-(--fp-tx-789088)">Requests that failed. Red = server error (needs fixing). Amber = request refused (wrong input, no permission, business rule).</p>
      </div>
      <div className="flex items-center gap-2">
        {data && <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", data.last24h.errors ? "bg-rose-50 text-rose-700" : "bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)")}>{data.last24h.errors} errors · {data.last24h.warnings} refused in 24 h</span>}
        <button type="button" onClick={() => setVersion((v) => v + 1)} className={smallButton} aria-label="Refresh"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
      </div>
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b border-(--fp-ln-e8f0ed) px-5 py-3">
      <label className="relative min-w-[200px] flex-1">
        <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-89a099)" />
        <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search message, API path, user, status or Error ID…" className={cn(input, "w-full ps-9")} />
      </label>
      <div className="w-44"><CustomSelect label="Type" value={level} onValueChange={(value) => { setLevel(value); setPage(1); }} options={[{ value: "all", label: "All" }, { value: "error", label: "Server errors" }, { value: "warning", label: "Refused requests" }]} /></div>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-start text-xs">
        <thead><tr className="border-b border-(--fp-ln-e8f0ed) bg-(--fp-bg-f9fbfa) text-[10px] font-semibold uppercase tracking-wider text-(--fp-tx-89a099)">
          <th className="w-20 px-5 py-2.5 text-start">Status</th><th className="px-3 py-2.5 text-start">API</th><th className="px-3 py-2.5 text-start">Message</th><th className="px-3 py-2.5 text-start">User</th><th className="px-5 py-2.5 text-start">Time</th>
        </tr></thead>
        <tbody className="divide-y divide-(--fp-ln-edf2ef)">
          {(data?.rows ?? []).map((row) => {
            const expanded = open === row.id;
            return <Fragment key={row.id}>
              <tr onClick={() => setOpen(expanded ? null : row.id)} className="cursor-pointer hover:bg-(--fp-bg-f9fbfa)">
                <td className="px-5 py-3"><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold tabular-nums", row.level === "error" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700")}>{row.level === "error" && <TriangleAlert size={11} />}{row.status}</span></td>
                <td className="max-w-[220px] truncate px-3 py-3 font-mono text-[11px] text-(--fp-tx-36574e)" title={row.path ?? ""}><b className="font-semibold">{row.method ?? ""}</b> {row.path ?? "—"}</td>
                <td className="max-w-[300px] truncate px-3 py-3 text-(--fp-tx-36574e)" title={row.message}>{row.message}</td>
                <td className="max-w-[140px] truncate px-3 py-3 text-(--fp-tx-5f7e75)">{row.user_name ?? "—"}</td>
                <td className="whitespace-nowrap px-5 py-3 text-start text-(--fp-tx-8aa098)">{when(row.created_at)}</td>
              </tr>
              {expanded && <tr className="bg-(--fp-bg-f9fbfa)"><td colSpan={5} className="space-y-2 px-5 pb-4 pt-1">
                <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  {([["Error ID", row.request_id], ["Error code", row.error_code], ["User", row.user_email], ["IP address", row.ip_address], ["Device", row.user_agent ? device(row.user_agent).label : null]] as const).map(([label, value]) => <div key={label} className="flex gap-2"><dt className="shrink-0 text-(--fp-tx-89a099)">{label}:</dt><dd className="min-w-0 break-all font-medium text-(--fp-tx-36574e)">{value ?? "—"}</dd></div>)}
                </dl>
                {row.details != null && <pre className="max-h-48 overflow-auto rounded-lg border border-(--fp-ln-e3ece8) bg-surface p-3 font-mono text-[11px] text-(--fp-tx-36574e)">{JSON.stringify(row.details, null, 2)}</pre>}
                {row.stack && <pre className="max-h-60 overflow-auto rounded-lg border border-rose-100 bg-surface p-3 font-mono text-[11px] text-rose-800">{row.stack}</pre>}
              </td></tr>}
            </Fragment>;
          })}
          {!data?.rows.length && <tr><td colSpan={5} className="p-8 text-center text-sm text-(--fp-tx-789088)">{loading ? "Loading errors…" : "No errors. Everything is running fine."}</td></tr>}
        </tbody>
      </table>
    </div>
    {(data?.total ?? 0) > 25 && <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPageChange={setPage} />}
  </section>;
}

// ---------------------------------------------------------------- archive

type ArchivedRow = { id: string; entity_type: string; entity_id: string; label: string; archived_at: string; expires_at: string; archived_by_name: string | null; days_left: number; related_rows: number };
type ArchivePage = { rows: ArchivedRow[]; total: number; page: number; pageSize: number; entities: string[] };

const entityNames: Record<string, string> = { client: "Customer", driver: "Driver", vehicle: "Vehicle", invoice: "Invoice", maintenance: "Maintenance", shipment: "Booking", expense: "Expense" };

/** Deleted records, kept for 30 days: restore them, or delete them forever. */
export function ArchivePanel() {
  const [search, setSearch] = useState("");
  const [entity, setEntity] = useState("all");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const q = useDebounced(search);
  const params = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (q) params.set("q", q);
  if (entity !== "all") params.set("entity", entity);
  const { data, loading } = useLoad<ArchivePage>(`/api/archive?${params}`, version);

  async function restore(row: ArchivedRow) {
    setBusy(row.id);
    try { await archiveApi.restore(row.id); toast.success(`${row.label} restored`); setVersion((v) => v + 1); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not restore"); }
    finally { setBusy(null); }
  }
  async function purge(row: ArchivedRow) {
    const yes = await confirmToastEn(`Delete ${row.label} forever?`, { description: "It cannot be restored after this.", danger: true });
    if (!yes) return;
    setBusy(row.id);
    try { await archiveApi.purge(row.id); toast.success("Deleted forever"); setVersion((v) => v + 1); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete"); }
    finally { setBusy(null); }
  }

  return <section className={card}>
    <header className={head}>
      <div>
        <h3 className="font-semibold text-(--fp-tx-153d34)">Archive</h3>
        <p className="mt-1 text-xs text-(--fp-tx-789088)">Deleted records stay here for 30 days. Restore brings back the record with its items, payments and history.</p>
      </div>
      <button type="button" onClick={() => setVersion((v) => v + 1)} className={smallButton} aria-label="Refresh"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b border-(--fp-ln-e8f0ed) px-5 py-3">
      <label className="relative min-w-[200px] flex-1">
        <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-89a099)" />
        <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, number or who deleted it…" className={cn(input, "w-full ps-9")} />
      </label>
      <div className="w-44"><CustomSelect label="Type" value={entity} onValueChange={(value) => { setEntity(value); setPage(1); }} options={[{ value: "all", label: "All" }, ...Object.entries(entityNames).map(([value, label]) => ({ value, label }))]} /></div>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-start text-xs">
        <thead><tr className="border-b border-(--fp-ln-e8f0ed) bg-(--fp-bg-f9fbfa) text-[10px] font-semibold uppercase tracking-wider text-(--fp-tx-89a099)">
          <th className="w-28 px-5 py-2.5 text-start">Type</th><th className="px-3 py-2.5 text-start">Record</th><th className="px-3 py-2.5 text-start">Deleted by</th><th className="px-3 py-2.5 text-start">When</th><th className="px-3 py-2.5 text-start">Days left</th><th className="px-5 py-2.5 text-end">Actions</th>
        </tr></thead>
        <tbody className="divide-y divide-(--fp-ln-edf2ef)">
          {(data?.rows ?? []).map((row) => <tr key={row.id} className="hover:bg-(--fp-bg-f9fbfa)">
            <td className="px-5 py-3"><span className="rounded-full bg-(--fp-bg-f2f6f4) px-2 py-0.5 font-semibold text-(--fp-tx-5f7e75)">{entityNames[row.entity_type] ?? row.entity_type}</span></td>
            <td className="max-w-[300px] px-3 py-3 text-(--fp-tx-153d34)"><p className="truncate font-semibold" title={row.label}>{row.label}</p>{row.related_rows > 0 && <p className="text-[11px] text-(--fp-tx-89a099)">+ {row.related_rows} related row{row.related_rows === 1 ? "" : "s"}</p>}</td>
            <td className="max-w-[140px] truncate px-3 py-3 text-(--fp-tx-5f7e75)">{row.archived_by_name ?? "—"}</td>
            <td className="whitespace-nowrap px-3 py-3 text-(--fp-tx-8aa098)">{when(row.archived_at)}</td>
            <td className="px-3 py-3"><span className={cn("font-semibold tabular-nums", row.days_left <= 3 ? "text-amber-700" : "text-(--fp-tx-5f7e75)")}>{row.days_left}</span></td>
            <td className="px-5 py-3"><div className="flex justify-end gap-2">
              <button type="button" disabled={busy === row.id} onClick={() => restore(row)} className={cn(smallButton, "border-(--fp-ln-0f5448) text-(--fp-tx-0f5448)")}><RotateCcw size={13} />Restore</button>
              <button type="button" disabled={busy === row.id} onClick={() => purge(row)} className={cn(smallButton, "text-rose-700 hover:bg-rose-50")} aria-label="Delete forever" title="Delete forever"><Trash2 size={13} /></button>
            </div></td>
          </tr>)}
          {!data?.rows.length && <tr><td colSpan={6} className="p-8 text-center text-sm text-(--fp-tx-789088)">{loading ? "Loading archive…" : "The archive is empty. Deleted records will show here."}</td></tr>}
        </tbody>
      </table>
    </div>
    {(data?.total ?? 0) > 25 && <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPageChange={setPage} />}
  </section>;
}
