"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  AlertTriangle, ArrowLeft, Ban, CalendarClock, Car, Check, CheckCircle2, CircleDollarSign, ClipboardList, Clock3, Cog, Droplets, Fan, Fuel,
  Gauge, Hammer, Info, Lightbulb, Package, Pencil, Play, Plus, Printer, ReceiptText, RefreshCw, Search, Settings2, ShieldCheck, Snowflake, Trash2,
  Truck, UserRound, Wind, Wrench, X, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { useT } from "@/components/i18n/language-provider";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { printNode } from "@/lib/print-node";
import { readUrlParam, useUrlSync } from "@/lib/url-state";
import { cn } from "@/lib/utils";
import {
  categoryLineType, jobKinds, jobNumber, jobPriorities, jobStatuses, lineTypes, requestNumber, vehicleSystems,
  type LineType, type ServiceVehicle, type WorkshopDetail, type WorkshopIndex, type WorkshopJob, type WorkshopRequest, type WorkshopRequestLine,
} from "@/lib/workshop";

// ---------- words, colours, formatting ----------
const endpoint = "/api/workshop";
const TZ = "Asia/Karachi";
const karachiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const rupees = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });
const money = (value: number | string | null | undefined) => `Rs ${rupees.format(Math.round(Number(value ?? 0)))}`;
const money2 = (value: number) => `Rs ${new Intl.NumberFormat("en-PK", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value)}`;
const fmtDate = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", timeZone: TZ }).format(new Date(value.length === 10 ? `${value}T12:00:00+05:00` : value)) : "—";
const fmtDateTime = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(value)) : "—";
/** yyyy-mm-dd + n days (calendar, no time zone shift). */
const addDays = (iso: string, days: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const PM_SCOPE = "Periodic service: change engine oil and oil / fuel / air filters, grease all points, check brakes, tyres, lights, belts, coolant and leaks.";
const km = (value: number | null | undefined) => value == null ? "—" : `${rupees.format(value)} km`;

const STATUS_UI: Record<string, { label: string; chip: string; dot: string }> = {
  planned: { label: "Planned", chip: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  in_progress: { label: "In progress", chip: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  completed: { label: "Completed", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  cancelled: { label: "Cancelled", chip: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
  pending: { label: "Waiting for approval", chip: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  approved: { label: "Approved", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  rejected: { label: "Rejected", chip: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
  withdrawn: { label: "Withdrawn", chip: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
};
const PRIORITY_UI: Record<string, { label: string; chip: string }> = {
  normal: { label: "Normal", chip: "bg-slate-100 text-slate-700 ring-slate-200" },
  high: { label: "High", chip: "bg-orange-50 text-orange-700 ring-orange-200" },
  critical: { label: "Critical", chip: "bg-rose-50 text-rose-700 ring-rose-200" },
};
const KIND_LABEL: Record<string, string> = { corrective: "Repair (breakdown / fault)", preventive: "Preventive service" };
/** Line types of an MRER bill: colour follows the type everywhere. The colours are theme vars (hex = light value). */
const TYPE_UI: Record<LineType, { label: string; icon: typeof Car; color: string; unit: string }> = {
  part: { label: "Parts", icon: Package, color: "var(--color-indigo-600, #4f46e5)", unit: "pcs" },
  labour: { label: "Labour", icon: Hammer, color: "var(--color-teal-700, #0f766e)", unit: "hrs" },
  outside: { label: "Outside work", icon: Wrench, color: "var(--color-orange-600, #ea580c)", unit: "job" },
  consumable: { label: "Oil & consumables", icon: Droplets, color: "var(--color-yellow-600, #ca8a04)", unit: "ltr" },
  tyre: { label: "Tyres", icon: Gauge, color: "var(--color-sky-600, #0284c7)", unit: "pcs" },
  other: { label: "Other", icon: Info, color: "var(--color-slate-500, #64748b)", unit: "" },
};
const SYSTEM_UI: Record<string, { label: string; icon: typeof Car }> = {
  engine: { label: "Engine", icon: Cog }, transmission: { label: "Gearbox", icon: Settings2 }, clutch: { label: "Clutch", icon: Settings2 },
  brakes: { label: "Brakes", icon: ShieldCheck }, suspension: { label: "Suspension", icon: Truck }, steering: { label: "Steering", icon: Car },
  tyres: { label: "Tyres", icon: Gauge }, electrical: { label: "Electrical / battery", icon: Lightbulb }, cooling: { label: "Cooling / radiator", icon: Fan },
  fuel_system: { label: "Fuel system", icon: Fuel }, exhaust: { label: "Exhaust", icon: Wind }, ac: { label: "AC", icon: Snowflake },
  body: { label: "Body & paint", icon: Truck }, cabin: { label: "Cabin & seats", icon: Car }, service: { label: "Oil & filter service", icon: Droplets },
  other: { label: "Other", icon: Info },
};
const sys = (key: string) => SYSTEM_UI[key] ?? SYSTEM_UI.other;

const panel = "min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]";
const ghostBtn = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-surface px-3 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
const primaryBtn = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-(--fp-bg-0f5448) px-3.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50";

function Chip({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", className)}>{children}</span>;
}
function StatusChip({ status }: { status: string }) {
  const t = useT();
  const ui = STATUS_UI[status] ?? STATUS_UI.planned;
  return <Chip className={ui.chip}><span className={cn("size-1.5 rounded-full", ui.dot)} />{t(ui.label)}</Chip>;
}
function SystemIcon({ system, size = 13 }: { system: string; size?: number }) {
  const Icon = sys(system).icon;
  return <Icon size={size} />;
}
function TypeIcon({ type, size = 13 }: { type: LineType; size?: number }) {
  const Icon = (TYPE_UI[type] ?? TYPE_UI.other).icon;
  return <Icon size={size} />;
}

type Editor =
  | { kind: "create"; vehicle?: ServiceVehicle }
  | { kind: "edit" | "start" | "complete" | "cancel"; job: WorkshopJob }
  | { kind: "decide"; job: WorkshopJob; request: WorkshopRequest; decision: "approved" | "rejected" | "withdrawn" };

function useRead<T>(url: string | null, revision: number, delay = 0) {
  const [result, setResult] = useState<{ url: string; revision: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!url) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await api.get<T>(url);
        if (active) setResult({ url, revision, data });
      } catch (error) {
        if (active) setResult({ url, revision, error: error instanceof Error ? error.message : "Could not load workshop data" });
      }
    }, delay);
    return () => { active = false; clearTimeout(timer); };
  }, [url, revision, delay]);
  return result?.url === url && result?.revision === revision ? result : undefined;
}

// ======================================================================
export function WorkshopWorkspace() {
  const t = useT();
  const { user, can } = useAuth();
  const [tab, setTab] = useState<"jobs" | "service">(() => readUrlParam("tab") === "service" ? "service" : "jobs");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<string | null>(() => readUrlParam("job"));
  const [mrerFor, setMrerFor] = useState<string | null>(() => readUrlParam("mrer"));
  // ?new=1 (from the old records page) opens the new job card form straight away.
  const [editor, setEditor] = useState<Editor | null>(() => readUrlParam("new") === "1" ? { kind: "create" } : null);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const returnScroll = useRef(0);
  useUrlSync({ tab: tab === "service" ? "service" : null, job: selected, mrer: selected && mrerFor === selected ? "1" : null });

  const params = new URLSearchParams({ q: query.trim(), filter });
  const indexUrl = `${endpoint}?${params}`;
  const index = useRead<WorkshopIndex>(indexUrl, revision, 180);
  const service = useRead<ServiceVehicle[]>(`${endpoint}?view=service`, revision);
  const detail = useRead<WorkshopDetail>(selected ? `${endpoint}?id=${selected}` : null, revision);
  const [extra, setExtra] = useState<{ base: WorkshopIndex; jobs: WorkshopJob[]; next: number | null }>();
  const loadingNext = useRef(false);
  const [paging, setPaging] = useState(false);
  const [pageFailed, setPageFailed] = useState(false);
  const base = index?.data;
  const append = extra && extra.base === base ? extra : undefined;
  const jobs = [...(base?.jobs ?? []), ...(append?.jobs ?? [])];
  const next = append ? append.next : base?.next;
  const serviceVehicles = service?.data ?? [];
  // Tab badge: trucks due within 30 days (or overdue) that have no preventive job card yet.
  const due = serviceVehicles.filter((vehicle) => vehicle.due_in !== null && vehicle.due_in <= 30 && !vehicle.open_preventive);

  function openJob(id: string) { returnScroll.current = window.scrollY; setSelected(id); window.scrollTo({ top: 0, behavior: "instant" }); }
  function back() { setSelected(null); setMrerFor(null); requestAnimationFrame(() => window.scrollTo({ top: returnScroll.current, behavior: "instant" })); }

  async function showMore() {
    if (!base || !next || loadingNext.current) return;
    loadingNext.current = true;
    setPaging(true);
    setPageFailed(false);
    try {
      const page = await api.get<WorkshopIndex>(`${indexUrl}&before=${next}`);
      setExtra({ base, jobs: [...(append?.jobs ?? []), ...page.jobs], next: page.next });
    } catch (error) {
      setPageFailed(true);
      toast.error(error instanceof Error ? error.message : t("Could not load workshop data"));
    } finally { loadingNext.current = false; setPaging(false); }
  }

  async function save(payload: Record<string, unknown>, success = "Workshop record saved") {
    if (saving) return false;
    setSaving(true);
    try {
      const { id } = await api.post<{ id: string }>(endpoint, payload);
      setEditor(null);
      setSelected(id);
      setRevision((value) => value + 1);
      if (payload.action === "create") window.scrollTo({ top: 0, behavior: "instant" });
      toast.success(t(success));
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not save workshop record"));
      return false;
    } finally { setSaving(false); }
  }

  // ---- MRER entry page ----
  if (selected && mrerFor === selected && detail?.data) {
    return <MrerForm job={detail.data.job} saving={saving} onClose={() => setMrerFor(null)}
      onSave={async (payload) => { if (await save({ ...payload, action: "request", job_id: selected }, "MRER submitted for approval")) setMrerFor(null); }} />;
  }

  const tiles = [
    { name: "Planned", count: base?.counts.planned, filter: "planned", icon: CalendarClock, iconClass: "bg-indigo-50 text-indigo-600" },
    { name: "In progress", count: base?.counts.in_progress, filter: "in_progress", icon: Wrench, iconClass: "bg-sky-50 text-sky-600" },
    { name: "MRERs to approve", count: base?.counts.review, filter: "review", icon: ReceiptText, iconClass: "bg-amber-50 text-amber-700" },
    { name: "Completed", count: base?.counts.completed, filter: "completed", icon: CheckCircle2, iconClass: "bg-emerald-50 text-emerald-600" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {selected ? (
          <button type="button" onClick={back} className={ghostBtn}><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back to job cards")}</button>
        ) : (
          <div role="tablist" className="inline-grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {([{ value: "jobs", text: "Job cards", icon: ClipboardList }, { value: "service", text: "Preventive service", icon: CalendarClock }] as const).map(({ value, text, icon: Icon }) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)}
                className={cn("inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition", tab === value ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900")}>
                <Icon size={15} />{t(text)}{value === "service" && due.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">{due.length}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label={t("Refresh")} title={t("Refresh")} onClick={() => setRevision((value) => value + 1)} className="grid size-9 place-items-center rounded-lg border border-slate-200 bg-surface text-slate-600 hover:bg-slate-50"><RefreshCw size={15} /></button>
          {!selected && <button type="button" className={primaryBtn} onClick={() => setEditor({ kind: "create" })}><Plus size={15} />{t("New job card")}</button>}
        </div>
      </div>

      {selected ? (
        detail?.data ? <JobDetail detail={detail.data} reviewer={can("workshop.approve")} userId={user?.id} saving={saving}
          onLine={(payload, success) => save({ ...payload, job_id: selected }, success)}
          onEdit={setEditor} onAddMrer={() => { setMrerFor(selected); window.scrollTo({ top: 0, behavior: "instant" }); }} />
          : <Message error={detail?.error} />
      ) : tab === "service" ? (
        <ServiceQueue vehicles={service?.data} error={service?.error} onPlan={(vehicle) => setEditor({ kind: "create", vehicle })} onOpenJob={openJob} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {tiles.map((tile) => <button key={tile.filter} type="button" aria-pressed={filter === tile.filter} onClick={() => { setPageFailed(false); setFilter(tile.filter === filter ? "all" : tile.filter); }}
              className={cn(panel, "flex items-center justify-between gap-3 p-4 text-start transition hover:border-slate-300", filter === tile.filter && "border-slate-900 ring-1 ring-slate-900")}>
              <span><span className="block text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t(tile.name)}</span><strong className="mt-1 block text-2xl tabular-nums text-slate-900">{tile.count ?? "—"}</strong></span>
              <span className={cn("grid size-9 place-items-center rounded-lg", tile.iconClass)}><tile.icon size={17} /></span>
            </button>)}
            <div className={cn(panel, "col-span-2 flex items-center justify-between gap-3 p-4 lg:col-span-1")}>
              <span><span className="block text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t("Workshop cost this month")}</span><strong className="mt-1 block truncate text-xl tabular-nums text-slate-900">{base ? money(base.counts.month_cost) : "—"}</strong></span>
              <span className="grid size-9 place-items-center rounded-lg bg-slate-100 text-slate-600"><CircleDollarSign size={17} /></span>
            </div>
          </div>
          <section className={cn(panel, "overflow-hidden")}>
            <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              <h2 className="me-2 text-[15px] font-semibold text-slate-900">{t("Job cards")}</h2>
              <label className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search size={15} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="search" maxLength={120} aria-label={t("Search job cards")} placeholder={t("Search job no, truck, workshop, mechanic")} value={query}
                  onChange={(event) => { setPageFailed(false); setQuery(event.target.value); }} className="h-9 w-full rounded-lg border border-slate-200 bg-surface ps-9 pe-3 text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100" />
              </label>
              <CustomSelect variant="compact" aria-label={t("Status filter")} value={filter} onValueChange={(value) => { setPageFailed(false); setFilter(value); }}
                options={[{ value: "all", label: t("All statuses") }, { value: "review", label: t("MRERs to approve") }, ...jobStatuses.map((status) => ({ value: status, label: t(STATUS_UI[status].label) }))]} containerClassName="w-auto" className="h-9 min-w-[150px] text-sm" />
            </header>
            {!index?.data ? <Message error={index?.error} /> : !jobs.length ? <Message text={t("No job cards match these filters.")} /> : (
              <div className="max-h-[36rem] overflow-auto" onScroll={(event) => { const box = event.currentTarget; if (!pageFailed && box.scrollHeight - box.scrollTop - box.clientHeight < 80) void showMore(); }}>
                <table className="w-full min-w-[1000px] table-fixed text-start text-sm">
                  <colgroup><col className="w-[25%]" /><col className="w-[13%]" /><col className="w-[16%]" /><col className="w-[11%]" /><col className="w-[11%]" /><col className="w-[12%]" /><col className="w-[12%]" /></colgroup>
                  <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">
                    <tr>{[["Job card"], ["Truck"], ["Workshop / mechanic"], ["Scheduled"], ["Status"], ["Approved MRER", "end"], ["Final cost", "end"]].map(([column, align]) => <th key={column} scope="col" className={cn("px-4 py-3", align === "end" ? "text-end" : "text-start")}>{t(column)}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobs.map((job) => (
                      <tr key={job.id} tabIndex={0} onClick={() => openJob(job.id)} onKeyDown={(event) => { if (event.key === "Enter") openJob(job.id); }} className="cursor-pointer outline-none transition hover:bg-slate-50 focus-visible:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="truncate text-sm font-semibold text-slate-900">{job.title}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500"><span className="font-mono">{jobNumber(job.number)}</span>·<span>{t(job.kind === "preventive" ? "Preventive" : "Repair")}</span>{job.priority !== "normal" && <Chip className={PRIORITY_UI[job.priority].chip}>{t(PRIORITY_UI[job.priority].label)}</Chip>}</p>
                        </td>
                        <td className="px-4 py-3"><p className="font-semibold text-slate-800">{job.registration_number}</p>{job.odometer_in != null && <p className="text-xs text-slate-500">{km(job.odometer_in)}</p>}</td>
                        <td className="px-4 py-3"><p className="truncate text-slate-700">{job.workshop_name || "—"}</p><p className="truncate text-xs text-slate-500">{job.mechanic || ""}</p></td>
                        <td className="px-4 py-3 tabular-nums text-slate-700">{fmtDate(job.scheduled_on)}</td>
                        <td className="px-4 py-3"><StatusChip status={job.status} />{job.pending > 0 && <p className="mt-1 text-[11px] font-semibold text-amber-700">{t("{count} MRER waiting", { count: job.pending })}</p>}</td>
                        <td className="px-4 py-3 text-end font-semibold tabular-nums text-slate-900">{Number(job.approved) ? money(job.approved) : <span className="text-slate-400">—</span>}</td>
                        <td className="px-4 py-3 text-end font-semibold tabular-nums text-slate-900">{job.actual_cost != null ? money(job.actual_cost) : <span className="text-slate-400">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {next != null && <footer className="border-t border-slate-100 px-4 py-2"><button type="button" className={ghostBtn} disabled={paging} onClick={() => void showMore()}>{t(paging ? "Loading…" : pageFailed ? "Retry" : "Load more")}</button></footer>}
          </section>
        </>
      )}
      {editor && <WorkshopEditor editor={editor} vehicles={serviceVehicles} vehicleError={service?.error} saving={saving} costs={detail?.data?.costs} requests={detail?.data?.requests} onClose={() => setEditor(null)} onSave={(payload) => void save(payload)} />}
    </div>
  );
}

// ---------- preventive service queue ----------
type QueueView = "action" | "planned" | "all" | "nodate";
function ServiceQueue({ vehicles, error, onPlan, onOpenJob }: { vehicles?: ServiceVehicle[]; error?: string; onPlan: (vehicle: ServiceVehicle) => void; onOpenJob: (id: string) => void }) {
  const t = useT();
  const [view, setView] = useState<QueueView>("action");
  if (!vehicles) return <section className={panel}><Message error={error} /></section>;
  const dated = vehicles.filter((v) => v.due_in !== null);
  const overdue = dated.filter((v) => (v.due_in ?? 0) < 0 && !v.open_preventive);
  const week = dated.filter((v) => (v.due_in ?? 0) >= 0 && (v.due_in ?? 0) <= 7 && !v.open_preventive);
  const month = dated.filter((v) => (v.due_in ?? 0) > 7 && (v.due_in ?? 0) <= 30 && !v.open_preventive);
  const planned = vehicles.filter((v) => v.open_preventive);
  const noDate = vehicles.filter((v) => v.due_in === null);
  const rows = view === "action" ? [...overdue, ...week, ...month] : view === "planned" ? planned : view === "nodate" ? noDate : vehicles;
  const tiles = [
    { label: "Overdue", hint: "Service date passed", count: overdue.length, tone: "text-rose-600", bar: "bg-rose-500", icon: AlertTriangle, iconClass: "bg-rose-50 text-rose-600" },
    { label: "Due this week", hint: "Next 7 days", count: week.length, tone: "text-amber-700", bar: "bg-amber-500", icon: Clock3, iconClass: "bg-amber-50 text-amber-700" },
    { label: "Due this month", hint: "8 to 30 days", count: month.length, tone: "text-sky-700", bar: "bg-sky-500", icon: CalendarClock, iconClass: "bg-sky-50 text-sky-600" },
    { label: "Job card open", hint: "Planned or in workshop", count: planned.length, tone: "text-emerald-700", bar: "bg-emerald-500", icon: CheckCircle2, iconClass: "bg-emerald-50 text-emerald-600" },
  ];
  const views: { value: QueueView; label: string; count: number }[] = [
    { value: "action", label: "Needs a job card", count: overdue.length + week.length + month.length },
    { value: "planned", label: "Job card open", count: planned.length },
    { value: "all", label: "All trucks", count: vehicles.length },
    { value: "nodate", label: "No service date", count: noDate.length },
  ];
  return (
    <div className="space-y-5">
      <section className={cn(panel, "flex flex-wrap items-start gap-4 p-5")}>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--fp-bg-0f766e) text-white"><CalendarClock size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-slate-900">{t("Preventive service (PM)")}</h2>
          <p className="mt-0.5 max-w-3xl text-sm leading-relaxed text-slate-600">{t("Regular service by date (oil, filters, grease, brake and tyre check) before a truck breaks down on the road. Open a job card before the due date. When you close it, set the next service date so the cycle continues.")}</p>
        </div>
        <ol className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
          {["Due date", "Plan job card", "Service + MRER bill", "Close & set next date"].map((step, index) => <li key={step} className="flex items-center gap-1.5">{index > 0 && <span className="text-slate-300">→</span>}<span className="rounded-full bg-slate-100 px-2.5 py-1">{index + 1}. {t(step)}</span></li>)}
        </ol>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => <div key={tile.label} className={cn(panel, "relative overflow-hidden p-4")}>
          <span className={cn("absolute inset-x-0 top-0 h-1", tile.bar)} />
          <div className="flex items-center justify-between gap-3">
            <span><span className="block text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t(tile.label)}</span><strong className={cn("mt-1 block text-2xl tabular-nums", tile.count ? tile.tone : "text-slate-900")}>{tile.count}</strong><span className="text-[11px] text-slate-400">{t(tile.hint)}</span></span>
            <span className={cn("grid size-9 place-items-center rounded-lg", tile.iconClass)}><tile.icon size={17} /></span>
          </div>
        </div>)}
      </div>

      <section className={cn(panel, "overflow-hidden")}>
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
            {views.map((item) => <button key={item.value} type="button" role="tab" aria-selected={view === item.value} onClick={() => setView(item.value)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition", view === item.value ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900")}>
              {t(item.label)}<span className={cn("rounded-full px-1.5 text-[10px] tabular-nums", view === item.value ? "bg-ink-900 text-white" : "bg-surface text-slate-500")}>{item.count}</span>
            </button>)}
          </div>
        </header>
        {!rows.length ? <Message text={t(view === "action" ? "All trucks are covered. No service is due in the next 30 days without a job card." : "No trucks here.")} /> : (
          <div className="max-h-[36rem] overflow-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">
                <tr><th className="px-4 py-3 text-start">{t("Truck")}</th><th className="px-4 py-3 text-start">{t("Next service")}</th><th className="px-4 py-3 text-start">{t("Last service")}</th><th className="px-4 py-3 text-end">{t("Odometer now")}</th><th className="px-4 py-3 text-end">{t("Action")}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((vehicle) => {
                  const d = vehicle.due_in;
                  const tone = d === null ? "bg-slate-100 text-slate-600 ring-slate-200" : d < 0 ? "bg-rose-50 text-rose-700 ring-rose-200" : d <= 7 ? "bg-amber-50 text-amber-800 ring-amber-200" : d <= 30 ? "bg-sky-50 text-sky-700 ring-sky-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200";
                  return <tr key={vehicle.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><Truck size={16} /></span><div className="min-w-0"><p className="font-semibold text-slate-900">{vehicle.registration_number}</p><p className="truncate text-xs text-slate-500">{vehicle.make} {vehicle.model}</p></div></div></td>
                    <td className="px-4 py-3"><p className="font-medium tabular-nums text-slate-800">{vehicle.next_service_on ? fmtDate(vehicle.next_service_on) : "—"}</p>
                      <Chip className={cn("mt-1", tone)}>{d === null ? t("No date set") : d < 0 ? t("{count} days overdue", { count: Math.abs(d) }) : d === 0 ? t("Due today") : t("In {count} days", { count: d })}</Chip></td>
                    <td className="px-4 py-3">{vehicle.last_service_at ? <><p className="tabular-nums text-slate-700">{fmtDate(vehicle.last_service_at)}</p><p className="text-xs text-slate-500">{[vehicle.last_service_km != null ? km(vehicle.last_service_km) : null, vehicle.last_service_cost != null ? money(vehicle.last_service_cost) : null].filter(Boolean).join(" · ")}</p></> : <span className="text-xs text-slate-400">{t("No PM job yet")}</span>}</td>
                    <td className="px-4 py-3 text-end tabular-nums text-slate-700">{km(vehicle.odometer_km)}</td>
                    <td className="px-4 py-3 text-end">
                      {vehicle.open_job_id ? (
                        <button type="button" onClick={() => onOpenJob(vehicle.open_job_id!)} className={cn(ghostBtn, "ms-auto")}><span className="font-mono">{jobNumber(vehicle.open_job_number ?? 0)}</span><StatusChip status={vehicle.open_job_status ?? "planned"} /></button>
                      ) : (
                        <button type="button" onClick={() => onPlan(vehicle)} className={cn(d !== null && d <= 7 ? primaryBtn : ghostBtn, "ms-auto")}><Plus size={14} />{t("Plan service")}</button>
                      )}
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Message({ error, text }: { error?: string; text?: string }) {
  const t = useT();
  return <p role={error ? "alert" : "status"} className={cn("px-5 py-10 text-center text-sm", error ? "text-rose-700" : "text-slate-500")}>{error ?? text ?? t("Loading…")}</p>;
}

// ---------- job card page ----------
const STEPS = ["planned", "in_progress", "completed"] as const;

function JobDetail({ detail, reviewer, userId, saving, onEdit, onAddMrer, onLine }: {
  detail: WorkshopDetail; reviewer: boolean; userId?: string; saving: boolean; onEdit: (editor: Editor) => void; onAddMrer: () => void;
  onLine: LineSave;
}) {
  const t = useT();
  const { job, requests, history, costs } = detail;
  const open = job.status === "planned" || job.status === "in_progress";
  const sheet = useRef<HTMLDivElement>(null);
  const stepIndex = job.status === "cancelled" ? -1 : STEPS.indexOf(job.status as (typeof STEPS)[number]);
  const timelineLabels: Record<string, string> = {
    "job.created": "Job card created", "job.edited": "Job card edited", "job.started": "Work started",
    "job.completed": "Job closed", "job.cancelled": "Job cancelled", "job.expense_recorded": "Cost sent to Expenses",
    "mrer.submitted": "MRER submitted", "mrer.approved": "MRER approved", "mrer.rejected": "MRER rejected", "mrer.withdrawn": "MRER withdrawn",
    "mrer.line_added": "MRER line added", "mrer.line_edited": "MRER line changed", "mrer.line_deleted": "MRER line removed",
  };
  const typeRows = lineTypes.map((type) => ({ type, amount: costs.by_type[type] ?? 0 })).filter((row) => row.amount > 0);
  const systemRows = Object.entries(costs.by_system).map(([system, amount]) => ({ system, amount })).filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount);
  const linesTotal = typeRows.reduce((sum, row) => sum + row.amount, 0);
  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-5">
      {/* header */}
      <section className={cn(panel, "overflow-hidden")}>
        <div className="flex flex-wrap items-start gap-4 p-5">
          <span className={cn("grid size-14 shrink-0 place-items-center rounded-2xl text-white", job.kind === "preventive" ? "bg-(--fp-bg-0f766e)" : "bg-(--fp-bg-ea580c)")}>{job.kind === "preventive" ? <CalendarClock size={26} /> : <Wrench size={26} />}</span>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-xs font-semibold text-slate-500">{jobNumber(job.number)} · {t(KIND_LABEL[job.kind])}</p>
            <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{job.title}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><StatusChip status={job.status} /><Chip className={PRIORITY_UI[job.priority].chip}>{t(PRIORITY_UI[job.priority].label)}</Chip><span className="text-xs text-slate-500">{job.registration_number}{job.vehicle_model ? ` · ${job.vehicle_model}` : ""}</span></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghostBtn} onClick={() => sheet.current && printNode(sheet.current, `${jobNumber(job.number)} ${job.registration_number}`)}><Printer size={14} />{t("Print job card")}</button>
            {open && <button type="button" className={ghostBtn} onClick={() => onEdit({ kind: "edit", job })}>{t("Edit")}</button>}
            {job.status === "planned" && <button type="button" className={primaryBtn} disabled={saving} onClick={() => onEdit({ kind: "start", job })}><Play size={14} />{t("Start work")}</button>}
            {job.status === "in_progress" && <button type="button" className={primaryBtn} disabled={pendingCount > 0} title={pendingCount ? t("Approve or withdraw the waiting MRERs first") : undefined} onClick={() => onEdit({ kind: "complete", job })}><CheckCircle2 size={14} />{t("Close job")}</button>}
            {open && <button type="button" className={cn(ghostBtn, "hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600")} onClick={() => onEdit({ kind: "cancel", job })}><Ban size={14} />{t("Cancel")}</button>}
          </div>
        </div>
        {/* progress */}
        <ol className="grid grid-cols-3 border-t border-slate-100 bg-slate-50/60">
          {STEPS.map((step, index) => {
            const done = stepIndex >= index; const current = stepIndex === index;
            const when = step === "planned" ? job.created_at ?? null : step === "in_progress" ? job.started_at ?? null : job.closed_at;
            return <li key={step} className={cn("flex items-center gap-2.5 px-4 py-3", index > 0 && "border-s border-slate-100")}>
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", done ? "bg-(--fp-bg-0f5448) text-white" : "bg-surface text-slate-400 ring-1 ring-slate-200", current && "ring-4 ring-(--fp-ln-0f5448)/15")}>{done ? <Check size={14} /> : index + 1}</span>
              <span className="min-w-0"><span className={cn("block text-[13px] font-semibold", done ? "text-slate-900" : "text-slate-400")}>{t(step === "planned" ? "Job card opened" : step === "in_progress" ? "Work in workshop" : "Closed & costed")}</span><span className="block truncate text-[11px] text-slate-500">{done && when ? fmtDateTime(when) : step === "planned" ? fmtDate(job.scheduled_on) : "—"}</span></span>
            </li>;
          })}
        </ol>
        {job.status === "cancelled" && <p className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-600"><XCircle size={14} />{t("This job card was cancelled.")}{job.completion_notes ? ` ${job.completion_notes}` : ""}</p>}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          {/* job info */}
          <section className={panel}>
            <div className="grid gap-x-6 gap-y-1 px-5 py-2 sm:grid-cols-2 lg:grid-cols-4">
              <Fact icon={Truck} label={t("Truck")}><Link href={`/fleet?view=${job.vehicle_id}`} className="hover:text-indigo-700 hover:underline">{job.registration_number}</Link></Fact>
              <Fact icon={Wrench} label={t("Workshop")}>{job.workshop_name || "—"}</Fact>
              <Fact icon={UserRound} label={t("Mechanic")}>{job.mechanic || "—"}</Fact>
              <Fact icon={UserRound} label={t("Reported by")}>{job.reported_by || "—"}</Fact>
              <Fact icon={Gauge} label={t("Odometer in")}>{km(job.odometer_in)}</Fact>
              <Fact icon={Gauge} label={t("Odometer out")}>{km(job.odometer_out)}</Fact>
              <Fact icon={CalendarClock} label={t("Scheduled on")}>{fmtDate(job.scheduled_on)}</Fact>
              <Fact icon={Clock3} label={t("Closed on")}>{fmtDateTime(job.closed_at)}</Fact>
            </div>
            <div className="border-t border-slate-100 px-5 py-4">
              <h3 className="text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t("Work to be done")}</h3>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{job.scope}</p>
              {!!job.systems?.length && <div className="mt-3 flex flex-wrap gap-1.5">{job.systems.map((system) => <Chip key={system} className="bg-slate-100 text-slate-700 ring-slate-200"><SystemIcon system={system} size={11} />{t(sys(system).label)}</Chip>)}</div>}
              {job.completion_notes && job.status === "completed" && <div className="mt-4 rounded-xl bg-emerald-50/60 p-3 text-sm text-slate-800 ring-1 ring-emerald-100"><p className="text-xs font-semibold text-emerald-800">{t("Closing notes")}</p><p className="mt-1 whitespace-pre-wrap">{job.completion_notes}</p></div>}
            </div>
          </section>

          {/* MRER book */}
          <section className={cn(panel, "overflow-hidden")}>
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
              <div><h3 className="text-[15px] font-semibold text-slate-900">{t("MRER book")}</h3><p className="text-xs text-slate-500">{t("Repair & expense bills of this job: parts, labour, outside work, oil, tyres. Approved bills make the job cost.")}</p></div>
              {open && <button type="button" className={primaryBtn} onClick={onAddMrer}><Plus size={15} />{t("Add MRER bill")}</button>}
            </header>
            {open && pendingCount > 0 && <p className="flex items-start gap-2 border-b border-amber-100 bg-amber-50 px-5 py-2.5 text-xs text-amber-900"><AlertTriangle size={14} className="mt-px shrink-0" />{t("{count} bill(s) waiting for approval. Approve them so they count in the job cost, then close the job. Withdraw only a wrong bill.", { count: pendingCount })}</p>}
            {!requests.length ? (
              <div className="px-5 py-10 text-center">
                <ReceiptText size={28} className="mx-auto text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-600">{t("No MRER bills yet.")}</p>
                <p className="text-xs text-slate-500">{open ? t("Add a bill for every part bought, labour charged or outside work done on this truck.") : t("This job was closed without any bills.")}</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {requests.map((request) => <MrerCard key={request.id} request={request} job={job} open={open} own={userId === request.requested_by} reviewer={reviewer} soleApprover={detail.other_approvers === 0} saving={saving} onEdit={onEdit} onLine={onLine} />)}
              </ul>
            )}
          </section>
        </div>

        {/* cost summary + history */}
        <aside className="min-w-0 space-y-5 xl:sticky xl:top-24 xl:self-start">
          <section className={cn(panel, "overflow-hidden")}>
            <header className="border-b border-slate-100 px-5 py-3.5"><h3 className="text-[15px] font-semibold text-slate-900">{t("Job cost")}</h3><p className="text-xs text-slate-500">{t("From approved MRER bills")}</p></header>
            <div className="px-5 py-4">
              {typeRows.length ? <>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">{typeRows.map((row) => <span key={row.type} className="h-full" style={{ width: `${(row.amount / linesTotal) * 100}%`, background: TYPE_UI[row.type].color }} title={t(TYPE_UI[row.type].label)} />)}</div>
                <dl className="mt-3 space-y-2 text-sm">
                  {typeRows.map((row) => <div key={row.type} className="flex items-center justify-between gap-3"><dt className="flex items-center gap-2 text-slate-600"><span className="size-2.5 rounded-sm" style={{ background: TYPE_UI[row.type].color }} />{t(TYPE_UI[row.type].label)}</dt><dd className="font-semibold tabular-nums text-slate-900">{money(row.amount)}</dd></div>)}
                  {costs.tax > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600">{t("Tax")}</dt><dd className="font-semibold tabular-nums text-slate-900">+ {money(costs.tax)}</dd></div>}
                  {costs.discount > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600">{t("Discount")}</dt><dd className="font-semibold tabular-nums text-emerald-700">− {money(costs.discount)}</dd></div>}
                </dl>
              </> : <p className="text-sm text-slate-500">{t("No approved bills yet.")}</p>}
              <div className="mt-4 flex items-baseline justify-between border-t border-slate-100 pt-3"><span className="font-semibold text-slate-700">{t("Approved total")}</span><span className="text-2xl font-bold tabular-nums text-slate-900">{money(costs.approved)}</span></div>
              {costs.pending > 0 && <p className="mt-1 flex items-center justify-between text-xs text-amber-700"><span>{t("Waiting for approval")}</span><span className="font-semibold tabular-nums">{money(costs.pending)}</span></p>}
              {job.actual_cost != null && <div className="mt-3 flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-100"><span className="font-semibold text-emerald-800">{t("Final cost (sent to Expenses)")}</span><span className="font-bold tabular-nums text-emerald-800">{money(job.actual_cost)}</span></div>}
            </div>
            {systemRows.length > 0 && <div className="border-t border-slate-100 px-5 py-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t("By part of the truck")}</p>
              <ul className="space-y-2">{systemRows.map((row) => <li key={row.system} className="text-sm">
                <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-slate-700"><span className="text-slate-400"><SystemIcon system={row.system} /></span>{t(sys(row.system).label)}</span><span className="font-semibold tabular-nums text-slate-900">{money(row.amount)}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-ink-700" style={{ width: `${(row.amount / (systemRows[0]?.amount || 1)) * 100}%` }} /></div>
              </li>)}</ul>
            </div>}
          </section>

          <section className={cn(panel, "overflow-hidden")}>
            <header className="border-b border-slate-100 px-5 py-3.5"><h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900"><Clock3 size={15} />{t("Activity history")}</h3></header>
            <ol className="max-h-[24rem] divide-y divide-slate-100 overflow-auto">
              {history.map((event) => <li key={event.id} className="px-5 py-3"><p className="text-sm font-semibold text-slate-800">{t(timelineLabels[event.action] ?? event.action)}{event.metadata.number ? ` · ${requestNumber(event.metadata.number)}` : ""}</p>{event.metadata.description && <p className="mt-0.5 truncate text-xs text-slate-600" title={event.metadata.description}>{event.metadata.description}{event.metadata.bill_total ? ` · ${t("Bill")} ${money(event.metadata.bill_total.from)} → ${money(event.metadata.bill_total.to)}` : ""}</p>}<p className="mt-0.5 text-xs text-slate-500">{event.actor ? `${event.actor} · ` : ""}{fmtDateTime(event.created_at)}</p></li>)}
            </ol>
          </section>
        </aside>
      </div>

      {/* hidden printable job card + MRER book */}
      <div className="hidden"><div ref={sheet}><JobCardSheet detail={detail} /></div></div>
    </div>
  );
}

function Fact({ icon: Icon, label, children }: { icon: typeof Car; label: string; children: ReactNode }) {
  return <div className="flex min-w-0 items-start gap-2.5 py-2.5">
    <span className="mt-0.5 text-slate-400"><Icon size={15} /></span>
    <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-[.06em] text-slate-400">{label}</dt><dd className="mt-0.5 truncate text-sm font-semibold text-slate-900">{children}</dd></div>
  </div>;
}

type LineSave = (payload: Record<string, unknown>, success: string) => Promise<boolean>;

function MrerCard({ request, job, open, own, reviewer, soleApprover, saving, onEdit, onLine }: { request: WorkshopRequest; job: WorkshopJob; open: boolean; own: boolean; reviewer: boolean; soleApprover: boolean; saving: boolean; onEdit: (editor: Editor) => void; onLine: LineSave }) {
  const t = useT();
  // A bill waiting for approval can be corrected by its sender or an approver. Decided bills are locked.
  const editable = open && request.status === "pending" && (own || reviewer);
  const [editing, setEditing] = useState<string | null>(null); // line id, or "new"
  const [draft, setDraft] = useState<LineDraft | null>(null);
  const startEdit = (line: WorkshopRequestLine) => { setEditing(line.id ?? null); setDraft({ key: ++lineKey, line_type: line.line_type, system: line.system, description: line.description, part_number: line.part_number ?? "", quantity: String(Number(line.quantity)), unit: line.unit ?? "", unit_price: String(Number(line.unit_price)) }); };
  const startAdd = () => { const last = request.lines.at(-1); setEditing("new"); setDraft(newLine(last?.line_type ?? "part", last?.system ?? job.systems?.[0] ?? "other")); };
  const cancelEdit = () => { setEditing(null); setDraft(null); };
  async function saveLine() {
    if (!draft || !editing) return;
    const line = { line_type: draft.line_type, system: draft.system, description: draft.description.trim(), part_number: draft.part_number.trim() || undefined, quantity: Number(draft.quantity), unit: draft.unit.trim() || undefined, unit_price: Number(draft.unit_price) };
    const ok = editing === "new"
      ? await onLine({ action: "line_add", request_id: request.id, line }, "Line added to the bill")
      : await onLine({ action: "line_edit", request_id: request.id, line_id: editing, line }, "Bill line updated");
    if (ok) cancelEdit();
  }
  async function deleteLine(line: WorkshopRequestLine) {
    if (!line.id) return;
    const sure = await confirmToast(t("Remove this line?"), {
      description: t("\"{item}\" ({amount}) will be removed from {bill}. The bill total changes.", { item: line.description, amount: money2(Number(line.amount)), bill: requestNumber(request.number) }),
      confirmLabel: t("Remove line"), cancelLabel: t("Keep"), danger: true,
    });
    if (!sure) return;
    await onLine({ action: "line_delete", request_id: request.id, line_id: line.id }, "Line removed from the bill");
  }
  const canDecide = open && request.status === "pending";
  // Own bills are decided by another approver; a company with only one approver may self-approve (flagged).
  const mayDecide = reviewer && (!own || soleApprover);
  const selfApproved = request.status === "approved" && !!request.self_approved;
  const legacy = !request.lines.length;
  const faded = request.status === "withdrawn" || request.status === "rejected";
  return (
    <li className={cn("p-5", faded && "bg-slate-50/50")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-semibold text-slate-900">{requestNumber(request.number)}</span><StatusChip status={request.status} />{selfApproved && <Chip className="bg-amber-50 text-amber-800 ring-amber-200">{t("Self-approved")}</Chip>}</p>
          <p className="mt-1 text-xs text-slate-500">{[request.vendor && `${t("Vendor")}: ${request.vendor}`, request.bill_number && `${t("Bill no.")} ${request.bill_number}`, request.bill_date && fmtDate(request.bill_date), request.requester && `${t("By")} ${request.requester}`].filter(Boolean).join(" · ")}</p>
        </div>
        <p className={cn("text-xl font-bold tabular-nums", faded ? "text-slate-400 line-through" : "text-slate-900")}>{money(request.amount)}</p>
      </div>
      {legacy ? (
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-100"><span className="me-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><TypeIcon type={categoryLineType[request.category] ?? "other"} />{t(TYPE_UI[categoryLineType[request.category] ?? "other"].label)}</span>{request.description}</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl ring-1 ring-slate-100">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-[.08em] text-slate-500">
              <tr><th className="px-3 py-2 text-start">#</th><th className="px-3 py-2 text-start">{t("Item")}</th><th className="px-3 py-2 text-start">{t("Part of truck")}</th><th className="px-3 py-2 text-end">{t("Qty")}</th><th className="px-3 py-2 text-end">{t("Rate")}</th><th className="px-3 py-2 text-end">{t("Amount")}</th>{editable && <th className="w-[76px] px-2 py-2"><span className="sr-only">{t("Actions")}</span></th>}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {request.lines.map((line) => editing && editing === line.id && draft ? <LineEditorRow key={line.line_no} n={line.line_no} isNew={false} draft={draft} saving={saving} onChange={setDraft} onSave={saveLine} onCancel={cancelEdit} /> : <tr key={line.line_no} className="group">
                <td className="px-3 py-2 text-xs text-slate-400">{line.line_no}</td>
                <td className="px-3 py-2"><p className="flex flex-wrap items-center gap-1.5 font-medium text-slate-800">{line.description}{line.changed && <ChangedChip changed={line.changed} />}</p><p className="mt-0.5 flex items-center gap-1 text-[11px]" style={{ color: TYPE_UI[line.line_type]?.color }}><TypeIcon type={line.line_type} size={11} />{t(TYPE_UI[line.line_type]?.label ?? line.line_type)}{line.part_number && <span className="text-slate-400"> · {line.part_number}</span>}</p></td>
                <td className="px-3 py-2 text-xs text-slate-600"><span className="inline-flex items-center gap-1"><SystemIcon system={line.system} size={11} />{t(sys(line.system).label)}</span></td>
                <td className="px-3 py-2 text-end tabular-nums text-slate-700">{Number(line.quantity)} {line.unit ?? ""}</td>
                <td className="px-3 py-2 text-end tabular-nums text-slate-700">{money2(Number(line.unit_price))}</td>
                <td className="px-3 py-2 text-end font-semibold tabular-nums text-slate-900">{money2(Number(line.amount))}</td>
                {editable && <td className="px-2 py-2"><div className="flex justify-end gap-0.5">
                  <button type="button" disabled={saving || !!editing} onClick={() => startEdit(line)} title={t("Edit line")} aria-label={t("Edit line")} className="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"><Pencil size={14} /></button>
                  <button type="button" disabled={saving || !!editing || request.lines.length === 1} onClick={() => void deleteLine(line)} title={request.lines.length === 1 ? t("A bill needs at least one line. Withdraw the bill instead.") : t("Remove line")} aria-label={t("Remove line")} className="grid size-8 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 size={14} /></button>
                </div></td>}
              </tr>)}
              {editing === "new" && draft && <LineEditorRow n={request.lines.length + 1} isNew draft={draft} saving={saving} onChange={setDraft} onSave={saveLine} onCancel={cancelEdit} />}
            </tbody>
            <tfoot className="bg-slate-50/60 text-sm">
              <tr><td colSpan={5} className="px-3 py-1.5 text-end text-slate-500">{t("Subtotal")}</td><td className="px-3 py-1.5 text-end font-semibold tabular-nums">{money2(Number(request.subtotal ?? request.amount))}</td>{editable && <td />}</tr>
              {Number(request.tax_amount) > 0 && <tr><td colSpan={5} className="px-3 py-1 text-end text-slate-500">{t("Tax")}</td><td className="px-3 py-1 text-end tabular-nums">+ {money2(Number(request.tax_amount))}</td>{editable && <td />}</tr>}
              {Number(request.discount_amount) > 0 && <tr><td colSpan={5} className="px-3 py-1 text-end text-slate-500">{t("Discount")}</td><td className="px-3 py-1 text-end tabular-nums text-emerald-700">− {money2(Number(request.discount_amount))}</td>{editable && <td />}</tr>}
              <tr className="border-t border-slate-200"><td colSpan={5} className="px-3 py-2 text-end font-semibold text-slate-700">{t("Bill total")}</td><td className="px-3 py-2 text-end font-bold tabular-nums text-slate-900">{money2(Number(request.amount))}</td>{editable && <td />}</tr>
            </tfoot>
          </table>
          {editable && !editing && <div className="border-t border-slate-100 bg-surface px-3 py-2"><button type="button" disabled={saving} onClick={startAdd} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-(--fp-tx-0f5448) transition hover:bg-(--fp-bg-edf7f4) disabled:opacity-50"><Plus size={14} />{t("Add line")}</button><span className="ms-2 text-[11px] text-slate-400">{t("You can correct this bill until it is approved.")}</span></div>}
        </div>
      )}
      {request.decision_note && <p className={cn("mt-2 rounded-lg px-3 py-2 text-xs", request.status === "rejected" ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-600")}><b>{request.reviewer ?? t("Reviewer")}:</b> {request.decision_note}</p>}
      {canDecide && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {mayDecide && <>
            <button type="button" className={primaryBtn} onClick={() => onEdit({ kind: "decide", job, request, decision: "approved" })}><Check size={14} />{t("Approve")}</button>
            <button type="button" className={cn(ghostBtn, "border-rose-200 text-rose-600 hover:bg-rose-50")} onClick={() => onEdit({ kind: "decide", job, request, decision: "rejected" })}><X size={14} />{t("Reject")}</button>
          </>}
          {own && <button type="button" className={ghostBtn} title={t("Take the bill back. It will not count in the job cost.")} onClick={() => onEdit({ kind: "decide", job, request, decision: "withdrawn" })}>{t("Withdraw")}</button>}
          {own && mayDecide && <span className="inline-flex items-center gap-1 text-[11px] text-amber-700"><Info size={12} />{t("You are the only approver, so you can approve your own bill. It will be marked self-approved.")}</span>}
          {own && !mayDecide && <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Info size={12} />{reviewer ? t("Another person with approval rights must approve your own bill.") : t("Waiting for someone with the \"Review workshop MRERs\" right to approve.")}</span>}
          {!own && !reviewer && <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Info size={12} />{t("Waiting for a manager to approve.")}</span>}
        </div>
      )}
    </li>
  );
}

/** "Edited" / "Added" mark on a bill line; hover shows who and when. */
function ChangedChip({ changed }: { changed: NonNullable<WorkshopRequestLine["changed"]> }) {
  const t = useT();
  const added = changed.action === "mrer.line_added";
  const text = t(added ? "Added by {name}" : "Edited by {name}", { name: changed.by ?? t("someone") });
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span tabIndex={0} aria-label={`${text} · ${fmtDateTime(changed.at)}`} className={cn("inline-flex cursor-help items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-semibold ring-1", added ? "bg-sky-50 text-sky-700 ring-sky-200" : "bg-amber-50 text-amber-800 ring-amber-200")}>
            <Pencil size={9} />{t(added ? "Added" : "Edited")}
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content side="top" sideOffset={6} className="z-[80] rounded-lg bg-ink-900 px-2.5 py-1.5 text-xs text-white shadow-lg">
            <p className="font-semibold">{text}</p>
            <p className="text-fixed-slate-300">{fmtDateTime(changed.at)}</p>
            <Tooltip.Arrow className="fill-ink-900" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

/** Inline editor for one bill line (inside the MRER table). */
function LineEditorRow({ n, isNew, draft, saving, onChange, onSave, onCancel }: { n: number; isNew: boolean; draft: LineDraft; saving: boolean; onChange: (draft: LineDraft) => void; onSave: () => void; onCancel: () => void }) {
  const t = useT();
  const set = (patch: Partial<LineDraft>) => onChange({ ...draft, ...patch });
  const valid = draft.description.trim().length >= 2 && Number(draft.quantity) > 0 && draft.unit_price !== "" && Number(draft.unit_price) >= 0;
  const input = "h-9 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10";
  const label = "mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500";
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Enter" && valid && !saving) { event.preventDefault(); onSave(); }
    if (event.key === "Escape") { event.preventDefault(); onCancel(); }
  };
  return (
    <tr onKeyDown={keys}>
      <td colSpan={7} className="p-2">
        <div className="rounded-xl border border-(--fp-ln-0f5448)/25 bg-(--fp-bg-f3faf7) p-3 shadow-sm">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-(--fp-tx-0f5448)">
            <span className="grid size-6 place-items-center rounded-md bg-(--fp-bg-0f5448) text-[11px] text-white">{n}</span>
            {isNew ? t("New line") : t("Editing line")}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[140px_150px_minmax(0,1fr)_110px_80px_70px_120px_110px]">
            <label><span className={label}>{t("Type")}</span>
              <select value={draft.line_type} onChange={(e) => { const type = e.target.value as LineType; set({ line_type: type, unit: draft.unit && draft.unit !== TYPE_UI[draft.line_type].unit ? draft.unit : TYPE_UI[type].unit }); }} className={input} style={{ color: TYPE_UI[draft.line_type].color }}>
                {lineTypes.map((type) => <option key={type} value={type}>{t(TYPE_UI[type].label)}</option>)}
              </select></label>
            <label><span className={label}>{t("Part of truck")}</span>
              <select value={draft.system} onChange={(e) => set({ system: e.target.value })} className={input}>
                {vehicleSystems.map((system) => <option key={system} value={system}>{t(sys(system).label)}</option>)}
              </select></label>
            <label className="sm:col-span-2 lg:col-span-1"><span className={label}>{t("Item / work done")}</span>
              <input autoFocus placeholder={t(draft.line_type === "labour" ? "e.g. Engine overhaul labour" : draft.line_type === "tyre" ? "e.g. 11R22.5 tyre" : "e.g. Clutch plate")} value={draft.description} onChange={(e) => set({ description: e.target.value })} className={input} /></label>
            <label><span className={label}>{t("Part no.")}</span>
              <input placeholder={t("Optional")} value={draft.part_number} onChange={(e) => set({ part_number: e.target.value })} className={input} /></label>
            <label><span className={label}>{t("Qty")}</span>
              <input type="number" min="0.01" step="0.01" value={draft.quantity} onChange={(e) => set({ quantity: e.target.value })} className={cn(input, "text-end")} /></label>
            <label><span className={label}>{t("Unit")}</span>
              <input placeholder={t("Unit")} value={draft.unit} onChange={(e) => set({ unit: e.target.value })} className={input} /></label>
            <label><span className={label}>{t("Rate (PKR)")}</span>
              <input type="number" min="0" step="0.01" placeholder="0" value={draft.unit_price} onChange={(e) => set({ unit_price: e.target.value })} className={cn(input, "text-end")} /></label>
            <div><span className={label}>{t("Amount")}</span>
              <span className="flex h-9 items-center justify-end rounded-lg bg-surface/70 px-2.5 text-sm font-bold tabular-nums text-slate-900">{money2(lineAmount(draft))}</span></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <span className="me-auto text-[11px] text-slate-500">{t("Press Enter to save, Esc to cancel.")}</span>
            <button type="button" disabled={saving} onClick={onCancel} className={ghostBtn}><X size={14} />{t("Cancel")}</button>
            <button type="button" disabled={!valid || saving} onClick={onSave} className={cn(primaryBtn, "disabled:opacity-40")}>{saving ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}{isNew ? t("Add line") : t("Save changes")}</button>
          </div>
        </div>
      </td>
    </tr>
  );
}

// ---------- MRER entry (own page, line items) ----------
type LineDraft = { key: number; line_type: LineType; system: string; description: string; part_number: string; quantity: string; unit: string; unit_price: string };
let lineKey = 0;
const newLine = (type: LineType = "part", system = "other"): LineDraft => ({ key: ++lineKey, line_type: type, system, description: "", part_number: "", quantity: "1", unit: TYPE_UI[type].unit, unit_price: "" });
const lineAmount = (line: LineDraft) => Math.round((Number(line.quantity) || 0) * (Number(line.unit_price) || 0) * 100) / 100;

function MrerForm({ job, saving, onClose, onSave }: { job: WorkshopJob; saving: boolean; onClose: () => void; onSave: (payload: Record<string, unknown>) => Promise<void> }) {
  const t = useT();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);
  const firstSystem = job.systems?.[0] ?? "other";
  const [lines, setLines] = useState<LineDraft[]>(() => [newLine("part", firstSystem)]);
  const [vendor, setVendor] = useState(job.workshop_name ?? "");
  const [billNumber, setBillNumber] = useState("");
  const [billDate, setBillDate] = useState(karachiToday);
  const [tax, setTax] = useState("");
  const [discount, setDiscount] = useState("");
  const [note, setNote] = useState("");
  const subtotal = lines.reduce((sum, line) => sum + lineAmount(line), 0);
  const total = Math.round((subtotal + (Number(tax) || 0) - (Number(discount) || 0)) * 100) / 100;
  const byType = useMemo(() => lineTypes.map((type) => ({ type, amount: lines.filter((l) => l.line_type === type).reduce((s, l) => s + lineAmount(l), 0) })).filter((r) => r.amount > 0), [lines]);
  const valid = lines.length > 0 && lines.every((line) => line.description.trim().length >= 2 && Number(line.quantity) > 0 && line.unit_price !== "" && Number(line.unit_price) >= 0) && total > 0;
  const update = (key: number, patch: Partial<LineDraft>) => setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || saving) return;
    void onSave({
      vendor: vendor.trim() || undefined, bill_number: billNumber.trim() || undefined, bill_date: billDate || null, description: note.trim() || undefined,
      tax_amount: Number(tax) || 0, discount_amount: Number(discount) || 0,
      lines: lines.map((line) => ({ line_type: line.line_type, system: line.system, description: line.description.trim(), part_number: line.part_number.trim() || undefined, quantity: Number(line.quantity), unit: line.unit.trim() || undefined, unit_price: Number(line.unit_price) })),
    });
  }

  const input = "h-9 w-full rounded-lg border border-slate-200 bg-surface px-2.5 text-sm text-slate-900 outline-none transition focus:border-slate-400 focus:ring-4 focus:ring-slate-100";
  return (
    <form onSubmit={submit} className="space-y-5">
      <header className="flex items-center gap-3">
        <button type="button" onClick={onClose} disabled={saving} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 hover:bg-slate-50"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
        <div className="min-w-0"><h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{t("New MRER bill")}</h2><p className="text-sm text-slate-500"><span className="font-mono">{jobNumber(job.number)}</span> · {job.registration_number} · {job.title}</p></div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <section className={panel}>
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5"><span className="grid size-9 place-items-center rounded-xl bg-slate-100 text-slate-600"><ReceiptText size={17} /></span><div><h3 className="text-[15px] font-semibold text-slate-900">{t("Bill details")}</h3><p className="text-xs text-slate-500">{t("From the workshop or shop bill.")}</p></div></div>
            <div className="grid gap-4 p-5 md:grid-cols-3">
              <FloatingInput label={t("Vendor / workshop")} placeholder={t("e.g. Al-Razak Auto Parts")} value={vendor} onChange={(e) => setVendor(e.target.value)} />
              <FloatingInput label={t("Bill / invoice no.")} placeholder={t("e.g. 4521")} value={billNumber} onChange={(e) => setBillNumber(e.target.value)} />
              <FloatingInput type="date" label={t("Bill date")} value={billDate} max={karachiToday()} onChange={(e) => setBillDate(e.target.value)} />
            </div>
          </section>

          <section className={cn(panel, "overflow-hidden")}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-slate-100 text-slate-600"><ClipboardList size={17} /></span><div><h3 className="text-[15px] font-semibold text-slate-900">{t("Items")}</h3><p className="text-xs text-slate-500">{t("One line per part, labour or service. Amount = qty × rate.")}</p></div></div>
              <div className="flex flex-wrap gap-1.5">
                {lineTypes.map((type) => <button key={type} type="button" onClick={() => setLines((current) => [...current, newLine(type, current.at(-1)?.system ?? firstSystem)])} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                  <span style={{ color: TYPE_UI[type].color }}><TypeIcon type={type} size={13} /></span>+ {t(TYPE_UI[type].label)}
                </button>)}
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {lines.map((line, index) => (
                <div key={line.key} className="grid gap-2 px-5 py-3 md:grid-cols-[28px_150px_160px_minmax(0,1fr)_110px] lg:grid-cols-[28px_150px_160px_minmax(0,1fr)_110px_80px_70px_110px_120px_36px]">
                  <span className="hidden pt-2 text-xs font-semibold text-slate-400 md:block">{index + 1}</span>
                  <select aria-label={t("Type")} value={line.line_type} onChange={(e) => { const type = e.target.value as LineType; update(line.key, { line_type: type, unit: line.unit && line.unit !== TYPE_UI[line.line_type].unit ? line.unit : TYPE_UI[type].unit }); }} className={input} style={{ color: TYPE_UI[line.line_type].color }}>
                    {lineTypes.map((type) => <option key={type} value={type}>{t(TYPE_UI[type].label)}</option>)}
                  </select>
                  <select aria-label={t("Part of truck")} value={line.system} onChange={(e) => update(line.key, { system: e.target.value })} className={input}>
                    {vehicleSystems.map((system) => <option key={system} value={system}>{t(sys(system).label)}</option>)}
                  </select>
                  <input aria-label={t("Item / work done")} required placeholder={t(line.line_type === "labour" ? "e.g. Engine overhaul labour" : line.line_type === "tyre" ? "e.g. 11R22.5 tyre" : "e.g. Clutch plate")} value={line.description} onChange={(e) => update(line.key, { description: e.target.value })} className={input} />
                  <input aria-label={t("Part no.")} placeholder={t("Part no.")} value={line.part_number} onChange={(e) => update(line.key, { part_number: e.target.value })} className={input} />
                  <input aria-label={t("Qty")} type="number" min="0.01" step="0.01" required value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} className={cn(input, "text-end")} />
                  <input aria-label={t("Unit")} placeholder={t("Unit")} value={line.unit} onChange={(e) => update(line.key, { unit: e.target.value })} className={input} />
                  <input aria-label={t("Rate (PKR)")} type="number" min="0" step="0.01" required placeholder={t("Rate")} value={line.unit_price} onChange={(e) => update(line.key, { unit_price: e.target.value })} className={cn(input, "text-end")} />
                  <span className="flex h-9 items-center justify-end text-sm font-bold tabular-nums text-slate-900">{money2(lineAmount(line))}</span>
                  <button type="button" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))} aria-label={t("Remove line")} className="grid size-9 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            <div className="border-t border-slate-100 px-5 py-3"><button type="button" className={ghostBtn} onClick={() => setLines((current) => [...current, newLine(current.at(-1)?.line_type ?? "part", current.at(-1)?.system ?? firstSystem)])}><Plus size={14} />{t("Add line")}</button></div>
          </section>

          <section className={panel}>
            <div className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_160px_160px]">
              <FloatingTextarea label={t("Note (optional)")} placeholder={t("e.g. Old clutch plate returned to store")} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[44px]" />
              <FloatingInput type="number" min="0" step="0.01" label={t("Tax (PKR)")} value={tax} onChange={(e) => setTax(e.target.value)} />
              <FloatingInput type="number" min="0" step="0.01" label={t("Discount (PKR)")} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
          </section>
        </div>

        <aside className="min-w-0 xl:sticky xl:top-24 xl:self-start">
          <div className={cn(panel, "overflow-hidden")}>
            <div className="border-b border-slate-100 px-5 py-4"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Bill summary")}</p><p className="mt-0.5 text-sm text-slate-600">{t("{count} lines", { count: lines.length })}</p></div>
            <dl className="space-y-2 px-5 py-4 text-sm">
              {byType.map((row) => <div key={row.type} className="flex items-center justify-between gap-3"><dt className="flex items-center gap-2 text-slate-600"><span className="size-2.5 rounded-sm" style={{ background: TYPE_UI[row.type].color }} />{t(TYPE_UI[row.type].label)}</dt><dd className="font-semibold tabular-nums text-slate-900">{money2(row.amount)}</dd></div>)}
              <div className="flex justify-between gap-3 border-t border-slate-100 pt-2"><dt className="text-slate-600">{t("Subtotal")}</dt><dd className="font-semibold tabular-nums">{money2(subtotal)}</dd></div>
              {Number(tax) > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600">{t("Tax")}</dt><dd className="tabular-nums">+ {money2(Number(tax))}</dd></div>}
              {Number(discount) > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-600">{t("Discount")}</dt><dd className="tabular-nums text-emerald-700">− {money2(Number(discount))}</dd></div>}
              <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-2"><dt className="font-semibold text-slate-700">{t("Bill total")}</dt><dd className="text-2xl font-bold tabular-nums text-slate-900">{money2(Math.max(0, total))}</dd></div>
            </dl>
            <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
              <button type="submit" disabled={!valid || saving} className={cn(primaryBtn, "h-11 text-sm")}>{saving ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}{t("Submit for approval")}</button>
              <button type="button" onClick={onClose} disabled={saving} className={cn(ghostBtn, "h-11 text-sm")}>{t("Cancel")}</button>
              <p className="text-center text-[11px] text-slate-500">{t("A manager approves the bill. Approved bills add up to the job cost.")}</p>
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}

// ---------- dialogs: job form, start, close, cancel, decide ----------
function WorkshopEditor({ editor, vehicles, vehicleError, saving, costs, requests = [], onClose, onSave }: {
  editor: Editor; vehicles: ServiceVehicle[]; vehicleError?: string; saving: boolean; costs?: WorkshopDetail["costs"]; requests?: WorkshopRequest[]; onClose: () => void; onSave: (payload: Record<string, unknown>) => void;
}) {
  const t = useT();
  const job = "job" in editor ? editor.job : undefined;
  const preselected = editor.kind === "create" ? editor.vehicle : undefined;
  const [vehicleId, setVehicleId] = useState(preselected?.id ?? "");
  const [kind, setKind] = useState<string>(job?.kind ?? (preselected ? "preventive" : "corrective"));
  const [priority, setPriority] = useState<string>(job?.priority ?? "normal");
  const [systems, setSystems] = useState<string[]>(job?.systems ?? (preselected ? ["service", "engine", "brakes"] : []));
  const approved = costs?.approved ?? Number(job?.approved ?? 0);
  const [actual, setActual] = useState(() => editor.kind === "complete" ? String(approved) : "");
  const [odometerOut, setOdometerOut] = useState("");
  const [nextService, setNextService] = useState(() => editor.kind === "complete" && job?.kind === "preventive" ? addDays(karachiToday(), 90) : "");
  const [zeroConfirmed, setZeroConfirmed] = useState(false);
  const droppedBills = requests.filter((r) => r.status === "withdrawn" || r.status === "rejected");
  const zeroClose = editor.kind === "complete" && Number(actual || 0) === 0;
  const odometerJump = job?.odometer_in != null && odometerOut !== "" ? Number(odometerOut) - job.odometer_in : null;
  const jobForm = editor.kind === "create" || editor.kind === "edit";
  const heading = editor.kind === "decide"
    ? { approved: "Approve MRER", rejected: "Reject MRER", withdrawn: "Withdraw MRER" }[editor.decision]
    : { create: "New job card", edit: "Edit job card", start: "Start work", complete: "Close job card", cancel: "Cancel job card" }[editor.kind];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (editor.kind === "create" && !vehicleId) || (zeroClose && !zeroConfirmed)) return;
    const fields = new FormData(event.currentTarget);
    const read = (key: string) => String(fields.get(key) ?? "").trim();
    const int = (key: string) => read(key) === "" ? null : Math.round(Number(read(key)));
    let payload: Record<string, unknown> = { action: editor.kind, job_id: job?.id };
    if (jobForm) payload = { ...payload, vehicle_id: vehicleId, title: read("title"), scope: read("scope"), kind, priority, scheduled_on: read("scheduled_on"),
      workshop_name: read("workshop_name"), mechanic: read("mechanic"), reported_by: read("reported_by"), odometer_in: int("odometer_in"), systems };
    if (editor.kind === "start") payload = { ...payload, odometer_in: int("odometer_in"), mechanic: read("mechanic") };
    if (editor.kind === "complete" || editor.kind === "cancel" || editor.kind === "decide") payload.note = read("note");
    if (editor.kind === "complete") payload = { ...payload, actual_cost: Number(actual || 0), odometer_out: int("odometer_out"), next_service_on: read("next_service_on") || undefined };
    if (editor.kind === "decide") payload = { ...payload, request_id: editor.request.id, decision: editor.decision };
    onSave(payload);
  }

  const typeRows = costs ? lineTypes.map((type) => ({ type, amount: costs.by_type[type] ?? 0 })).filter((r) => r.amount > 0) : [];
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/50 backdrop-blur-[2px]" />
        <Dialog.Content className={cn("fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl border border-slate-200 bg-surface shadow-2xl", jobForm ? "max-w-3xl" : "max-w-lg")}>
          <header className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
            <div><Dialog.Title className="text-lg font-semibold text-slate-900">{t(heading)}</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-slate-500">{job ? `${jobNumber(job.number)} · ${job.registration_number}` : t("Open a job card when a truck goes to the workshop.")}</Dialog.Description>
            </div>
            <Dialog.Close type="button" disabled={saving} aria-label={t("Close")} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X size={16} /></Dialog.Close>
          </header>
          <form onSubmit={submit} className="space-y-4 p-5">
            {jobForm && <>
              <div className="grid gap-4 md:grid-cols-2">
                {editor.kind === "create" ? (
                  <CustomSelect label={t("Truck")} required value={vehicleId} onValueChange={setVehicleId} error={vehicleError}
                    placeholder={t(vehicles.length ? "Select truck" : "No vehicle records available")}
                    options={vehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registration_number} · ${vehicle.make} ${vehicle.model}` }))} />
                ) : <FloatingInput label={t("Truck")} value={job?.registration_number ?? ""} disabled />}
                <FloatingInput name="title" required minLength={3} maxLength={140} label={t("Job title")} placeholder={t("e.g. Clutch replacement")} defaultValue={job?.title ?? (preselected ? t("Preventive service") : "")} />
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <CustomSelect label={t("Type")} value={kind} onValueChange={setKind} options={jobKinds.map((value) => ({ value, label: t(KIND_LABEL[value]) }))} disabled={job?.status === "in_progress"} />
                <CustomSelect label={t("Priority")} value={priority} onValueChange={setPriority} options={jobPriorities.map((value) => ({ value, label: t(PRIORITY_UI[value].label) }))} />
                <FloatingInput name="scheduled_on" required type="date" label={t("Scheduled on")} defaultValue={job?.scheduled_on?.slice(0, 10) ?? (preselected?.next_service_on && preselected.next_service_on > karachiToday() ? preselected.next_service_on : karachiToday())} />
              </div>
              <div className="grid gap-4 md:grid-cols-4">
                <FloatingInput name="workshop_name" maxLength={140} label={t("Workshop")} placeholder={t("e.g. Own workshop")} defaultValue={job?.workshop_name ?? ""} />
                <FloatingInput name="mechanic" maxLength={140} label={t("Mechanic")} defaultValue={job?.mechanic ?? ""} />
                <FloatingInput name="reported_by" maxLength={140} label={t("Reported by")} placeholder={t("e.g. Driver name")} defaultValue={job?.reported_by ?? ""} />
                <FloatingInput name="odometer_in" type="number" min="0" step="1" label={t("Odometer in (km)")} defaultValue={job?.odometer_in ?? preselected?.odometer_km ?? ""} />
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">{t("Parts of the truck to work on")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {vehicleSystems.map((system) => { const on = systems.includes(system); return <button key={system} type="button" aria-pressed={on} onClick={() => setSystems((current) => on ? current.filter((s) => s !== system) : [...current, system])}
                    className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:bg-slate-50")}>
                    <SystemIcon system={system} size={12} />{t(sys(system).label)}
                  </button>; })}
                </div>
              </div>
              <FloatingTextarea name="scope" required minLength={5} maxLength={3000} label={t("Work to be done")} placeholder={t("e.g. Clutch slipping on climbs. Replace clutch plate and pressure plate, check flywheel.")} defaultValue={job?.scope ?? (preselected ? t(PM_SCOPE) : undefined)} className="min-h-[96px]" />
            </>}
            {editor.kind === "start" && <>
              <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800 ring-1 ring-sky-100">{t("Note the odometer when the truck enters the workshop.")}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <FloatingInput name="odometer_in" type="number" min="0" step="1" label={t("Odometer in (km)")} defaultValue={job?.odometer_in ?? ""} />
                <FloatingInput name="mechanic" maxLength={140} label={t("Mechanic")} defaultValue={job?.mechanic ?? ""} />
              </div>
            </>}
            {editor.kind === "complete" && <>
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-100">
                <p className="text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t("Approved MRER bills")}</p>
                {typeRows.length ? <dl className="mt-2 space-y-1 text-sm">{typeRows.map((row) => <div key={row.type} className="flex justify-between"><dt className="flex items-center gap-2 text-slate-600"><span className="size-2 rounded-sm" style={{ background: TYPE_UI[row.type].color }} />{t(TYPE_UI[row.type].label)}</dt><dd className="font-semibold tabular-nums">{money(row.amount)}</dd></div>)}</dl>
                  : <p className="mt-1 text-sm text-slate-500">{t("No approved bills. The job will close with no cost.")}</p>}
                <div className="mt-2 flex items-baseline justify-between border-t border-slate-200 pt-2"><span className="font-semibold text-slate-700">{t("Approved total")}</span><span className="text-lg font-bold tabular-nums text-slate-900">{money(approved)}</span></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FloatingInput type="number" required min="0" max={approved} step="0.01" label={t("Final cost (PKR)")} value={actual} onChange={(e) => setActual(e.target.value)} hint={t("Cannot be more than the approved total")} />
                <FloatingInput name="odometer_out" type="number" min={job?.odometer_in ?? 0} max={job?.odometer_in != null ? job.odometer_in + 2000 : undefined} step="1" label={t("Odometer out (km)")} value={odometerOut} onChange={(e) => setOdometerOut(e.target.value)}
                  hint={job?.odometer_in != null ? t("In: {km}", { km: km(job.odometer_in) }) : undefined} />
              </div>
              {odometerJump != null && odometerJump > 2000 && <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-100"><AlertTriangle size={13} className="mt-px shrink-0" />{t("Odometer out is {count} km more than odometer in ({km}). A workshop visit is only a short road test, please check the reading.", { count: rupees.format(odometerJump), km: km(job?.odometer_in) })}</p>}
              {zeroClose && <label className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200">
                <input type="checkbox" checked={zeroConfirmed} onChange={(e) => setZeroConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-amber-600" />
                <span><b className="block text-[13px]">{t("This job will close with Rs 0 cost.")}</b>
                  {droppedBills.length ? t("{count} bill(s) were withdrawn or rejected and do not count. To record the cost, go back, add the bill again and approve it.", { count: droppedBills.length }) : t("No bill is approved. Only close at zero if the work really cost nothing (e.g. warranty or free check).")}
                  <span className="mt-1 block font-semibold">{t("I confirm there was no cost for this job.")}</span></span>
              </label>}
              {job?.kind === "preventive" && <div>
                <FloatingInput name="next_service_on" type="date" min={karachiToday()} label={t("Next service date")} value={nextService} onChange={(e) => setNextService(e.target.value)} hint={t("Sets the truck's next due date, so the service cycle continues.")} />
                <div className="mt-2 flex flex-wrap gap-1.5">{[30, 60, 90, 120].map((days) => <button key={days} type="button" onClick={() => setNextService(addDays(karachiToday(), days))} className={cn("h-7 rounded-full border px-2.5 text-xs font-semibold transition", nextService === addDays(karachiToday(), days) ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:bg-slate-50")}>+{days} {t("days")}</button>)}</div>
              </div>}
              {Number(actual) > 0 && <p className="flex items-start gap-2 text-xs text-slate-500"><Info size={13} className="mt-px shrink-0" />{t("{amount} will be added to Fuel & expenses as a maintenance cost of {truck}.", { amount: money(Number(actual)), truck: job?.registration_number ?? "" })}</p>}
            </>}
            {(editor.kind === "complete" || editor.kind === "cancel") && <FloatingTextarea name="note" required minLength={5} maxLength={editor.kind === "complete" ? 3000 : 1000} label={t(editor.kind === "complete" ? "Closing notes (what was done)" : "Reason for cancelling")} />}
            {editor.kind === "decide" && <>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100"><span className="font-mono text-sm font-semibold text-slate-800">{requestNumber(editor.request.number)}</span><span className="text-lg font-bold tabular-nums text-slate-900">{money(editor.request.amount)}</span></div>
              {editor.decision === "rejected" && <p className="flex items-center gap-2 text-xs text-rose-700"><AlertTriangle size={13} />{t("Write why it is rejected. The requester will see it.")}</p>}
              {editor.decision === "withdrawn" && <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200"><AlertTriangle size={13} className="mt-px shrink-0" />{t("A withdrawn bill is cancelled: it will NOT be added to the job cost. Withdraw only if the bill was wrong.")}</p>}
              <FloatingTextarea name="note" required={editor.decision === "rejected"} maxLength={1000} label={t(editor.decision === "rejected" ? "Reason" : "Note (optional)")} />
            </>}
            <footer className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Dialog.Close asChild><button type="button" disabled={saving} className={cn(ghostBtn, "h-10 px-4")}>{t("Back")}</button></Dialog.Close>
              <button type="submit" className={cn(primaryBtn, "h-10 px-4", editor.kind === "decide" && editor.decision === "rejected" && "bg-rose-solid hover:bg-rose-solid-strong", editor.kind === "cancel" && "bg-rose-solid hover:bg-rose-solid-strong")} disabled={saving || (editor.kind === "create" && !vehicleId) || (zeroClose && !zeroConfirmed)}>
                {saving ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}
                {t(editor.kind === "create" ? "Open job card" : editor.kind === "start" ? "Start work" : editor.kind === "complete" ? "Close job" : editor.kind === "cancel" ? "Cancel job" : editor.kind === "decide" ? (editor.decision === "approved" ? "Approve" : editor.decision === "rejected" ? "Reject" : "Withdraw") : "Save changes")}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ---------- printable job card + MRER book ----------
function JobCardSheet({ detail }: { detail: WorkshopDetail }) {
  const { job, requests, costs, company } = detail;
  const approved = requests.filter((r) => r.status === "approved");
  const cell = "border border-slate-300 px-2 py-1";
  return (
    <div className="print-sheet mx-auto w-[190mm] bg-surface p-2 text-[11px] text-slate-900">
      <div className="flex items-start justify-between border-b-2 border-slate-900 pb-2">
        <div><p className="text-lg font-black uppercase">{company.name}</p><p className="text-[10px] text-slate-600">{[company.address, company.phone].filter(Boolean).join(" · ")}</p></div>
        <div className="text-end"><p className="text-base font-bold">JOB CARD &amp; MRER BOOK</p><p className="font-mono">{jobNumber(job.number)}</p><p>{STATUS_UI[job.status]?.label}</p></div>
      </div>
      <table className="mt-2 w-full border-collapse">
        <tbody>
          <tr><td className={cell}><b>Truck</b> {job.registration_number} {job.vehicle_model}</td><td className={cell}><b>Type</b> {KIND_LABEL[job.kind]}</td><td className={cell}><b>Priority</b> {PRIORITY_UI[job.priority].label}</td></tr>
          <tr><td className={cell}><b>Workshop</b> {job.workshop_name || "—"}</td><td className={cell}><b>Mechanic</b> {job.mechanic || "—"}</td><td className={cell}><b>Reported by</b> {job.reported_by || "—"}</td></tr>
          <tr><td className={cell}><b>Scheduled</b> {fmtDate(job.scheduled_on)}</td><td className={cell}><b>Started</b> {fmtDateTime(job.started_at)}</td><td className={cell}><b>Closed</b> {fmtDateTime(job.closed_at)}</td></tr>
          <tr><td className={cell}><b>Odometer in</b> {km(job.odometer_in)}</td><td className={cell}><b>Odometer out</b> {km(job.odometer_out)}</td><td className={cell}><b>Systems</b> {(job.systems ?? []).map((s) => sys(s).label).join(", ") || "—"}</td></tr>
          <tr><td className={cell} colSpan={3}><b>Work to be done:</b> {job.scope}</td></tr>
        </tbody>
      </table>
      <p className="mt-3 font-bold">MRER BOOK (approved bills)</p>
      <table className="mt-1 w-full border-collapse">
        <thead><tr className="bg-slate-100"><th className={cell}>MRER</th><th className={cell}>Type</th><th className={cell}>System</th><th className={cell}>Item</th><th className={cell}>Qty</th><th className={cell}>Rate</th><th className={cell}>Amount</th></tr></thead>
        <tbody>
          {approved.flatMap((request) => request.lines.length ? request.lines.map((line) => (
            <tr key={`${request.id}-${line.line_no}`}><td className={cell}>{requestNumber(request.number)}</td><td className={cell}>{TYPE_UI[line.line_type]?.label}</td><td className={cell}>{sys(line.system).label}</td><td className={cell}>{line.description}{line.part_number ? ` (${line.part_number})` : ""}</td><td className={cn(cell, "text-end")}>{Number(line.quantity)} {line.unit ?? ""}</td><td className={cn(cell, "text-end")}>{money2(Number(line.unit_price))}</td><td className={cn(cell, "text-end")}>{money2(Number(line.amount))}</td></tr>
          )) : [<tr key={request.id}><td className={cell}>{requestNumber(request.number)}</td><td className={cell}>{TYPE_UI[categoryLineType[request.category] ?? "other"].label}</td><td className={cell}>—</td><td className={cell}>{request.description}</td><td className={cell} /><td className={cell} /><td className={cn(cell, "text-end")}>{money2(Number(request.amount))}</td></tr>])}
          {!approved.length && <tr><td className={cell} colSpan={7}>No approved bills.</td></tr>}
        </tbody>
        <tfoot>
          {lineTypes.filter((type) => costs.by_type[type]).map((type) => <tr key={type}><td className={cn(cell, "text-end")} colSpan={6}>{TYPE_UI[type].label}</td><td className={cn(cell, "text-end")}>{money2(costs.by_type[type])}</td></tr>)}
          {costs.tax > 0 && <tr><td className={cn(cell, "text-end")} colSpan={6}>Tax</td><td className={cn(cell, "text-end")}>{money2(costs.tax)}</td></tr>}
          {costs.discount > 0 && <tr><td className={cn(cell, "text-end")} colSpan={6}>Discount</td><td className={cn(cell, "text-end")}>- {money2(costs.discount)}</td></tr>}
          <tr className="font-bold"><td className={cn(cell, "text-end")} colSpan={6}>Approved total</td><td className={cn(cell, "text-end")}>{money2(costs.approved)}</td></tr>
          {job.actual_cost != null && <tr className="font-bold"><td className={cn(cell, "text-end")} colSpan={6}>Final cost</td><td className={cn(cell, "text-end")}>{money2(Number(job.actual_cost))}</td></tr>}
        </tfoot>
      </table>
      {job.completion_notes && <p className="mt-2"><b>Closing notes:</b> {job.completion_notes}</p>}
      <div className="mt-10 grid grid-cols-3 gap-6 text-center text-[10px]">
        {["Mechanic", "Workshop in-charge", "Approved by"].map((role) => <div key={role} className="border-t border-slate-400 pt-1">{role}</div>)}
      </div>
    </div>
  );
}
