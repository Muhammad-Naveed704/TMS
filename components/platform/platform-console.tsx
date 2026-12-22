"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, Building2, Check, Copy, ExternalLink, KeyRound, LayoutDashboard, LogOut, Plus, RefreshCw, Search, ShieldCheck, Truck, UserCog, Users, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { Badge, Button } from "@/components/ui/primitives";
import { Pagination, paginate } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { AppLoader } from "@/components/ui/app-loader";
import { hasErrors, isEmail, PASSWORD_RULES, passwordProblems, subdomainProblem, toastError, toastFieldErrors, type FieldErrors } from "@/lib/validation";

type Admin = { id: string; name: string; email: string };
type Company = { id: string; name: string; slug: string; status: "active" | "suspended"; plan: string; contact_email: string | null; notes: string | null; created_at: string; users: number; active_users: number; vehicles: number; drivers: number; shipments: number; shipments_30d: number; last_login_at: string | null };
type CompanyDetail = Company & { clients: number; revenue_30d: number; timezone: string; currency: string; admins: { id: string; name: string; email: string; status: string; last_login_at: string | null; force_password_change: boolean; level: number }[]; activity: ActivityRow[] };
type ActivityRow = { id: string; action: string; metadata: Record<string, unknown>; created_at: string; admin_name: string | null; company_name?: string | null };
type Overview = { companies: number; active_companies: number; suspended_companies: number; trial_companies: number; users: number; users_active_7d: number; vehicles: number; shipments_30d: number; growth: { label: string; companies: number }[] };
type PlatformAdminRow = Admin & { status: string; last_login_at: string | null; created_at: string; is_self: boolean };
type Credentials = { title: string; link?: string; email: string; password: string; emailStatus?: { sent: boolean; dev: boolean; error: string | null } };

/**
 * The owner opens a company as its hidden Level 0 user (full rights) in a new tab; the console stays open here.
 * The tab is opened first (in the click) so the browser does not block it as a pop-up.
 */
async function openCompany(id: string, name: string) {
  const tab = window.open("", "_blank");
  try {
    await api.post(`/api/platform/companies/${id}/open`, {});
    if (tab) tab.location.href = "/"; else window.open("/", "_blank");
    toast.success(`${name} opened in a new tab`);
  } catch (e) { tab?.close(); toastError(e, "Could not open the company"); }
}
type View = "overview" | "companies" | "admins" | "activity" | "account";

const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3000";
const tenantUrl = (slug: string) => `${ROOT_DOMAIN.startsWith("localhost") ? "http" : "https"}://${slug}.${ROOT_DOMAIN}`;
const when = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(v)) : "Never");
const money = (v: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", notation: "compact", maximumFractionDigits: 1 }).format(Number(v ?? 0));
const actionText = (a: string) => a.replace(/^(company|platform)\./, "").replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const slugify = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const nav: { id: View; label: string; icon: typeof Building2 }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard }, { id: "companies", label: "Companies", icon: Building2 },
  { id: "admins", label: "Platform team", icon: UserCog }, { id: "activity", label: "Activity log", icon: Activity }, { id: "account", label: "My account", icon: KeyRound },
];

/** Application-owner console: everything above the companies (tenants). */
export function PlatformConsole() {
  const router = useRouter();
  const [me, setMe] = useState<Admin | null>(null);
  const [view, setView] = useState<View>("overview");
  const [credentials, setCredentials] = useState<Credentials | null>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try { setMe(await api.get<Admin>("/api/platform/auth/me")); }
      catch { router.replace("/platform/login"); }
    }, 0);
    return () => clearTimeout(timer);
  }, [router]);

  async function signOut() { await api.post("/api/platform/auth/logout", {}); router.replace("/platform/login"); }

  if (!me) return <AppLoader dark message="Checking platform session" />;

  return <div className="min-h-screen bg-(--fp-bg-eef5f2)">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[250px] flex-col bg-(--fp-bg-093f36) p-4 text-fixed-emerald-100/70 lg:flex">
      <div className="flex items-center gap-3 px-2 py-3"><span className="grid size-10 place-items-center rounded-xl bg-(--fp-bg-ef6c3b) text-white"><Building2 size={19} /></span><div><p className="text-sm font-semibold text-white">FleetPulse</p><p className="text-[10px] font-bold uppercase tracking-[.16em] text-fixed-orange-200">Platform console</p></div></div>
      <nav className="mt-6 space-y-1">{nav.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => setView(id)} className={cn("flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition", view === id ? "bg-surface text-(--fp-tx-153d34)" : "hover:bg-white/5 hover:text-white")}><Icon size={17} />{label}</button>)}</nav>
      <div className="mt-auto rounded-2xl border border-white/10 bg-white/5 p-3">
        <p className="truncate text-sm font-semibold text-white">{me.name}</p><p className="truncate text-xs text-(--fp-tx-8ba099)">{me.email}</p>
        <button onClick={signOut} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 py-2 text-xs font-bold text-white hover:bg-white/15"><LogOut size={14} />Sign out</button>
      </div>
    </aside>
    <div className="lg:pl-[250px]">
      <header className="sticky top-0 z-20 flex min-h-[64px] items-center gap-3 border-b border-(--fp-ln-dce8e3) bg-surface/90 px-4 backdrop-blur sm:px-6">
        <CustomSelect variant="compact" aria-label="Section" value={view} onValueChange={(v) => setView(v as View)} options={nav.map((n) => ({ value: n.id, label: n.label }))} containerClassName="w-auto lg:hidden" className="h-10 min-w-[160px] text-sm" />
        <h1 className="hidden text-lg font-semibold text-(--fp-tx-153d34) lg:block">{nav.find((n) => n.id === view)?.label}</h1>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-(--fp-bg-edf7f4) px-3 py-1 text-xs font-semibold text-(--fp-tx-0f5448)"><ShieldCheck size={14} />Application owner</span>
        <button onClick={signOut} aria-label="Sign out" className="grid size-10 place-items-center rounded-xl border border-(--fp-ln-dce8e3) text-(--fp-tx-54736b) lg:hidden"><LogOut size={16} /></button>
      </header>
      <main className="mx-auto max-w-[1500px] p-4 sm:p-6">
        {view === "overview" && <OverviewView onOpenCompanies={() => setView("companies")} />}
        {view === "companies" && <CompaniesView onCredentials={setCredentials} />}
        {view === "admins" && <AdminsView onCredentials={setCredentials} />}
        {view === "activity" && <ActivityView />}
        {view === "account" && <AccountView />}
      </main>
    </div>
    {credentials && <CredentialsDialog data={credentials} onClose={() => setCredentials(null)} />}
  </div>;
}

function Stat({ label, value, note, icon: Icon }: { label: string; value: string | number; note?: string; icon: typeof Building2 }) {
  return <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 shadow-sm"><div className="flex items-center justify-between"><p className="text-xs font-bold text-(--fp-tx-789088)">{label}</p><span className="grid size-9 place-items-center rounded-xl bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)"><Icon size={17} /></span></div><p className="mt-2 text-2xl font-bold text-(--fp-tx-153d34)">{typeof value === "number" ? value.toLocaleString() : value}</p>{note && <p className="mt-1 text-xs text-(--fp-tx-789088)">{note}</p>}</div>;
}

function OverviewView({ onOpenCompanies }: { onOpenCompanies: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Overview>("/api/platform/overview")); } catch (e) { toastError(e, "Could not load overview"); } }, 0); return () => clearTimeout(t); }, []);
  if (!data) return <p className="text-sm text-(--fp-tx-789088)">Loading…</p>;
  return <div className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Companies" value={data.companies} note={`${data.active_companies} active · ${data.suspended_companies} suspended · ${data.trial_companies} on trial`} icon={Building2} />
      <Stat label="Users across companies" value={data.users} note={`${data.users_active_7d} signed in this week`} icon={Users} />
      <Stat label="Vehicles managed" value={data.vehicles} icon={Truck} />
      <Stat label="Shipments (30 days)" value={data.shipments_30d} icon={Activity} />
    </div>
    <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between"><div><h3 className="font-semibold text-(--fp-tx-153d34)">Company growth</h3><p className="text-xs text-(--fp-tx-789088)">Total companies on the platform, last 12 months</p></div><button onClick={onOpenCompanies} className="rounded-xl bg-(--fp-bg-0f5448) px-3 py-2 text-xs font-semibold text-white">Manage companies</button></div>
      <div className="mt-4 h-[260px]"><ResponsiveContainer><AreaChart data={data.growth}><CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e9efec" /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#87a098" }} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#87a098" }} /><Tooltip /><Area type="monotone" dataKey="companies" stroke="#0f5448" fill="#0f5448" fillOpacity={0.15} strokeWidth={2.5} /></AreaChart></ResponsiveContainer></div>
    </div>
  </div>;
}

function CompaniesView({ onCredentials }: { onCredentials: (c: Credentials) => void }) {
  const [rows, setRows] = useState<Company[]>([]);
  const [query, setQuery] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10);
  const [creating, setCreating] = useState(false); const [openId, setOpenId] = useState<string | null>(null);
  const load = useCallback(async () => { try { setRows(await api.get<Company[]>("/api/platform/companies")); } catch (e) { toastError(e, "Could not load companies"); } }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  const filtered = useMemo(() => rows.filter((c) => (!status || c.status === status) && (!query || [c.name, c.slug, c.contact_email].some((v) => v?.toLowerCase().includes(query.toLowerCase())))), [rows, query, status]);
  return <div className="space-y-4">
    <div className="flex flex-col gap-3 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-3 shadow-sm sm:flex-row">
      <label className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--fp-tx-8ba099)" /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search company name, web address name or email…" className="h-11 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) pl-9 pr-3 text-sm outline-none placeholder:text-(--fp-tx-8ba099) focus:border-(--fp-ln-66a595)" /></label>
      <CustomSelect variant="compact" aria-label="Status filter" value={status} onValueChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "All statuses" }, { value: "active", label: "Active" }, { value: "suspended", label: "Blocked" }]} containerClassName="w-auto" className="h-11 min-w-[150px] text-sm" />
      <button onClick={() => setCreating(true)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white hover:bg-(--fp-bg-0b4239)"><Plus size={16} />New company</button>
    </div>
    <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-sm">
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm">
        <thead><tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-789088)"><th className="px-5 py-3">Company</th><th className="px-4 py-3">Workspace</th><th className="px-4 py-3">Plan</th><th className="px-4 py-3">Users</th><th className="px-4 py-3">Vehicles</th><th className="px-4 py-3">Shipments (30d)</th><th className="px-4 py-3">Last sign-in</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Open</th></tr></thead>
        <tbody className="divide-y divide-(--fp-ln-edf2ef)">
          {paginate(filtered, page, pageSize).map((c) => <tr key={c.id} onClick={() => setOpenId(c.id)} className="cursor-pointer hover:bg-(--fp-bg-edf7f4)/40">
            <td className="px-5 py-3.5"><p className="font-semibold text-(--fp-tx-153d34)">{c.name}</p><p className="text-xs text-(--fp-tx-789088)">{c.contact_email ?? "—"}</p></td>
            <td className="px-4 py-3.5 font-mono text-xs text-(--fp-tx-0f5448)">{c.slug}.{ROOT_DOMAIN}</td>
            <td className="px-4 py-3.5 capitalize">{c.plan}</td>
            <td className="px-4 py-3.5">{c.active_users}/{c.users}</td>
            <td className="px-4 py-3.5">{c.vehicles}</td>
            <td className="px-4 py-3.5">{c.shipments_30d.toLocaleString()}</td>
            <td className="px-4 py-3.5 text-xs text-(--fp-tx-789088)">{when(c.last_login_at)}</td>
            <td className="px-4 py-3.5"><Badge tone={c.status === "active" ? "success" : "danger"}>{c.status}</Badge></td>
            <td className="px-4 py-3.5 text-right"><button type="button" disabled={c.status !== "active"} onClick={(event) => { event.stopPropagation(); openCompany(c.id, c.name); }} title={c.status === "active" ? `Open ${c.name} with full access (Level 0)` : "Unblock the company first"} className="inline-flex items-center gap-1 rounded-lg border border-(--fp-ln-dce8e3) px-2.5 py-1.5 text-xs font-semibold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-edf7f4) disabled:opacity-40"><ExternalLink size={13} />Open company</button></td>
          </tr>)}
          {!filtered.length && <tr><td colSpan={9} className="py-14 text-center text-sm text-(--fp-tx-789088)">No companies match.</td></tr>}
        </tbody>
      </table></div>
      <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
    </div>
    {creating && <CreateCompanyDialog onClose={() => setCreating(false)} onCreated={(cred) => { setCreating(false); load(); onCredentials(cred); }} />}
    {openId && <CompanyDialog id={openId} onClose={() => setOpenId(null)} onChanged={load} onCredentials={onCredentials} />}
  </div>;
}

function CreateCompanyDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (c: Credentials) => void }) {
  const [form, setForm] = useState({ name: "", slug: "", plan: "", contact_email: "", admin_name: "", admin_email: "" });
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const set = (key: keyof typeof form, value: string, extra: Partial<typeof form> = {}) => { setForm({ ...form, [key]: value, ...extra }); if (errors[key]) setErrors({ ...errors, [key]: undefined }); };
  function validate() {
    const next: FieldErrors = {
      name: form.name.trim().length < 2 ? "Company name must be at least 2 characters" : undefined,
      slug: subdomainProblem(form.slug) ?? undefined,
      contact_email: form.contact_email && !isEmail(form.contact_email) ? "Contact email is not a valid email address" : undefined,
      admin_name: form.admin_name.trim().length < 2 ? "Admin name must be at least 2 characters" : undefined,
      admin_email: !form.admin_email.trim() ? "Admin email is required" : !isEmail(form.admin_email) ? "Admin email is not a valid email address" : undefined,
    };
    setErrors(next);
    return next;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validate();
    if (hasErrors(found)) return toastFieldErrors(found);
    setSaving(true);
    try {
      const result = await api.post<{ company: { slug: string; name: string }; admin: { email: string }; temporary_password: string; email: Credentials["emailStatus"] }>("/api/platform/companies", { ...form, plan: form.plan || "standard", contact_email: form.contact_email || null });
      toast.success(`${result.company.name} is ready`);
      onCreated({ title: `${result.company.name} — company admin credentials`, link: tenantUrl(result.company.slug), email: result.admin.email, password: result.temporary_password, emailStatus: result.email });
    } catch (e) { toastError(e, "Could not create company"); }
    finally { setSaving(false); }
  }
  return <Modal title="New company" subtitle="Creates the workspace, its starter roles and the Company Admin (Level 1). You are its Level 0 owner." onClose={onClose}>
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FloatingInput required label="Company name" placeholder="e.g. Benchmatrix Logistics" containerClassName="sm:col-span-2" value={form.name} error={errors.name} onChange={(e) => { set("name", e.target.value, { slug: slugTouched ? form.slug : slugify(e.target.value) }); if (!slugTouched && errors.slug) setErrors((old) => ({ ...old, slug: undefined })); }} />
      <div className="sm:col-span-2"><FloatingInput required label="Web address name" placeholder="e.g. benchmatrix" value={form.slug} error={errors.slug} onChange={(e) => { setSlugTouched(true); set("slug", slugify(e.target.value)); }} /><p className="mt-1.5 text-xs text-(--fp-tx-789088)">Web address: <b className="font-mono text-(--fp-tx-0f5448)">{form.slug || "company"}.{ROOT_DOMAIN}</b></p></div>
      <CustomSelect label="Plan" placeholder="Select a plan (Standard if empty)" value={form.plan} onValueChange={(plan) => setForm({ ...form, plan })} options={[{ value: "trial", label: "Trial" }, { value: "standard", label: "Standard" }, { value: "enterprise", label: "Enterprise" }]} />
      <FloatingInput type="email" label="Billing / contact email" placeholder="e.g. accounts@benchmatrix.com" value={form.contact_email} error={errors.contact_email} onChange={(e) => set("contact_email", e.target.value)} />
      <p className="text-xs font-semibold uppercase tracking-[.12em] text-(--fp-tx-0f5448) sm:col-span-2">Company Admin (Level 1)</p>
      <FloatingInput required label="Admin full name" placeholder="e.g. Amir Khan" value={form.admin_name} error={errors.admin_name} onChange={(e) => set("admin_name", e.target.value)} />
      <FloatingInput required type="email" label="Admin email" placeholder="e.g. admin@benchmatrix.com" value={form.admin_email} error={errors.admin_email} onChange={(e) => set("admin_email", e.target.value)} />
      <p className="text-xs text-(--fp-tx-789088) sm:col-span-2">The admin gets a welcome email with the sign-in link and the first password <b className="font-mono">Admin@123</b>. They must set their own password at first sign-in. Archive and the logs are not given by default; you can grant them later.</p>
      <div className="flex justify-end gap-2 border-t border-(--fp-ln-edf2ef) pt-4 sm:col-span-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}Create company</button></div>
    </form>
  </Modal>;
}

function CompanyDialog({ id, onClose, onChanged, onCredentials }: { id: string; onClose: () => void; onChanged: () => void; onCredentials: (c: Credentials) => void }) {
  const [data, setData] = useState<CompanyDetail | null>(null);
  const [form, setForm] = useState({ name: "", plan: "", contact_email: "", notes: "" });
  const load = useCallback(async () => {
    try { const d = await api.get<CompanyDetail>(`/api/platform/companies/${id}`); setData(d); setForm({ name: d.name, plan: d.plan, contact_email: d.contact_email ?? "", notes: d.notes ?? "" }); }
    catch (e) { toastError(e, "Could not load company"); }
  }, [id]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  const [errors, setErrors] = useState<FieldErrors>({});
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found: FieldErrors = { name: form.name.trim().length < 2 ? "Company name must be at least 2 characters" : undefined, contact_email: form.contact_email && !isEmail(form.contact_email) ? "Contact email is not a valid email address" : undefined };
    setErrors(found);
    if (hasErrors(found)) return toastFieldErrors(found);
    try { await api.patch(`/api/platform/companies/${id}`, { name: form.name, plan: form.plan, contact_email: form.contact_email || null, notes: form.notes || null }); toast.success("Company updated"); load(); onChanged(); }
    catch (e) { toastError(e, "Update failed"); }
  }
  async function toggleStatus() {
    if (!data) return;
    const next = data.status === "active" ? "suspended" : "active";
    if (!(await confirmToast(next === "suspended" ? `Block ${data.name}?` : `Unblock ${data.name}?`, { description: next === "suspended" ? "All its users are signed out and cannot sign in until it is unblocked." : "Its users can sign in again." }))) return;
    try { await api.patch(`/api/platform/companies/${id}`, { status: next }); toast.success(next === "suspended" ? "Company blocked" : "Company unblocked"); load(); onChanged(); }
    catch (e) { toastError(e, "Status change failed"); }
  }
  async function resetPassword(user: CompanyDetail["admins"][number]) {
    if (!(await confirmToast(`Reset password for ${user.name}?`, { description: "A new one-time password is generated and they are signed out." }))) return;
    try { const r = await api.post<{ temporary_password: string }>(`/api/platform/companies/${id}/reset-password`, { user_id: user.id }); onCredentials({ title: `New password for ${user.name}`, link: data ? tenantUrl(data.slug) : undefined, email: user.email, password: r.temporary_password }); load(); }
    catch (e) { toastError(e, "Reset failed"); }
  }
  return <Modal title={data?.name ?? "Company"} subtitle={data ? `${data.slug}.${ROOT_DOMAIN}` : "Loading…"} onClose={onClose} wide>
    {!data ? <p className="text-sm text-(--fp-tx-789088)">Loading…</p> : <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={data.status === "active" ? "success" : "danger"}>{data.status}</Badge><span className="text-xs text-(--fp-tx-789088)">Created {when(data.created_at)} · {data.timezone} · {data.currency}</span>
        <button type="button" disabled={data.status !== "active"} onClick={() => openCompany(data.id, data.name)} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-(--fp-ln-dce8e3) px-2.5 py-1.5 text-xs font-semibold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-edf7f4) disabled:opacity-40"><ExternalLink size={13} />Open company</button>
        <button onClick={toggleStatus} className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold text-white", data.status === "active" ? "bg-rose-solid hover:bg-rose-500" : "bg-emerald-solid hover:bg-emerald-500")}>{data.status === "active" ? "Block company" : "Unblock company"}</button></div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{[["Users", `${data.active_users}/${data.users}`], ["Vehicles", data.vehicles], ["Drivers", data.drivers], ["Clients", data.clients], ["Shipments 30d", data.shipments_30d], ["Revenue 30d", money(data.revenue_30d)]].map(([l, v]) => <div key={String(l)} className="rounded-xl border border-(--fp-ln-dce8e3) p-3"><p className="text-[11px] font-bold text-(--fp-tx-789088)">{l}</p><p className="mt-1 text-lg font-semibold text-(--fp-tx-153d34)">{v}</p></div>)}</div>
      <div className="rounded-xl border border-(--fp-ln-dce8e3)">
        <p className="border-b border-(--fp-ln-edf2ef) px-4 py-3 text-sm font-semibold text-(--fp-tx-153d34)">Company administrators (L1)</p>
        <ul className="divide-y divide-(--fp-ln-edf2ef)">{data.admins.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm"><div className="min-w-0 flex-1"><p className="font-bold text-(--fp-tx-153d34)">{a.name} <span className="text-xs font-semibold text-(--fp-tx-789088)">· L{a.level}</span></p><p className="text-xs text-(--fp-tx-789088)">{a.email} · last sign-in {when(a.last_login_at)}{a.force_password_change ? " · must change password" : ""}</p></div><Badge tone={a.status === "active" ? "success" : "neutral"}>{a.status}</Badge><button onClick={() => resetPassword(a)} className="inline-flex items-center gap-1 rounded-lg border border-(--fp-ln-dce8e3) px-2.5 py-1.5 text-xs font-bold text-(--fp-tx-46675e) hover:bg-(--fp-bg-f7faf9)"><KeyRound size={13} />Reset password</button></li>)}{!data.admins.length && <li className="px-4 py-6 text-center text-xs text-(--fp-tx-789088)">No administrators found.</li>}</ul>
      </div>
      <form onSubmit={save} noValidate className="grid gap-4 rounded-xl border border-(--fp-ln-dce8e3) p-4 sm:grid-cols-2">
        <FloatingInput required label="Company name" placeholder="e.g. Benchmatrix Logistics" value={form.name} error={errors.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors({ ...errors, name: undefined }); }} />
        <CustomSelect label="Plan" placeholder="Select a plan" value={form.plan} onValueChange={(plan) => setForm({ ...form, plan })} options={[{ value: "trial", label: "Trial" }, { value: "standard", label: "Standard" }, { value: "enterprise", label: "Enterprise" }]} />
        <FloatingInput type="email" label="Billing / contact email" placeholder="e.g. accounts@company.com" containerClassName="sm:col-span-2" value={form.contact_email} error={errors.contact_email} onChange={(e) => { setForm({ ...form, contact_email: e.target.value }); setErrors({ ...errors, contact_email: undefined }); }} />
        <FloatingTextarea label="Internal notes" placeholder="e.g. Signed annual contract, 25 trucks, renews in March" containerClassName="sm:col-span-2" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <div className="flex justify-end sm:col-span-2"><button className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white"><Check size={15} />Save details</button></div>
      </form>
      {data.activity.length > 0 && <div className="rounded-xl border border-(--fp-ln-dce8e3)"><p className="border-b border-(--fp-ln-edf2ef) px-4 py-3 text-sm font-semibold text-(--fp-tx-153d34)">Platform actions on this company</p><ul className="divide-y divide-(--fp-ln-edf2ef)">{data.activity.map((a) => <li key={a.id} className="flex justify-between gap-3 px-4 py-2.5 text-xs"><span className="font-bold text-(--fp-tx-46675e)">{actionText(a.action)} <span className="font-normal text-(--fp-tx-789088)">by {a.admin_name ?? "—"}</span></span><span className="text-(--fp-tx-789088)">{when(a.created_at)}</span></li>)}</ul></div>}
    </div>}
  </Modal>;
}

function AdminsView({ onCredentials }: { onCredentials: (c: Credentials) => void }) {
  const [rows, setRows] = useState<PlatformAdminRow[]>([]);
  const [form, setForm] = useState({ name: "", email: "" });
  const load = useCallback(async () => { try { setRows(await api.get<PlatformAdminRow[]>("/api/platform/admins")); } catch (e) { toastError(e, "Could not load team"); } }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  const [errors, setErrors] = useState<FieldErrors>({});
  async function add(event: React.FormEvent) {
    event.preventDefault();
    const found: FieldErrors = { name: form.name.trim().length < 2 ? "Name must be at least 2 characters" : undefined, email: !form.email.trim() ? "Email is required" : !isEmail(form.email) ? "Enter a valid email address" : undefined };
    setErrors(found);
    if (hasErrors(found)) return toastFieldErrors(found);
    try { const r = await api.post<{ admin: { email: string; name: string }; temporary_password: string }>("/api/platform/admins", form); setForm({ name: "", email: "" }); load(); onCredentials({ title: `Platform access for ${r.admin.name}`, link: `${window.location.origin}/platform/login`, email: r.admin.email, password: r.temporary_password }); }
    catch (e) { toastError(e, "Could not add admin"); }
  }
  async function toggle(a: PlatformAdminRow) {
    const next = a.status === "active" ? "suspended" : "active";
    if (!(await confirmToast(`${next === "suspended" ? "Block" : "Unblock"} ${a.name}?`))) return;
    try { await api.patch(`/api/platform/admins/${a.id}`, { status: next }); load(); } catch (e) { toastError(e, "Update failed"); }
  }
  return <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
    <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-sm"><table className="w-full text-left text-sm"><thead><tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-789088)"><th className="px-5 py-3">Name</th><th className="px-4 py-3">Last sign-in</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr></thead>
      <tbody className="divide-y divide-(--fp-ln-edf2ef)">{rows.map((a) => <tr key={a.id}><td className="px-5 py-3.5"><p className="font-bold text-(--fp-tx-153d34)">{a.name} {a.is_self && <span className="ml-1 rounded bg-(--fp-bg-0f5448) px-1 text-[9px] font-semibold text-white">YOU</span>}</p><p className="text-xs text-(--fp-tx-789088)">{a.email}</p></td><td className="px-4 py-3.5 text-xs text-(--fp-tx-789088)">{when(a.last_login_at)}</td><td className="px-4 py-3.5"><Badge tone={a.status === "active" ? "success" : "neutral"}>{a.status}</Badge></td><td className="px-5 py-3.5 text-right">{!a.is_self && <button onClick={() => toggle(a)} className="rounded-lg border border-(--fp-ln-dce8e3) px-2.5 py-1.5 text-xs font-bold text-(--fp-tx-46675e) hover:bg-(--fp-bg-f7faf9)">{a.status === "active" ? "Block" : "Unblock"}</button>}</td></tr>)}</tbody></table></div>
    <form onSubmit={add} noValidate className="space-y-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 shadow-sm"><h3 className="font-semibold text-(--fp-tx-153d34)">Add platform admin</h3><p className="text-xs text-(--fp-tx-789088)">Platform admins can create, edit and block every company. Give this only to your own team.</p>
      <FloatingInput required label="Full name" placeholder="e.g. Sara Ahmed" value={form.name} error={errors.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors({ ...errors, name: undefined }); }} />
      <FloatingInput required type="email" label="Email" placeholder="e.g. sara@yourcompany.com" value={form.email} error={errors.email} onChange={(e) => { setForm({ ...form, email: e.target.value }); setErrors({ ...errors, email: undefined }); }} />
      <button className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-semibold text-white"><Plus size={16} />Add admin</button></form>
  </div>;
}

function ActivityView() {
  const [rows, setRows] = useState<ActivityRow[]>([]); const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10);
  useEffect(() => { const t = setTimeout(async () => { try { setRows(await api.get<ActivityRow[]>("/api/platform/activity")); } catch (e) { toastError(e, "Could not load activity"); } }, 0); return () => clearTimeout(t); }, []);
  return <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-789088)"><th className="px-5 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Company</th><th className="px-4 py-3">Details</th></tr></thead>
    <tbody className="divide-y divide-(--fp-ln-edf2ef)">{paginate(rows, page, pageSize).map((a) => <tr key={a.id}><td className="px-5 py-3 text-xs text-(--fp-tx-789088)">{when(a.created_at)}</td><td className="px-4 py-3 font-bold text-(--fp-tx-153d34)">{a.admin_name ?? "—"}</td><td className="px-4 py-3">{actionText(a.action)}</td><td className="px-4 py-3">{a.company_name ?? "—"}</td><td className="max-w-[280px] truncate px-4 py-3 font-mono text-[11px] text-(--fp-tx-789088)">{Object.entries(a.metadata ?? {}).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`).join(" · ") || "—"}</td></tr>)}{!rows.length && <tr><td colSpan={5} className="py-12 text-center text-sm text-(--fp-tx-789088)">No activity yet.</td></tr>}</tbody></table></div>
    <Pagination page={page} pageSize={pageSize} total={rows.length} onPageChange={setPage} onPageSizeChange={setPageSize} /></div>;
}

function AccountView() {
  const [form, setForm] = useState({ current_password: "", new_password: "", confirm: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form, value: string) => { setForm({ ...form, [key]: value }); if (errors[key]) setErrors({ ...errors, [key]: undefined }); };
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems = passwordProblems(form.new_password);
    const found: FieldErrors = {
      current_password: !form.current_password ? "Current password is required" : undefined,
      new_password: !form.new_password ? "New password is required" : problems.length ? `New password needs: ${problems.join(", ").toLowerCase()}` : form.new_password === form.current_password ? "New password must be different from the current one" : undefined,
      confirm: form.confirm !== form.new_password ? "Passwords do not match" : undefined,
    };
    setErrors(found);
    if (hasErrors(found)) return toastFieldErrors(found);
    setSaving(true);
    try { await api.post("/api/platform/auth/password", { current_password: form.current_password, new_password: form.new_password }); toast.success("Password changed"); setForm({ current_password: "", new_password: "", confirm: "" }); }
    catch (e) { toastError(e, "Could not change password"); } finally { setSaving(false); }
  }
  return <form onSubmit={submit} noValidate className="max-w-lg space-y-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 shadow-sm">
    <h3 className="font-semibold text-(--fp-tx-153d34)">Change platform password</h3>
    <FloatingInput required type="password" label="Current password" placeholder="Your current password" autoComplete="current-password" value={form.current_password} error={errors.current_password} onChange={(e) => set("current_password", e.target.value)} />
    <FloatingInput required type="password" label="New password" placeholder="e.g. Fleet-Owner-2027" autoComplete="new-password" value={form.new_password} error={errors.new_password} onChange={(e) => set("new_password", e.target.value)} />
    <ul className="grid gap-1 text-xs sm:grid-cols-2">{PASSWORD_RULES.map((rule) => { const ok = rule.test(form.new_password); return <li key={rule.label} className={cn("flex items-center gap-1.5", ok ? "text-emerald-700" : "text-(--fp-tx-8ba099)")}><Check size={13} className={ok ? "" : "opacity-30"} />{rule.label}</li>; })}</ul>
    <FloatingInput required type="password" label="Confirm new password" placeholder="Type the new password again" autoComplete="new-password" value={form.confirm} error={errors.confirm} onChange={(e) => set("confirm", e.target.value)} />
    <button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}Update password</button>
  </form>;
}

function Modal({ title, subtitle, onClose, children, wide }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-093f36)/60 backdrop-blur-sm" />
    <Dialog.Content className={cn("fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-surface shadow-2xl outline-none", wide ? "max-w-4xl" : "max-w-2xl")}>
      <div className="flex items-start justify-between bg-(--fp-bg-093f36) px-6 py-5 text-white"><div><Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>{subtitle && <Dialog.Description className="mt-1 font-mono text-xs text-fixed-orange-200">{subtitle}</Dialog.Description>}</div><Dialog.Close aria-label="Close" className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close></div>
      <div className="p-6">{children}</div>
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

/** Shows a one-time password exactly once, with copy buttons. */
function CredentialsDialog({ data, onClose }: { data: Credentials; onClose: () => void }) {
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Copy failed"));
  const all = `${data.link ? `Workspace: ${data.link}\n` : ""}Email: ${data.email}\nTemporary password: ${data.password}\n(You will be asked to set a new password at first sign-in.)`;
  return <Modal title={data.title} subtitle="Copy now — this password is shown only once." onClose={onClose}>
    <div className="space-y-3">
      {[["Workspace link", data.link], ["Email", data.email], ["Temporary password", data.password]].filter(([, v]) => v).map(([label, value]) => <div key={label} className="flex items-center gap-3 rounded-xl border border-(--fp-ln-dce8e3) p-3"><div className="min-w-0 flex-1"><p className="text-[11px] font-bold uppercase tracking-wide text-(--fp-tx-789088)">{label}</p><p className="truncate font-mono text-sm font-bold text-(--fp-tx-153d34)">{value}</p></div><button onClick={() => copy(value!)} aria-label={`Copy ${label}`} className="grid size-9 place-items-center rounded-lg border border-(--fp-ln-dce8e3) text-(--fp-tx-54736b) hover:bg-(--fp-bg-f7faf9)"><Copy size={15} /></button></div>)}
      {data.emailStatus && (data.emailStatus.sent
        ? <p className="rounded-xl bg-(--fp-bg-e9f5f1) px-3 py-2 text-xs font-semibold text-(--fp-tx-0f5448)">Welcome email sent to {data.email}.</p>
        : <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{data.emailStatus.dev ? "Email is not set up on this server (RESEND_API_KEY), so the welcome email was only printed in the server log." : `Welcome email could not be sent: ${data.emailStatus.error}`} Share these details yourself.</p>)}
      <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Until subdomain routing is switched on, company users sign in at the normal login page ({typeof window !== "undefined" ? window.location.origin : ""}/login) with this email and password.</p>
      <div className="flex justify-end gap-2 pt-2"><button onClick={() => copy(all)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-46675e)"><Copy size={15} />Copy all</button><button onClick={onClose} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white"><Check size={15} />Done</button></div>
    </div>
  </Modal>;
}
