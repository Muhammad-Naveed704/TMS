"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle, ArrowLeft, BadgeCheck, CalendarClock, CalendarPlus, Car, Check, CircleDollarSign, Clock3, ExternalLink, FileWarning, IdCard, Info,
  MapPin, Package, PackageX, Pencil, Phone, Receipt, RefreshCw, Search, ShieldAlert, ShieldCheck, ShieldOff, Trash2, Truck, UserRound, Wrench, X,
} from "lucide-react";
import { toast } from "sonner";
import { api, crmApi } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import type { Paged } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { PageSkeleton } from "@/components/ui/app-loader";
import { label as codeLabel } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";
import { readUrlParam, useUrlSync } from "@/lib/url-state";
import { ActivityHistory } from "@/components/fleetpulse/activity-history";

// ---------- types ----------
type DocState = "expired" | "expiring" | "valid";
type DocumentRow = { entity_type: "driver" | "vehicle"; entity_id: string; entity_name: string; entity_code: string; document_type: string; expires_on: string; days_left: number; state: DocState };
type Summary = {
  expired_documents: number; expiring_documents: number; total_documents: number; compliance_score: number;
  open_incidents: number; investigating_incidents: number; incidents_this_month: number; incidents_ytd: number; incident_cost_ytd: number; open_high_severity: number;
};
type ComplianceData = {
  window: number; summary: Summary; documents: DocumentRow[];
  incidentsByType: { incident_type: string; count: number; cost: number }[];
  incidentsByMonth: { label: string; count: number; cost: number; partial: boolean }[];
};
type IncidentStatus = "open" | "investigating" | "resolved";
type Incident = {
  id: string; incident_number: string; incident_type: string; severity: string; status: IncidentStatus; location: string | null; description: string;
  cost: number; occurred_at: string; resolved_at: string | null; created_at?: string; updated_at?: string;
  vehicle_id: string | null; driver_id: string | null; shipment_id: string | null;
  registration_number: string | null; vehicle_model: string | null; driver_name: string | null; driver_code: string | null; driver_phone: string | null;
  shipment_number: string | null; client_name: string | null; origin_city: string | null; destination_city: string | null;
};
type Tab = "documents" | "problems";

// ---------- look & words ----------
const TYPES = ["accident", "breakdown", "traffic_violation", "cargo_damage", "theft", "other"] as const;
const SEVERITIES = ["low", "medium", "high", "critical"] as const;
const STATUSES: IncidentStatus[] = ["open", "investigating", "resolved"];
/** Colour follows the problem type everywhere (chart, chips, form). */
const TYPE_UI: Record<string, { icon: typeof Car; color: string; chip: string; hint: string }> = {
  accident: { icon: Car, color: "#e11d48", chip: "bg-rose-50 text-rose-700 ring-rose-200", hint: "Collision, truck hit or overturned" },
  breakdown: { icon: Wrench, color: "#ea580c", chip: "bg-orange-50 text-orange-700 ring-orange-200", hint: "Engine, tyre burst, stopped on road" },
  traffic_violation: { icon: Receipt, color: "#ca8a04", chip: "bg-yellow-50 text-yellow-800 ring-yellow-200", hint: "Police / motorway challan" },
  cargo_damage: { icon: PackageX, color: "#7c3aed", chip: "bg-violet-50 text-violet-700 ring-violet-200", hint: "Goods broken, wet or short" },
  theft: { icon: ShieldOff, color: "#0284c7", chip: "bg-sky-50 text-sky-700 ring-sky-200", hint: "Goods, diesel or parts stolen" },
  other: { icon: Info, color: "#64748b", chip: "bg-slate-100 text-slate-700 ring-slate-200", hint: "Anything else" },
};
const typeUi = (type: string) => TYPE_UI[type] ?? TYPE_UI.other;
const SEVERITY_UI: Record<string, { chip: string; on: string; dot: string }> = {
  low: { chip: "bg-slate-100 text-slate-700 ring-slate-200", on: "border-slate-700 bg-ink-700 text-white", dot: "bg-slate-400" },
  medium: { chip: "bg-amber-50 text-amber-800 ring-amber-200", on: "border-amber-500 bg-amber-500 text-white", dot: "bg-amber-500" },
  high: { chip: "bg-orange-50 text-orange-700 ring-orange-200", on: "border-orange-600 bg-orange-solid text-white", dot: "bg-orange-solid" },
  critical: { chip: "bg-rose-50 text-rose-700 ring-rose-200", on: "border-rose-600 bg-rose-solid text-white", dot: "bg-rose-solid" },
};
const STATUS_UI: Record<IncidentStatus, { chip: string; icon: typeof Car }> = {
  open: { chip: "bg-amber-50 text-amber-800 ring-amber-200", icon: AlertTriangle },
  investigating: { chip: "bg-sky-50 text-sky-700 ring-sky-200", icon: Search },
  resolved: { chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", icon: Check },
};
const STATE_UI: Record<DocState, { label: string; chip: string; bar: string; text: string }> = {
  expired: { label: "Expired", chip: "bg-rose-50 text-rose-700 ring-rose-200", bar: "bg-rose-500", text: "text-rose-600" },
  expiring: { label: "Expiring soon", chip: "bg-amber-50 text-amber-800 ring-amber-200", bar: "bg-amber-500", text: "text-amber-700" },
  valid: { label: "Valid", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", bar: "bg-emerald-500", text: "text-slate-700" },
};
const DOC_TYPES = ["Driving license", "Insurance", "Fitness certificate", "Scheduled service"] as const;
const DOC_ICON: Record<string, typeof Car> = { "Driving license": IdCard, Insurance: ShieldCheck, "Fitness certificate": BadgeCheck, "Scheduled service": Wrench };
/** The icon of a document type, as a fixed component (no component made during render). */
function DocIcon({ type, size }: { type: string; size: number }) {
  const Icon = DOC_ICON[type] ?? FileWarning;
  return <Icon size={size} />;
}

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const fmtDate = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" }).format(new Date(value.length === 10 ? `${value}T12:00:00+05:00` : value)) : "—";
const fmtDateTime = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }).format(new Date(value)) : "—";
const localDateTime = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const karachiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const addMonths = (iso: string, months: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + months); return d.toISOString().slice(0, 10); };
const daysBetween = (fromIso: string, toIso: string) => Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
const docKey = (row: Pick<DocumentRow, "entity_id" | "document_type">) => `${row.entity_id}|${row.document_type}`;
const entityHref = (row: Pick<DocumentRow, "entity_type" | "entity_id">) => row.entity_type === "driver" ? `/drivers?view=${row.entity_id}` as const : `/fleet?view=${row.entity_id}` as const;
const BATCH_SIZE = 15;
const isTab = (value: string | null): value is Tab => value === "documents" || value === "problems";

const emptySummary: Summary = { expired_documents: 0, expiring_documents: 0, total_documents: 0, compliance_score: 0, open_incidents: 0, investigating_incidents: 0, incidents_this_month: 0, incidents_ytd: 0, incident_cost_ytd: 0, open_high_severity: 0 };

// ---------- small pieces ----------
function Chip({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", className)}>{children}</span>;
}
function TypeChip({ type }: { type: string }) {
  const t = useT();
  const ui = typeUi(type);
  return <Chip className={ui.chip}><ui.icon size={11} />{t(codeLabel("incidentType", type))}</Chip>;
}
function SeverityChip({ severity }: { severity: string }) {
  const t = useT();
  const ui = SEVERITY_UI[severity] ?? SEVERITY_UI.low;
  return <Chip className={ui.chip}><span className={cn("size-1.5 rounded-full", ui.dot)} />{t(codeLabel("severity", severity))}</Chip>;
}
function StatusChip({ status }: { status: IncidentStatus }) {
  const t = useT();
  const ui = STATUS_UI[status] ?? STATUS_UI.open;
  return <Chip className={ui.chip}><ui.icon size={11} />{t(codeLabel("incidentStatus", status))}</Chip>;
}
function StateChip({ state }: { state: DocState }) {
  const t = useT();
  return <Chip className={STATE_UI[state].chip}><span className={cn("size-1.5 rounded-full", STATE_UI[state].bar)} />{t(STATE_UI[state].label)}</Chip>;
}
function DaysLeft({ doc }: { doc: DocumentRow }) {
  const t = useT();
  if (doc.days_left < 0) return <span className="font-semibold text-rose-600">{t("{count} days overdue", { count: Math.abs(doc.days_left) })}</span>;
  if (doc.days_left === 0) return <span className="font-semibold text-rose-600">{t("Expires today")}</span>;
  return <span className={cn("font-semibold", STATE_UI[doc.state].text)}>{t("{count} days left", { count: doc.days_left })}</span>;
}
function Panel({ title, subtitle, aside, children, className }: { title: string; subtitle?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cn("min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]", className)}>
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
      <div className="min-w-0"><h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}</div>
      {aside}
    </div>
    {children}
  </section>;
}
function Block({ n, icon: Icon, title, hint, children }: { n: number; icon: typeof Car; title: string; hint: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
    <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5">
      <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon size={17} /><span className="absolute -end-1 -top-1 grid size-4 place-items-center rounded-full bg-ink-900 text-[9px] font-bold text-white ring-2 ring-surface">{n}</span></span>
      <div className="min-w-0"><h3 className="text-[15px] font-semibold text-slate-900">{title}</h3><p className="text-xs text-slate-500">{hint}</p></div>
    </div>
    <div className="p-5">{children}</div>
  </section>;
}
function Fact({ icon: Icon, label, children }: { icon: typeof Car; label: string; children: ReactNode }) {
  return <div className="flex min-w-0 items-start gap-3 py-3">
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><Icon size={15} /></span>
    <div className="min-w-0"><dt className="text-[11px] font-semibold uppercase tracking-[.06em] text-slate-400">{label}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-slate-900">{children}</dd></div>
  </div>;
}
const ghostBtn = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-surface px-3 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
const primaryBtn = "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50";
const nearEnd = (element: HTMLDivElement) => element.scrollHeight - element.scrollTop - element.clientHeight < 100;

// ======================================================================
export function ComplianceWorkspace() {
  const t = useT();
  const [data, setData] = useState<ComplianceData>({ window: 30, summary: emptySummary, documents: [], incidentsByType: [], incidentsByMonth: [] });
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [windowDays, setWindowDays] = useState(30);
  const summaryRequest = useRef(0);
  const [tab, setTab] = useState<Tab>(() => { const v = readUrlParam("tab"); return isTab(v) ? v : "documents"; });

  // documents
  const [docState, setDocState] = useState<"all" | DocState>("all");
  const [docEntity, setDocEntity] = useState<"all" | "driver" | "vehicle">("all");
  const [docType, setDocType] = useState("all");
  const [docQuery, setDocQuery] = useState("");
  const [docLimit, setDocLimit] = useState(BATCH_SIZE);
  const docsViewport = useRef<HTMLDivElement>(null);
  const [viewDoc, setViewDoc] = useState<string | null>(() => readUrlParam("doc"));
  const [renewDoc, setRenewDoc] = useState<DocumentRow | null>(null);

  // problems
  const [incidents, setIncidents] = useState<Paged<Incident>>({ rows: [], total: 0, page: 0, pageSize: BATCH_SIZE });
  const [q, setQ] = useState(""); const [status, setStatus] = useState("all"); const [severity, setSeverity] = useState("all"); const [type, setType] = useState("all");
  const [incLoading, setIncLoading] = useState(true);
  const [incError, setIncError] = useState(false);
  const incidentRequest = useRef(0);
  const incidentBusy = useRef(false);
  const incidentsViewport = useRef<HTMLDivElement>(null);
  const [viewIncident, setViewIncident] = useState<Incident | null>(null);
  const [editIncident, setEditIncident] = useState<Incident | null>(null);
  const [creating, setCreating] = useState(() => readUrlParam("new") === "1");
  // A problem opened from the URL is fetched once; keep its id in the URL until it arrives.
  const [pendingView, setPendingView] = useState<string | null>(() => readUrlParam("problem"));
  const [pendingEdit, setPendingEdit] = useState<string | null>(() => readUrlParam("edit"));
  const returnScroll = useRef(0);

  useUrlSync({
    tab: tab === "documents" ? null : tab,
    doc: viewDoc,
    problem: viewIncident?.id ?? pendingView,
    edit: editIncident?.id ?? pendingEdit,
    new: creating && "1",
  });

  const loadSummary = useCallback(async () => {
    const request = ++summaryRequest.current;
    setLoading(true);
    try {
      const summary = await api.get<ComplianceData>(`/api/compliance?window=${windowDays}`);
      if (request === summaryRequest.current) setData(summary);
    } catch (error) {
      if (request === summaryRequest.current) toast.error(error instanceof Error ? error.message : t("Could not load safety & documents data"));
    } finally {
      if (request === summaryRequest.current) { setLoading(false); setReady(true); }
    }
  }, [windowDays, t]);

  const loadIncidents = useCallback(async (page = 1) => {
    if (page > 1 && incidentBusy.current) return;
    const request = ++incidentRequest.current;
    incidentBusy.current = true;
    setIncLoading(true);
    setIncError(false);
    if (page === 1) incidentsViewport.current?.scrollTo({ top: 0 });
    const params = new URLSearchParams({ page: String(page), pageSize: String(BATCH_SIZE), status, severity, type });
    if (q.trim()) params.set("q", q.trim());
    try {
      const result = await api.get<Paged<Incident>>(`/api/compliance/incidents?${params}`);
      if (request !== incidentRequest.current) return;
      setIncidents((previous) => page === 1 ? result : { ...result, rows: [...new Map([...previous.rows, ...result.rows].map((row) => [row.id, row])).values()] });
    } catch (error) {
      if (request !== incidentRequest.current) return;
      setIncError(true);
      toast.error(error instanceof Error ? error.message : t("Could not load problems"));
    } finally {
      if (request === incidentRequest.current) { incidentBusy.current = false; setIncLoading(false); }
    }
  }, [q, status, severity, type, t]);

  useEffect(() => {
    const timer = setTimeout(loadSummary, 0);
    return () => { clearTimeout(timer); summaryRequest.current += 1; };
  }, [loadSummary]);
  useEffect(() => {
    incidentBusy.current = true;
    const timer = setTimeout(() => void loadIncidents(), 220);
    return () => { clearTimeout(timer); incidentRequest.current += 1; };
  }, [loadIncidents]);

  // Reopen a problem (view or edit) after a refresh.
  useEffect(() => {
    const id = pendingEdit ?? pendingView;
    if (!id) return;
    let alive = true;
    api.get<Incident>(`/api/compliance/incidents/${id}`)
      .then((row) => { if (!alive) return; if (pendingEdit) setEditIncident(row); else setViewIncident(row); })
      .catch(() => { if (alive) toast.error(t("This problem could not be found")); })
      .finally(() => { if (alive) { setPendingEdit(null); setPendingView(null); } });
    return () => { alive = false; };
  }, [pendingEdit, pendingView, t]);

  const refreshAll = () => { void loadSummary(); void loadIncidents(); };

  const docs = useMemo(() => {
    const needle = docQuery.trim().toLowerCase();
    return data.documents.filter((d) => (docState === "all" || d.state === docState)
      && (docEntity === "all" || d.entity_type === docEntity)
      && (docType === "all" || d.document_type === docType)
      && (!needle || [d.entity_name, d.entity_code, d.document_type].some((v) => String(v ?? "").toLowerCase().includes(needle))));
  }, [data.documents, docState, docEntity, docType, docQuery]);
  const stateCounts = useMemo(() => ({
    all: data.documents.length,
    expired: data.documents.filter((d) => d.state === "expired").length,
    expiring: data.documents.filter((d) => d.state === "expiring").length,
    valid: data.documents.filter((d) => d.state === "valid").length,
  }), [data.documents]);
  const typeSummary = useMemo(() => DOC_TYPES.map((name) => {
    const rows = data.documents.filter((d) => d.document_type === name);
    return { name, total: rows.length, expired: rows.filter((d) => d.state === "expired").length, expiring: rows.filter((d) => d.state === "expiring").length };
  }), [data.documents]);
  const viewingDoc = viewDoc ? data.documents.find((d) => docKey(d) === viewDoc) ?? null : null;
  const hasMoreIncidents = incidents.page * incidents.pageSize < incidents.total;

  function resetDocScroll() { setDocLimit(BATCH_SIZE); docsViewport.current?.scrollTo({ top: 0 }); }
  function openPage(open: () => void) { returnScroll.current = window.scrollY; open(); window.scrollTo({ top: 0, behavior: "instant" }); }
  function backToList(close: () => void) { close(); requestAnimationFrame(() => window.scrollTo({ top: returnScroll.current, behavior: "instant" })); }

  async function removeIncident(incident: Incident) {
    if (!(await confirmToast(t("Delete {number}?", { number: incident.incident_number }), { danger: true, description: t("This cannot be undone."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return false;
    try { await api.delete(`/api/compliance/incidents/${incident.id}`); toast.success(t("Problem deleted")); refreshAll(); return true; }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); return false; }
  }
  async function changeStatus(incident: Incident, next: IncidentStatus) {
    if (incident.status === next) return;
    try {
      await api.patch(`/api/compliance/incidents/${incident.id}`, { status: next });
      const fresh = await api.get<Incident>(`/api/compliance/incidents/${incident.id}`);
      setViewIncident((current) => current?.id === fresh.id ? fresh : current);
      setIncidents((current) => ({ ...current, rows: current.rows.map((row) => row.id === fresh.id ? fresh : row) }));
      toast.success(t("Status changed to {status}", { status: t(codeLabel("incidentStatus", next)) }));
      void loadSummary();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Update failed")); }
  }

  const s = data.summary;
  if (!ready) return <PageSkeleton stats={5} message={t("Loading safety & documents")} />;

  // ---- sub pages ----
  if (creating) return <IncidentForm onClose={() => backToList(() => setCreating(false))} onSaved={() => { backToList(() => setCreating(false)); setTab("problems"); refreshAll(); }} />;
  if (editIncident) return <IncidentForm key={editIncident.id} incident={editIncident} onClose={() => setEditIncident(null)} onSaved={async () => {
    const id = editIncident.id;
    setEditIncident(null);
    refreshAll();
    try { const fresh = await api.get<Incident>(`/api/compliance/incidents/${id}`); setViewIncident(fresh); } catch { /* list refresh still shows it */ }
  }} />;
  if (pendingEdit || pendingView) return <PageSkeleton message={t("Opening problem")} />;
  if (viewIncident) return <IncidentView incident={viewIncident} onBack={() => backToList(() => setViewIncident(null))} onEdit={() => setEditIncident(viewIncident)}
    onStatus={(next) => changeStatus(viewIncident, next)} onDelete={async () => { if (await removeIncident(viewIncident)) backToList(() => setViewIncident(null)); }} />;
  if (viewingDoc) return <>
    <DocumentView doc={viewingDoc} all={data.documents} onBack={() => backToList(() => setViewDoc(null))} onRenew={() => setRenewDoc(viewingDoc)} onOpen={(row) => setViewDoc(docKey(row))} />
    {renewDoc && <RenewDialog document={renewDoc} onClose={() => setRenewDoc(null)} onSaved={() => { setRenewDoc(null); void loadSummary(); }} />}
  </>;

  const kpis = [
    { label: "Papers OK", value: `${s.compliance_score}%`, note: t("{valid} of {total} not expired", { valid: s.total_documents - s.expired_documents, total: s.total_documents }), icon: ShieldCheck, iconClass: "bg-slate-100 text-slate-600", meter: true },
    { label: "Expired", value: s.expired_documents, note: t("Renew these first"), icon: FileWarning, iconClass: "bg-rose-50 text-rose-600", valueClass: s.expired_documents ? "text-rose-600" : "" },
    { label: "Expiring soon", value: s.expiring_documents, note: t("Within {count} days", { count: data.window }), icon: CalendarClock, iconClass: "bg-amber-50 text-amber-700", valueClass: s.expiring_documents ? "text-amber-700" : "" },
    { label: "Open problems", value: s.open_incidents, note: t("{high} serious · {checking} being checked", { high: s.open_high_severity, checking: s.investigating_incidents }), icon: ShieldAlert, iconClass: "bg-slate-100 text-slate-600" },
    { label: "Problem cost (this year)", value: money(s.incident_cost_ytd), note: t("{count} problems this year · {month} this month", { count: s.incidents_ytd, month: s.incidents_this_month }), icon: CircleDollarSign, iconClass: "bg-slate-100 text-slate-600" },
  ];
  const tabs: { key: Tab; label: string; count: number; alert: boolean }[] = [
    { key: "documents", label: "Expiring documents", count: s.expired_documents + s.expiring_documents, alert: s.expired_documents > 0 },
    { key: "problems", label: "Accidents & problems", count: s.open_incidents, alert: s.open_high_severity > 0 },
  ];
  const monthTotal = data.incidentsByMonth.reduce((sum, m) => sum + m.count, 0);

  return <div className="space-y-5">
    {/* KPIs */}
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-5 transition-opacity", loading && "opacity-60")}>
      {kpis.map(({ label: title, value, note, icon: Icon, iconClass, meter, valueClass }) => <div key={title} className="min-w-0 rounded-2xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t(title)}</p>
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", iconClass)}><Icon size={16} /></span>
        </div>
        <p className={cn("mt-2 truncate text-2xl font-bold tracking-tight tabular-nums text-slate-900", valueClass)}>{value}</p>
        {meter && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", s.compliance_score >= 90 ? "bg-emerald-500" : s.compliance_score >= 75 ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${s.compliance_score}%` }} /></div>}
        <p className="mt-1.5 truncate text-xs text-slate-500" title={note}>{note}</p>
      </div>)}
    </div>

    {/* Tabs + actions */}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div role="tablist" aria-label={t("Safety & documents")} className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:inline-grid sm:w-auto">
        {tabs.map((item) => <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => setTab(item.key)}
          className={cn("inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition sm:px-4", tab === item.key ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900")}>
          {t(item.label)}
          {item.count > 0 && <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-bold", item.alert ? "bg-rose-100 text-rose-700" : "bg-slate-200 text-slate-700")}>{item.count}</span>}
        </button>)}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={refreshAll} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 hover:bg-slate-50"><RefreshCw size={15} className={loading || incLoading ? "animate-spin" : ""} /></button>
        <button type="button" onClick={() => openPage(() => setCreating(true))} className={cn(primaryBtn, "flex-1 sm:flex-none")}><ShieldAlert size={16} />{t("Report a problem")}</button>
      </div>
    </div>

    {tab === "documents" ? <>
      {/* per document type */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {typeSummary.map((item) => { const on = docType === item.name; return (
          <button key={item.name} type="button" aria-pressed={on} onClick={() => { setDocType(on ? "all" : item.name); resetDocScroll(); }}
            className={cn("flex min-w-0 items-center gap-3 rounded-2xl border bg-surface p-3.5 text-start transition", on ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-300")}>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><DocIcon type={item.name} size={18} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{t(item.name === "Scheduled service" ? "Service due" : item.name)}</span>
              <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] font-medium text-slate-500">
                <span>{t("{count} total", { count: item.total })}</span>
                {item.expired > 0 && <span className="text-rose-600">{t("{count} expired", { count: item.expired })}</span>}
                {item.expiring > 0 && <span className="text-amber-700">{t("{count} soon", { count: item.expiring })}</span>}
              </span>
            </span>
          </button>
        ); })}
      </div>

      <Panel title={t("Expiring documents list")} subtitle={t("Licences, insurance, fitness and service dates of every truck and driver")}
        aside={<CustomSelect variant="compact" aria-label={t("Expiry window")} value={String(windowDays)} onValueChange={(v) => { setWindowDays(Number(v)); resetDocScroll(); }} options={[15, 30, 60, 90].map((d) => ({ value: String(d), label: t("Soon = within {count} days", { count: d }) }))} containerClassName="w-auto" className="h-9 min-w-[190px] text-sm" />}>
        <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-1.5">
            {(["all", "expired", "expiring", "valid"] as const).map((item) => <button key={item} type="button" aria-pressed={docState === item} onClick={() => { setDocState(item); resetDocScroll(); }}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", docState === item ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:bg-slate-50")}>
              {item !== "all" && <span className={cn("size-1.5 rounded-full", STATE_UI[item].bar)} />}
              {t(item === "all" ? "All" : STATE_UI[item].label)} <span className="opacity-70">{stateCounts[item]}</span>
            </button>)}
          </div>
          <div className="flex flex-1 flex-wrap gap-2 lg:justify-end">
            <label className="relative min-w-0 flex-1 sm:max-w-xs"><Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="search" value={docQuery} onChange={(e) => { setDocQuery(e.target.value); resetDocScroll(); }} placeholder={t("Search truck, driver or code")} aria-label={t("Search truck, driver or code")} className="h-9 w-full rounded-lg border border-slate-200 bg-surface ps-9 pe-3 text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100" /></label>
            <CustomSelect variant="compact" aria-label={t("Truck or driver")} value={docEntity} onValueChange={(v) => { setDocEntity(v as typeof docEntity); resetDocScroll(); }} options={[{ value: "all", label: t("Trucks & drivers") }, { value: "vehicle", label: t("Trucks only") }, { value: "driver", label: t("Drivers only") }]} containerClassName="w-auto" className="h-9 min-w-[150px] text-sm" />
          </div>
        </div>
        <div ref={docsViewport} className="max-h-[32rem] overflow-auto" onScroll={(event) => { if (nearEnd(event.currentTarget) && docLimit < docs.length) setDocLimit((l) => Math.min(l + BATCH_SIZE, docs.length)); }}>
          <table className="w-full min-w-[860px] table-fixed text-start">
            <colgroup><col className="w-[26%]" /><col className="w-[18%]" /><col className="w-[13%]" /><col className="w-[16%]" /><col className="w-[12%]" /><col className="w-[15%]" /></colgroup>
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">
              <tr><th className="px-5 py-3 text-start">{t("Truck / driver")}</th><th className="px-3 py-3 text-start">{t("Document")}</th><th className="px-3 py-3 text-start">{t("Expires on")}</th><th className="px-3 py-3 text-start">{t("Time left")}</th><th className="px-3 py-3 text-start">{t("Status")}</th><th className="px-5 py-3 text-end">{t("Action")}</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.slice(0, docLimit).map((doc) => (
                <tr key={docKey(doc)} tabIndex={0} onClick={() => openPage(() => setViewDoc(docKey(doc)))} onKeyDown={(e) => { if (e.key === "Enter") openPage(() => setViewDoc(docKey(doc))); }} className="cursor-pointer outline-none transition hover:bg-slate-50 focus-visible:bg-slate-50">
                  <td className="px-5 py-3"><div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">{doc.entity_type === "driver" ? <UserRound size={16} /> : <Truck size={16} />}</span>
                    <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{doc.entity_name}</p><p className="truncate text-xs text-slate-500">{doc.entity_type === "driver" ? t("Driver") : t("Truck")} · {doc.entity_code}</p></div>
                  </div></td>
                  <td className="px-3 py-3"><p className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-slate-700"><span className="shrink-0 text-slate-400"><DocIcon type={doc.document_type} size={14} /></span><span className="truncate">{t(doc.document_type === "Scheduled service" ? "Service due" : doc.document_type)}</span></p></td>
                  <td className="px-3 py-3 text-[13px] tabular-nums text-slate-700">{fmtDate(doc.expires_on)}</td>
                  <td className="px-3 py-3 text-[13px]"><DaysLeft doc={doc} /></td>
                  <td className="px-3 py-3"><StateChip state={doc.state} /></td>
                  <td className="px-5 py-3"><div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => setRenewDoc(doc)} className={ghostBtn}><CalendarPlus size={14} />{t("Renew")}</button>
                  </div></td>
                </tr>
              ))}
              {!loading && !docs.length && <tr><td colSpan={6} className="py-14 text-center text-sm font-medium text-slate-500">{t("No documents match this filter.")}</td></tr>}
            </tbody>
          </table>
        </div>
        <ListFooter shown={Math.min(docLimit, docs.length)} total={docs.length} loading={loading} more={docLimit < docs.length} onMore={() => setDocLimit((l) => Math.min(l + BATCH_SIZE, docs.length))} />
      </Panel>
    </> : <>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={t("Problems by type")} subtitle={t("Last 12 months · number of problems")}>
          <div dir="ltr" className="keep-ltr h-[240px] p-4">
            {data.incidentsByType.length ? <ResponsiveContainer>
              <BarChart data={data.incidentsByType.map((row) => ({ ...row, cost: Number(row.cost), name: t(codeLabel("incidentType", row.incident_type)) }))} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="4 5" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={140} axisLine={false} tickLine={false} tick={{ fill: "#475569", fontSize: 11, fontWeight: 600 }} />
                <Tooltip cursor={{ fill: "#f8fafc" }} formatter={(value, _name, item) => [`${value} · ${money(Number(item?.payload?.cost ?? 0))}`, t("Problems · cost")]} />
                <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={18}>
                  {data.incidentsByType.map((row) => <Cell key={row.incident_type} fill={typeUi(row.incident_type).color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer> : <EmptyChart />}
          </div>
        </Panel>
        <Panel title={t("Problems per month")} subtitle={t("{count} problems in the last 12 months", { count: monthTotal })}>
          <div dir="ltr" className="keep-ltr h-[240px] p-4">
            {monthTotal ? <ResponsiveContainer>
              <BarChart data={data.incidentsByMonth.map((m) => ({ ...m, cost: Number(m.cost) }))}>
                <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={28} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip cursor={{ fill: "#f8fafc" }} formatter={(value, _name, item) => [`${value} · ${money(Number(item?.payload?.cost ?? 0))}`, t("Problems · cost")]} />
                <Bar dataKey="count" fill="#334155" radius={[4, 4, 0, 0]} maxBarSize={26}>
                  {data.incidentsByMonth.map((m) => <Cell key={m.label} fillOpacity={m.partial ? 0.45 : 1} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer> : <EmptyChart />}
          </div>
          {monthTotal > 0 && <p className="px-5 pb-3 text-[11px] text-slate-500">{t("Lighter bar: this month, not finished yet.")}</p>}
        </Panel>
      </div>

      <Panel title={t("Accidents & problems")} subtitle={t("Accidents, breakdowns, challans, goods damage and theft")}>
        <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1 lg:max-w-sm"><Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="search" aria-label={t("Search number, truck, driver, location...")} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search number, truck, driver, location...")} className="h-9 w-full rounded-lg border border-slate-200 bg-surface ps-9 pe-3 text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100" /></label>
          <div className="flex flex-wrap gap-2 lg:ms-auto">
            {[
              { value: status, set: setStatus, label: t("Status"), all: t("All statuses"), options: STATUSES.map((v) => ({ value: v, label: t(codeLabel("incidentStatus", v)) })) },
              { value: severity, set: setSeverity, label: t("How serious"), all: t("All levels"), options: SEVERITIES.map((v) => ({ value: v, label: t(codeLabel("severity", v)) })) },
              { value: type, set: setType, label: t("Type"), all: t("All types"), options: TYPES.map((v) => ({ value: v, label: t(codeLabel("incidentType", v)) })) },
            ].map((f) => <CustomSelect key={f.label} variant="compact" aria-label={f.label} value={f.value} onValueChange={f.set} options={[{ value: "all", label: f.all }, ...f.options]} containerClassName="w-auto" className="h-9 min-w-[140px] text-sm" />)}
            {(status !== "all" || severity !== "all" || type !== "all" || q) && <button type="button" onClick={() => { setStatus("all"); setSeverity("all"); setType("all"); setQ(""); }} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"><X size={13} />{t("Clear")}</button>}
          </div>
        </div>
        <div ref={incidentsViewport} className="max-h-[34rem] overflow-auto" onScroll={(event) => { if (!incError && !incLoading && hasMoreIncidents && nearEnd(event.currentTarget)) void loadIncidents(incidents.page + 1); }}>
          <table className="w-full min-w-[1040px] table-fixed text-start">
            <colgroup><col className="w-[17%]" /><col className="w-[16%]" /><col className="w-[25%]" /><col className="w-[10%]" /><col className="w-[10%]" /><col className="w-[10%]" /><col className="w-[12%]" /></colgroup>
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">
              <tr><th className="px-5 py-3 text-start">{t("Problem")}</th><th className="px-3 py-3 text-start">{t("Truck & driver")}</th><th className="px-3 py-3 text-start">{t("What happened")}</th><th className="px-3 py-3 text-start">{t("How serious")}</th><th className="px-3 py-3 text-end">{t("Cost")}</th><th className="px-3 py-3 text-start">{t("Status")}</th><th className="px-5 py-3 text-end">{t("Action")}</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {incidents.rows.map((incident) => (
                <tr key={incident.id} tabIndex={0} onClick={() => openPage(() => setViewIncident(incident))} onKeyDown={(e) => { if (e.key === "Enter") openPage(() => setViewIncident(incident)); }} className="cursor-pointer outline-none transition hover:bg-slate-50 focus-visible:bg-slate-50">
                  <td className="px-5 py-3"><p className="font-mono text-[13px] font-semibold text-slate-900">{incident.incident_number}</p><div className="mt-1 flex flex-wrap items-center gap-1.5"><TypeChip type={incident.incident_type} /></div><p className="mt-1 text-[11px] text-slate-500">{fmtDateTime(incident.occurred_at)}</p></td>
                  <td className="px-3 py-3"><p className="truncate text-[13px] font-semibold text-slate-800">{incident.registration_number ?? <span className="font-normal text-slate-400">{t("No truck")}</span>}</p><p className="mt-0.5 truncate text-xs text-slate-500">{incident.driver_name ?? t("No driver")}</p>{incident.shipment_number && <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{incident.shipment_number}</p>}</td>
                  <td className="px-3 py-3"><p className="line-clamp-2 text-[13px] text-slate-700">{incident.description}</p>{incident.location && <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate-500"><MapPin size={11} className="shrink-0" />{incident.location}</p>}</td>
                  <td className="px-3 py-3"><SeverityChip severity={incident.severity} /></td>
                  <td className="px-3 py-3 text-end text-sm font-semibold tabular-nums text-slate-900">{Number(incident.cost) ? money(incident.cost) : <span className="text-slate-400">—</span>}</td>
                  <td className="px-3 py-3"><StatusChip status={incident.status} />{incident.resolved_at && <p className="mt-1 text-[10px] text-slate-400">{fmtDate(incident.resolved_at)}</p>}</td>
                  <td className="px-5 py-3"><div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => openPage(() => setEditIncident(incident))} className={ghostBtn} aria-label={t("Edit {number}", { number: incident.incident_number })}><Pencil size={13} />{t("Edit")}</button>
                    <button type="button" onClick={() => void removeIncident(incident)} aria-label={t("Delete {number}", { number: incident.incident_number })} className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                  </div></td>
                </tr>
              ))}
              {!incLoading && !incError && !incidents.rows.length && <tr><td colSpan={7} className="py-14 text-center text-sm font-medium text-slate-500">{t("Nothing found.")}</td></tr>}
            </tbody>
          </table>
        </div>
        <ListFooter shown={incidents.rows.length} total={incidents.total} loading={incLoading} more={hasMoreIncidents} error={incError} onMore={() => void loadIncidents(incidents.page + 1)} />
      </Panel>
    </>}

    {renewDoc && <RenewDialog document={renewDoc} onClose={() => setRenewDoc(null)} onSaved={() => { setRenewDoc(null); void loadSummary(); }} />}
  </div>;
}

function EmptyChart() {
  const t = useT();
  return <div className="grid h-full place-items-center text-sm text-slate-400">{t("No problems in the last 12 months")}</div>;
}

function ListFooter({ shown, total, loading, more, error, onMore }: { shown: number; total: number; loading: boolean; more: boolean; error?: boolean; onMore: () => void }) {
  const t = useT();
  return <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2">
    <span role="status" className="text-xs font-medium text-slate-500">{loading ? t("Loading…") : error ? t("Could not load problems") : t("Showing {from}–{to} of {total}", { from: shown ? 1 : 0, to: shown, total })}</span>
    {!loading && (more || error) && <button type="button" onClick={onMore} className={ghostBtn}>{t(error ? "Retry" : "Load more")}</button>}
  </div>;
}

// ---------- document view ----------
function DocumentView({ doc, all, onBack, onRenew, onOpen }: { doc: DocumentRow; all: DocumentRow[]; onBack: () => void; onRenew: () => void; onOpen: (row: DocumentRow) => void }) {
  const t = useT();
  const others = all.filter((d) => d.entity_id === doc.entity_id && d.document_type !== doc.document_type);
  const docName = t(doc.document_type === "Scheduled service" ? "Service due" : doc.document_type);
  // How much of a year is left (a simple, readable gauge).
  const gauge = doc.days_left <= 0 ? 100 : Math.max(4, Math.min(100, 100 - (doc.days_left / 365) * 100));
  const ui = STATE_UI[doc.state];
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" onClick={onBack} className={ghostBtn}><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back to list")}</button>
      <div className="flex gap-2">
        <Link href={entityHref(doc)} className={ghostBtn}><ExternalLink size={14} />{doc.entity_type === "driver" ? t("Open driver") : t("Open truck")}</Link>
        <button type="button" onClick={onRenew} className={primaryBtn}><CalendarPlus size={16} />{t("Renew / change date")}</button>
      </div>
    </div>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 p-5">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-600"><DocIcon type={doc.document_type} size={26} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[.08em] text-slate-500">{doc.entity_type === "driver" ? t("Driver document") : t("Truck document")}</p>
            <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{docName}</h2>
            <p className="mt-0.5 text-sm text-slate-500">{doc.entity_name} · {doc.entity_code}</p>
          </div>
          <StateChip state={doc.state} />
        </div>
        <div className="grid gap-5 p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <div className={cn("grid size-32 place-items-center rounded-full border-[10px]", doc.state === "expired" ? "border-rose-100" : doc.state === "expiring" ? "border-amber-100" : "border-emerald-100")}>
            <div className="text-center">
              <p className={cn("text-3xl font-bold tabular-nums", ui.text)}>{Math.abs(doc.days_left)}</p>
              <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-slate-500">{doc.days_left < 0 ? t("days overdue") : t("days left")}</p>
            </div>
          </div>
          <dl className="grid gap-x-6 sm:grid-cols-2">
            <Fact icon={CalendarClock} label={t("Expires on")}>{fmtDate(doc.expires_on)}</Fact>
            <Fact icon={Clock3} label={t("Time left")}><DaysLeft doc={doc} /></Fact>
            <Fact icon={doc.entity_type === "driver" ? UserRound : Truck} label={doc.entity_type === "driver" ? t("Driver") : t("Truck")}><Link href={entityHref(doc)} className="hover:text-indigo-700 hover:underline">{doc.entity_name}</Link></Fact>
            <Fact icon={IdCard} label={doc.entity_type === "driver" ? t("Employee code") : t("Make / model")}>{doc.entity_code || "—"}</Fact>
          </dl>
          <div className="sm:col-span-2">
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", ui.bar)} style={{ width: `${gauge}%` }} /></div>
            <p className="mt-2 text-xs text-slate-500">{doc.state === "expired" ? t("This paper has expired. The truck or driver should not go on a trip until it is renewed.") : doc.state === "expiring" ? t("Expiring soon. Start the renewal now so the truck does not stand idle.") : t("All good. You will see it here again when it gets close to expiry.")}</p>
          </div>
        </div>
      </section>

      <Panel title={doc.entity_type === "driver" ? t("Other papers of this driver") : t("Other papers of this truck")} subtitle={doc.entity_name}>
        <ul className="divide-y divide-slate-100">
          {others.map((row) => <li key={docKey(row)}>
            <button type="button" onClick={() => onOpen(row)} className="flex w-full items-center gap-3 px-5 py-3 text-start transition hover:bg-slate-50">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><DocIcon type={row.document_type} size={16} /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{t(row.document_type === "Scheduled service" ? "Service due" : row.document_type)}</span><span className="block text-xs text-slate-500">{fmtDate(row.expires_on)} · <DaysLeft doc={row} /></span></span>
              <StateChip state={row.state} />
            </button>
          </li>)}
          {!others.length && <li className="px-5 py-8 text-center text-sm text-slate-500">{t("No other papers with a date.")}</li>}
        </ul>
      </Panel>
    </div>
  </div>;
}

// ---------- renew dialog ----------
function RenewDialog({ document, onClose, onSaved }: { document: DocumentRow; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [today] = useState(karachiToday);
  const current = document.expires_on.slice(0, 10);
  // Renewal starts from the old expiry, or from today if it has already passed.
  const base = current > today ? current : today;
  const [expiresOn, setExpiresOn] = useState(current);
  const [saving, setSaving] = useState(false);
  const left = expiresOn ? daysBetween(today, expiresOn) : null;
  const quick = [["+3 months", 3], ["+6 months", 6], ["+1 year", 12]] as const;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.patch("/api/compliance/documents", { entity_id: document.entity_id, document_type: document.document_type, expires_on: expiresOn });
      toast.success(t("Document updated"), { description: `${document.entity_name} · ${t(document.document_type)} → ${fmtDate(expiresOn)}` });
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Update failed"));
    } finally { setSaving(false); }
  }

  return <Dialog.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/50 backdrop-blur-[2px]" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-2xl">
        <div className="flex items-start gap-3 border-b border-slate-100 p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><DocIcon type={document.document_type} size={20} /></span>
          <div className="min-w-0 flex-1">
            <Dialog.Title className="text-lg font-semibold text-slate-900">{t("Renew document")}</Dialog.Title>
            <Dialog.Description className="text-sm text-slate-500">{document.entity_name} · {t(document.document_type === "Scheduled service" ? "Service due" : document.document_type)}</Dialog.Description>
          </div>
          <Dialog.Close className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label={t("Close")}><X size={16} /></Dialog.Close>
        </div>
        <form onSubmit={save} className="space-y-4 p-5">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
            <span className="text-slate-500">{t("Current expiry")}</span>
            <span className="flex items-center gap-2 font-semibold text-slate-900">{fmtDate(current)}<StateChip state={document.state} /></span>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">{t("Quick renew from {date}", { date: fmtDate(base) })}</p>
            <div className="grid grid-cols-3 gap-2">
              {quick.map(([text, months]) => { const value = addMonths(base, months); const on = expiresOn === value; return <button key={text} type="button" onClick={() => setExpiresOn(value)}
                className={cn("rounded-xl border px-2 py-2 text-center transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50")}>
                <span className="block text-sm font-semibold">{t(text)}</span><span className={cn("block text-[10px]", on ? "text-fixed-slate-300" : "text-slate-500")}>{fmtDate(value)}</span>
              </button>; })}
            </div>
          </div>
          <FloatingInput required type="date" label={t("New expiry date")} value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
          {left !== null && <p className={cn("text-xs font-medium", left < 0 ? "text-rose-600" : left <= 30 ? "text-amber-700" : "text-emerald-700")}>{left < 0 ? t("This date is already past ({count} days ago).", { count: Math.abs(left) }) : t("Valid for {count} days from today.", { count: left })}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Dialog.Close asChild><button type="button" disabled={saving} className={cn(ghostBtn, "h-10 px-4")}>{t("Cancel")}</button></Dialog.Close>
            <button type="submit" disabled={saving || !expiresOn || expiresOn === current} className={primaryBtn}>{saving ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}{t("Save new date")}</button>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

// ---------- problem view ----------
function IncidentView({ incident, onBack, onEdit, onStatus, onDelete }: { incident: Incident; onBack: () => void; onEdit: () => void; onStatus: (next: IncidentStatus) => void; onDelete: () => void }) {
  const t = useT();
  const ui = typeUi(incident.incident_type);
  const [busy, setBusy] = useState(false);
  const route = incident.origin_city && incident.destination_city ? `${incident.origin_city} → ${incident.destination_city}` : null;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" onClick={onBack} className={ghostBtn}><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back to list")}</button>
      <div className="flex gap-2">
        <button type="button" onClick={onDelete} className={cn(ghostBtn, "hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600")}><Trash2 size={14} />{t("Delete")}</button>
        <button type="button" onClick={onEdit} className={primaryBtn}><Pencil size={15} />{t("Edit")}</button>
      </div>
    </div>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
      <div className="flex flex-wrap items-center gap-4 p-5">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl text-white" style={{ background: ui.color }}><ui.icon size={26} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs font-semibold text-slate-500">{incident.incident_number}</p>
          <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{t(codeLabel("incidentType", incident.incident_type))}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><SeverityChip severity={incident.severity} /><StatusChip status={incident.status} /><span className="text-xs text-slate-500">{fmtDateTime(incident.occurred_at)}</span></div>
        </div>
        <div className="text-end">
          <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-slate-500">{t("Cost")}</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900">{money(incident.cost)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
        <span className="me-1 text-xs font-semibold text-slate-500">{t("Status")}:</span>
        {STATUSES.map((value) => { const on = incident.status === value; const S = STATUS_UI[value]; return <button key={value} type="button" disabled={busy || on} aria-pressed={on}
          onClick={async () => { setBusy(true); try { await onStatus(value); } finally { setBusy(false); } }}
          className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:bg-slate-100 disabled:opacity-60")}>
          <S.icon size={12} />{t(codeLabel("incidentStatus", value))}
        </button>; })}
        {incident.resolved_at && <span className="ms-auto text-xs text-slate-500">{t("Closed on {date}", { date: fmtDateTime(incident.resolved_at) })}</span>}
      </div>
    </section>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-5">
        <Panel title={t("What happened")}>
          <p className="whitespace-pre-wrap break-words px-5 py-4 text-sm leading-relaxed text-slate-700">{incident.description}</p>
          <dl className="grid gap-x-6 border-t border-slate-100 px-5 sm:grid-cols-2">
            <Fact icon={CalendarClock} label={t("When did it happen?")}>{fmtDateTime(incident.occurred_at)}</Fact>
            <Fact icon={MapPin} label={t("Location")}>{incident.location || "—"}</Fact>
            <Fact icon={CircleDollarSign} label={t("Cost (repair, fine or loss)")}>{money(incident.cost)}</Fact>
            <Fact icon={Clock3} label={t("Reported on")}>{fmtDateTime(incident.created_at)}</Fact>
          </dl>
        </Panel>
        <ActivityHistory key={`${incident.id}-${incident.status}-${incident.updated_at ?? ""}`} entity="incident" id={incident.id} />
      </div>
      <aside className="min-w-0 space-y-5">
        <Panel title={t("Linked truck, driver & booking")}>
          <dl className="divide-y divide-slate-100 px-5">
            <Fact icon={Truck} label={t("Truck")}>{incident.vehicle_id ? <Link href={`/fleet?view=${incident.vehicle_id}`} className="hover:text-indigo-700 hover:underline">{incident.registration_number}</Link> : <span className="font-normal text-slate-400">{t("No truck")}</span>}{incident.vehicle_model && <span className="block text-xs font-normal text-slate-500">{incident.vehicle_model}</span>}</Fact>
            <Fact icon={UserRound} label={t("Driver")}>{incident.driver_id ? <Link href={`/drivers?view=${incident.driver_id}`} className="hover:text-indigo-700 hover:underline">{incident.driver_name}</Link> : <span className="font-normal text-slate-400">{t("No driver")}</span>}{incident.driver_phone && <a href={`tel:${incident.driver_phone}`} className="mt-0.5 flex items-center gap-1 text-xs font-normal text-slate-500 hover:text-slate-900"><Phone size={11} />{incident.driver_phone}</a>}</Fact>
            <Fact icon={Package} label={t("Booking")}>{incident.shipment_id ? <Link href={`/shipments?view=${incident.shipment_id}`} className="font-mono hover:text-indigo-700 hover:underline">{incident.shipment_number}</Link> : <span className="font-normal text-slate-400">{t("No booking")}</span>}{incident.client_name && <span className="block text-xs font-normal text-slate-500">{incident.client_name}{route ? ` · ${route}` : ""}</span>}</Fact>
          </dl>
        </Panel>
      </aside>
    </div>
  </div>;
}

// ---------- create / edit (same page) ----------
type Option = { value: string; label: string };
type ShipmentOption = Option & { vehicle_id: string | null; driver_id: string | null };

function IncidentForm({ incident, onClose, onSaved }: { incident?: Incident; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);
  const [vehicles, setVehicles] = useState<Option[]>([]); const [drivers, setDrivers] = useState<Option[]>([]); const [shipments, setShipments] = useState<ShipmentOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [form, setForm] = useState(() => ({
    incident_type: incident?.incident_type ?? "", severity: incident?.severity ?? "medium", status: (incident?.status ?? "open") as IncidentStatus,
    vehicle_id: incident?.vehicle_id ?? "", driver_id: incident?.driver_id ?? "", shipment_id: incident?.shipment_id ?? "",
    location: incident?.location ?? "", description: incident?.description ?? "", cost: incident && Number(incident.cost) ? String(Number(incident.cost)) : "",
    occurred_at: localDateTime(incident ? new Date(incident.occurred_at) : new Date()),
  }));
  const [saving, setSaving] = useState(false);
  // A problem cannot be in the future (read once, when the page opens).
  const [maxWhen] = useState(() => localDateTime(new Date(Date.now() + 5 * 60_000)));
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  useEffect(() => {
    let alive = true;
    Promise.all([
      crmApi.list<{ id: string; registration_number: string; make: string; model: string }>("vehicles"),
      crmApi.list<{ id: string; name: string; employee_code: string }>("drivers"),
      api.get<{ id: string; shipment_number: string; client_name: string; vehicle_id: string | null; driver_id: string | null; origin_city: string; destination_city: string }[]>("/api/shipments"),
    ]).then(([v, d, s]) => {
      if (!alive) return;
      const withCurrent = <T extends Option>(list: T[], id: string | null | undefined, extra: () => T) => id && !list.some((o) => o.value === id) ? [extra(), ...list] : list;
      setVehicles(withCurrent(v.map((x) => ({ value: x.id, label: `${x.registration_number} · ${x.make} ${x.model}` })), incident?.vehicle_id, () => ({ value: incident!.vehicle_id!, label: incident!.registration_number ?? "" })));
      setDrivers(withCurrent(d.map((x) => ({ value: x.id, label: `${x.name} · ${x.employee_code}` })), incident?.driver_id, () => ({ value: incident!.driver_id!, label: incident!.driver_name ?? "" })));
      setShipments(withCurrent(s.map((x) => ({ value: x.id, label: `${x.shipment_number} · ${x.client_name} · ${x.origin_city} → ${x.destination_city}`, vehicle_id: x.vehicle_id, driver_id: x.driver_id })), incident?.shipment_id,
        () => ({ value: incident!.shipment_id!, label: incident!.shipment_number ?? "", vehicle_id: incident!.vehicle_id, driver_id: incident!.driver_id })));
    }).catch(() => toast.error(t("Could not load vehicles, drivers or shipments")))
      .finally(() => { if (alive) setOptionsLoading(false); });
    return () => { alive = false; };
  }, [incident, t]);

  // Picking a booking fills its truck and driver (only empty fields, so a manual choice is kept).
  function pickShipment(shipment_id: string) {
    const s = shipments.find((o) => o.value === shipment_id);
    setForm((current) => ({ ...current, shipment_id, vehicle_id: current.vehicle_id || s?.vehicle_id || "", driver_id: current.driver_id || s?.driver_id || "" }));
  }

  const valid = Boolean(form.incident_type && form.severity && form.occurred_at && form.description.trim().length >= 5);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !valid) return;
    setSaving(true);
    try {
      const payload = {
        incident_type: form.incident_type, severity: form.severity, description: form.description.trim(),
        cost: Number(form.cost || 0), location: form.location.trim() || null,
        vehicle_id: form.vehicle_id || null, driver_id: form.driver_id || null, shipment_id: form.shipment_id || null,
        occurred_at: incident && localDateTime(new Date(incident.occurred_at)) === form.occurred_at ? new Date(incident.occurred_at).toISOString() : new Date(form.occurred_at).toISOString(),
      };
      if (incident) {
        await api.patch(`/api/compliance/incidents/${incident.id}`, { ...payload, status: form.status });
        toast.success(t("Problem updated"), { description: incident.incident_number });
      } else {
        const created = await api.post<{ id: string; incident_number: string }>("/api/compliance/incidents", payload);
        // New problems start as Open; set another status right away if chosen.
        if (form.status !== "open") await api.patch(`/api/compliance/incidents/${created.id}`, { status: form.status });
        toast.success(t("Problem reported"), { description: created.incident_number });
      }
      onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : t(incident ? "Update failed" : "Could not report problem")); }
    finally { setSaving(false); }
  }

  const tui = form.incident_type ? typeUi(form.incident_type) : null;
  const vehicleLabel = vehicles.find((o) => o.value === form.vehicle_id)?.label;
  const driverLabel = drivers.find((o) => o.value === form.driver_id)?.label;
  const shipmentLabel = shipments.find((o) => o.value === form.shipment_id)?.label;

  return <div className="space-y-5">
    <header className="flex items-center gap-3">
      <button type="button" onClick={onClose} disabled={saving} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{t(incident ? "Edit problem" : "Report a problem")}</h2>
        <p className="text-sm text-slate-500">{incident ? <span className="font-mono">{incident.incident_number}</span> : t("Enter an accident, breakdown, challan or goods damage.")}</p>
      </div>
    </header>

    <form onSubmit={submit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <Block n={1} icon={ShieldAlert} title={t("What happened")} hint={t("Pick the type and how serious it is.")}>
          <div role="radiogroup" aria-label={t("Type of problem")} className="grid grid-cols-2 gap-2 md:grid-cols-3">
            {TYPES.map((value) => { const ui = typeUi(value); const on = form.incident_type === value; return <button key={value} type="button" role="radio" aria-checked={on} onClick={() => set({ incident_type: value })}
              className={cn("flex min-w-0 items-start gap-2.5 rounded-xl border p-3 text-start transition", on ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900" : "border-slate-200 bg-surface hover:border-slate-300")}>
              <span className="grid size-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: ui.color }}><ui.icon size={15} /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{t(codeLabel("incidentType", value))}</span><span className="block text-[11px] leading-snug text-slate-500">{t(ui.hint)}</span></span>
            </button>; })}
          </div>
          <p className="mb-2 mt-5 text-xs font-semibold text-slate-600">{t("How serious")} <span className="text-rose-500">*</span></p>
          <div role="radiogroup" aria-label={t("How serious")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SEVERITIES.map((value) => { const on = form.severity === value; const ui = SEVERITY_UI[value]; return <button key={value} type="button" role="radio" aria-checked={on} onClick={() => set({ severity: value })}
              className={cn("inline-flex h-10 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition", on ? ui.on : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50")}>
              {!on && <span className={cn("size-2 rounded-full", ui.dot)} />}{t(codeLabel("severity", value))}
            </button>; })}
          </div>
        </Block>

        <Block n={2} icon={Truck} title={t("Truck, driver & booking")} hint={t("Optional. Picking a booking fills its truck and driver.")}>
          <div className="grid gap-4 md:grid-cols-2">
            <CustomSelect label={t("Booking")} containerClassName="md:col-span-2" value={form.shipment_id} onValueChange={pickShipment} disabled={optionsLoading} options={[{ value: "", label: t("No booking") }, ...shipments.map(({ value, label }) => ({ value, label }))]} />
            <CustomSelect label={t("Truck")} value={form.vehicle_id} onValueChange={(vehicle_id) => set({ vehicle_id })} disabled={optionsLoading} options={[{ value: "", label: t("No truck") }, ...vehicles]} />
            <CustomSelect label={t("Driver")} value={form.driver_id} onValueChange={(driver_id) => set({ driver_id })} disabled={optionsLoading} options={[{ value: "", label: t("No driver") }, ...drivers]} />
          </div>
        </Block>

        <Block n={3} icon={CalendarClock} title={t("When, where & cost")} hint={t("Cost is the repair bill, fine or value of the loss.")}>
          <div className="grid gap-4 md:grid-cols-2">
            <FloatingInput required type="datetime-local" label={t("When did it happen?")} value={form.occurred_at} max={maxWhen} onChange={(e) => set({ occurred_at: e.target.value })} />
            <FloatingInput type="number" min="0" step="1" label={t("Cost (PKR)")} placeholder={t("e.g. 15000")} leftIcon={<span className="text-xs font-bold">Rs</span>} value={form.cost} onChange={(e) => set({ cost: e.target.value })} />
            <FloatingInput label={t("Location")} placeholder={t("e.g. M-2 Motorway near Kallar Kahar")} containerClassName="md:col-span-2" leftIcon={<MapPin size={15} />} value={form.location} onChange={(e) => set({ location: e.target.value })} />
          </div>
          <p className="mb-2 mt-5 text-xs font-semibold text-slate-600">{t("Status")}</p>
          <div role="radiogroup" aria-label={t("Status")} className="grid grid-cols-3 gap-2">
            {STATUSES.map((value) => { const on = form.status === value; const S = STATUS_UI[value]; return <button key={value} type="button" role="radio" aria-checked={on} onClick={() => set({ status: value })}
              className={cn("inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50")}>
              <S.icon size={14} />{t(codeLabel("incidentStatus", value))}
            </button>; })}
          </div>
        </Block>

        <Block n={4} icon={FileWarning} title={t("Details")} hint={t("What happened, any injuries, what was done.")}>
          <FloatingTextarea required label={t("What happened?")} placeholder={t("e.g. Front tyre burst, truck stopped on shoulder, no injuries")} value={form.description} onChange={(e) => set({ description: e.target.value })} className="min-h-[120px]" />
          <p className={cn("mt-1.5 text-end text-[11px]", form.description.trim().length < 5 ? "text-slate-400" : "text-slate-500")}>{form.description.trim().length < 5 ? t("At least 5 letters") : t("{count} / 2000", { count: form.description.length })}</p>
        </Block>
      </div>

      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: tui?.color ?? "#cbd5e1" }}>{tui ? <tui.icon size={20} /> : <ShieldAlert size={20} />}</span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{incident ? incident.incident_number : t("New problem")}</p>
              <p className="truncate text-base font-bold text-slate-900">{form.incident_type ? t(codeLabel("incidentType", form.incident_type)) : t("Pick a type")}</p>
            </div>
          </div>
          <dl className="space-y-2.5 px-5 py-4 text-sm">
            <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">{t("How serious")}</dt><dd><SeverityChip severity={form.severity} /></dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-slate-500">{t("Status")}</dt><dd><StatusChip status={form.status} /></dd></div>
            <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{t("When")}</dt><dd className="truncate text-end font-semibold text-slate-900">{form.occurred_at ? fmtDateTime(new Date(form.occurred_at).toISOString()) : "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{t("Truck")}</dt><dd className="truncate text-end font-semibold text-slate-900">{vehicleLabel?.split(" · ")[0] ?? "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{t("Driver")}</dt><dd className="truncate text-end font-semibold text-slate-900">{driverLabel?.split(" · ")[0] ?? "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{t("Booking")}</dt><dd className="truncate text-end font-mono text-[13px] font-semibold text-slate-900">{shipmentLabel?.split(" · ")[0] ?? "—"}</dd></div>
            <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-2.5"><dt className="font-semibold text-slate-700">{t("Cost")}</dt><dd className="text-xl font-bold tabular-nums text-slate-900">{money(Number(form.cost || 0))}</dd></div>
          </dl>
          <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
            <button type="submit" disabled={saving || !valid} className={cn(primaryBtn, "h-11")}>{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t(incident ? "Save changes" : "Report problem")}</button>
            <button type="button" onClick={onClose} disabled={saving} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
            {!valid && <p className="text-center text-[11px] text-slate-400">{!form.incident_type ? t("Pick what happened to continue.") : t("Write at least 5 letters about what happened.")}</p>}
          </div>
        </div>
      </aside>
    </form>
  </div>;
}
