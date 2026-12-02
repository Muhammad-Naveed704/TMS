"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowLeft, Check, CircleDollarSign, FileWarning, Pencil, RefreshCw, Search, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, crmApi } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import type { Paged } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/ui/app-loader";
import { label as codeLabel, labelOptions } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";

type DocumentRow = { entity_type: "driver" | "vehicle"; entity_id: string; entity_name: string; entity_code: string; document_type: string; expires_on: string; days_left: number; state: "expired" | "expiring" | "valid" };
type Summary = { expired_documents: number; expiring_documents: number; total_documents: number; compliance_score: number; open_incidents: number; incidents_this_month: number; incident_cost_ytd: number; open_high_severity: number };
type ComplianceData = { window: number; summary: Summary; documents: DocumentRow[]; incidentsByType: { incident_type: string; count: number; cost: number }[]; incidentsByMonth: { label: string; count: number }[] };
type Incident = { id: string; incident_number: string; incident_type: string; severity: string; status: "open" | "investigating" | "resolved"; location: string | null; description: string; cost: number; occurred_at: string; resolved_at: string | null; registration_number: string | null; driver_name: string | null; shipment_number: string | null };
type Option = { id: string; label: string };
type RecordView = { kind: "document"; row: DocumentRow } | { kind: "incident"; row: Incident };

const TYPES = ["accident", "breakdown", "traffic_violation", "cargo_damage", "theft", "other"];
const SEVERITIES = ["low", "medium", "high", "critical"];
const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const date = (value: string) => new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value.length === 10 ? `${value}T00:00:00` : value));
const localDateTime = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const severityTone = (s: string) => (s === "critical" || s === "high" ? "danger" : s === "medium" ? "warning" : "neutral");
const statusTone = (s: string) => (s === "resolved" ? "success" : s === "investigating" ? "info" : "warning");
const stateTone = (s: string) => (s === "expired" ? "danger" : s === "expiring" ? "warning" : "success");
/** English words for the document filter / state codes (translated at render). */
const stateText: Record<string, string> = { all: "All", expired: "Expired", expiring: "Expiring", valid: "Valid" };
const BATCH_SIZE = 15;
const tableHead = "sticky top-0 z-10 bg-[#f1f7f4] text-start text-xs font-bold text-[#45665d] [&_th]:text-start";
const docKey = (row: DocumentRow) => `${row.entity_id}-${row.document_type}`;

const emptySummary: Summary = { expired_documents: 0, expiring_documents: 0, total_documents: 0, compliance_score: 0, open_incidents: 0, incidents_this_month: 0, incident_cost_ytd: 0, open_high_severity: 0 };

export function ComplianceWorkspace() {
  const t = useT();
  const [data, setData] = useState<ComplianceData>({ window: 30, summary: emptySummary, documents: [], incidentsByType: [], incidentsByMonth: [] });
  const [windowDays, setWindowDays] = useState(30);
  const [docState, setDocState] = useState<"all" | "expired" | "expiring" | "valid">("all");
  const [docEntity, setDocEntity] = useState<"all" | "driver" | "vehicle">("all");
  const [docLimit, setDocLimit] = useState(BATCH_SIZE);
  const docsViewport = useRef<HTMLDivElement>(null);
  function resetDocumentScroll() {
    setDocLimit(BATCH_SIZE);
    docsViewport.current?.scrollTo({ top: 0 });
  }
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const summaryRequest = useRef(0);

  const [incidents, setIncidents] = useState<Paged<Incident>>({ rows: [], total: 0, page: 0, pageSize: BATCH_SIZE });
  const [q, setQ] = useState(""); const [status, setStatus] = useState("all"); const [severity, setSeverity] = useState("all"); const [type, setType] = useState("all");
  const [incLoading, setIncLoading] = useState(true);
  const [incError, setIncError] = useState(false);
  const incidentRequest = useRef(0);
  const incidentBusy = useRef(false);
  const incidentsViewport = useRef<HTMLDivElement>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [view, setView] = useState<RecordView | null>(null);
  const [editing, setEditing] = useState<RecordView | null>(null);
  const returnPosition = useRef({ scrollY: 0, button: null as HTMLElement | null });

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
    if (page === 1) {
      incidentsViewport.current?.scrollTo({ top: 0 });
      setIncidents({ rows: [], total: 0, page: 0, pageSize: BATCH_SIZE });
    }
    const params = new URLSearchParams({ page: String(page), pageSize: String(BATCH_SIZE), status, severity, type });
    if (q.trim()) params.set("q", q.trim());
    try {
      const result = await api.get<Paged<Incident>>(`/api/compliance/incidents?${params}`);
      if (request !== incidentRequest.current) return;
      setIncidents((previous) => page === 1 ? result : {
        ...result,
        rows: [...new Map([...previous.rows, ...result.rows].map((row) => [row.id, row])).values()],
      });
    } catch (error) {
      if (request !== incidentRequest.current) return;
      setIncError(true);
      toast.error(error instanceof Error ? error.message : t("Could not load problems"));
    } finally {
      if (request === incidentRequest.current) {
        incidentBusy.current = false;
        setIncLoading(false);
      }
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

  const refreshAll = () => { void loadSummary(); void loadIncidents(); };

  const docs = useMemo(() => data.documents.filter((d) => (docState === "all" || d.state === docState) && (docEntity === "all" || d.entity_type === docEntity)), [data.documents, docState, docEntity]);
  const hasMoreIncidents = incidents.page * incidents.pageSize < incidents.total;

  // Rows open their details on click or Enter; focus returns to the row when going back.
  function openView(record: RecordView, trigger: HTMLElement) {
    returnPosition.current = { scrollY: window.scrollY, button: trigger };
    setView(record);
  }

  function closeView() {
    setView(null);
    requestAnimationFrame(() => {
      const { scrollY, button } = returnPosition.current;
      window.scrollTo({ top: scrollY, behavior: "instant" });
      button?.focus({ preventScroll: true });
    });
  }

  async function removeIncident(incident: Incident) {
    if (!(await confirmToast(t("Delete {number}?", { number: incident.incident_number }), { danger: true, description: t("This cannot be undone."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return;
    try { await api.delete(`/api/compliance/incidents/${incident.id}`); toast.success(t("Problem deleted")); refreshAll(); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); }
  }

  const s = data.summary;
  const kpis = [
    { label: t("Papers OK %"), value: `${s.compliance_score}%`, note: t("{valid} of {total} documents valid", { valid: s.total_documents - s.expired_documents, total: s.total_documents }), icon: ShieldCheck, tone: "bg-emerald-50 text-emerald-700", meter: true },
    { label: t("Expired documents"), value: s.expired_documents, icon: FileWarning, tone: "bg-rose-50 text-rose-700" },
    { label: t("Expiring in {count} days", { count: data.window }), value: s.expiring_documents, icon: AlertTriangle, tone: "bg-amber-50 text-amber-700" },
    { label: t("Open problems"), value: s.open_incidents, note: t("{high} high / very serious · {month} this month", { high: s.open_high_severity, month: s.incidents_this_month }), icon: ShieldAlert, tone: "bg-orange-50 text-[#df5d2d]" },
    { label: t("Accident cost (this year)"), value: money(s.incident_cost_ytd), icon: CircleDollarSign, tone: "bg-indigo-50 text-indigo-700" },
  ];

  if (!ready) return <PageLoader message={t("Loading safety & documents")} />;
  if (reportOpen) return <ReportIncidentDialog onClose={() => setReportOpen(false)} onSaved={() => { setReportOpen(false); refreshAll(); }} />;
  if (editing?.kind === "incident") return <ReportIncidentDialog key={editing.row.id} incident={editing.row} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); if (view) closeView(); refreshAll(); }} />;
  return <>
    {view && <ComplianceRecordView record={view} onBack={closeView} onEdit={() => setEditing(view)} />}
    <div hidden={Boolean(view)} className={cn("space-y-4", view && "hidden")}>
    <div className="flex flex-wrap justify-end gap-2">
        <button onClick={refreshAll} aria-label={t("Refresh")} className="grid size-11 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#54736b]"><RefreshCw size={16} className={loading || incLoading ? "animate-spin" : ""} /></button>
        <button onClick={() => setReportOpen(true)} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(239,108,59,.25)] transition hover:bg-[#db5729]"><ShieldAlert size={17} />{t("Report a problem")}</button>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {kpis.map(({ label: title, value, note, icon: Icon, tone, meter }) => <div key={title} className="min-w-0 rounded-2xl border border-[#dce8e3] bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className={cn("grid size-9 shrink-0 place-items-center rounded-lg", tone)}><Icon size={18} /></div>
          <div className="min-w-0"><p className="text-xs font-semibold text-[#52736a]">{title}</p><p className="mt-0.5 text-lg font-extrabold tabular-nums text-[#153d34]">{value}</p></div>
        </div>
        {note && <p className="mt-2 text-xs text-[#52736a]">{note}</p>}
        {meter &&<div className="mt-3 h-2 overflow-hidden rounded-full bg-[#edf3f1]"><div className={cn("h-full rounded-full", s.compliance_score >= 90 ? "bg-[#0f5448]" : s.compliance_score >= 75 ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${s.compliance_score}%` }} /></div>}
      </div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-2">
      <Card className="border-[#dce8e3] p-5">
        <h3 className="text-base font-black text-[#153d34]">{t("Problems by type")}</h3>
        <p className="mt-1 text-xs text-[#789088]">{t("Last 12 months")}</p>
        <div dir="ltr" className="keep-ltr mt-4 h-[230px]">
          <ResponsiveContainer>
            <BarChart data={data.incidentsByType.map((row) => ({ ...row, name: t(codeLabel("incidentType", row.incident_type)) }))} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="4 5" horizontal={false} stroke="#e9efec" />
              <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#87a098", fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={110} axisLine={false} tickLine={false} tick={{ fill: "#54736b", fontSize: 11 }} />
              <Tooltip cursor={{ fill: "#f4f8f6" }} formatter={(value) => [value, t("Problems")]} />
              <Bar dataKey="count" fill="#ef6c3b" radius={[0, 5, 5, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className="border-[#dce8e3] p-5">
        <h3 className="text-base font-black text-[#153d34]">{t("Problems per month")}</h3>
        <div dir="ltr" className="keep-ltr mt-4 h-[230px]">
          <ResponsiveContainer>
            <BarChart data={data.incidentsByMonth}>
              <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9efec" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#87a098", fontSize: 10 }} />
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#87a098", fontSize: 11 }} />
              <Tooltip cursor={{ fill: "#f4f8f6" }} formatter={(value) => [value, t("Problems")]} />
              <Bar dataKey="count" fill="#0f5448" radius={[5, 5, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>

    <Card className="overflow-hidden border-[#dce8e3]">
      <div className="flex flex-col gap-3 border-b border-[#edf2ef] p-4 lg:flex-row lg:items-center lg:justify-between">
        <h3 className="text-base font-bold text-[#153d34]">{t("Expiring documents list")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "expired", "expiring", "valid"] as const).map((item) => <button key={item} type="button" aria-pressed={docState === item} onClick={() => { setDocState(item); resetDocumentScroll(); }} className={cn("min-h-9 rounded-xl px-3 text-xs font-bold capitalize transition", docState === item ? "bg-[#0f5448] text-white" : "bg-[#f2f7f5] text-[#54736b] hover:bg-[#e8f1ee]")}>{t(stateText[item])}{item !== "all" && ` (${data.documents.filter((d) => d.state === item).length})`}</button>)}
          <CustomSelect variant="compact" aria-label={t("Entity type")} value={docEntity} onValueChange={(v) => { setDocEntity(v as typeof docEntity); resetDocumentScroll(); }} options={[{ value: "all", label: t("Drivers & vehicles") }, { value: "driver", label: t("Drivers") }, { value: "vehicle", label: t("Vehicles") }]} containerClassName="w-auto max-w-full" className="h-9 min-w-[155px]" />
          <CustomSelect variant="compact" aria-label={t("Expiry window")} value={String(windowDays)} onValueChange={(v) => { setWindowDays(Number(v)); resetDocumentScroll(); }} options={[15, 30, 60, 90].map((d) => ({ value: String(d), label: t("Expiring within {count} days", { count: d }) }))} containerClassName="w-auto max-w-full" className="h-9 min-w-[155px]" />
        </div>
      </div>
      <div ref={docsViewport} tabIndex={0} aria-label={t("Expiring documents list")} className="max-h-[30rem] overflow-auto" onScroll={(event) => {
        if (nearTableEnd(event.currentTarget) && docLimit < docs.length) setDocLimit((limit) => Math.min(limit + BATCH_SIZE, docs.length));
      }}>
        <table className="w-full min-w-[760px] text-start">
          <thead className={tableHead}><tr><th className="px-5 py-3.5">{t("Truck / driver")}</th><th className="px-4 py-3.5">{t("Document")}</th><th className="px-4 py-3.5">{t("Expires on")}</th><th className="px-4 py-3.5">{t("Days left")}</th><th className="px-5 py-3.5">{t("Status")}</th><th className="px-5 py-3.5">{t("Action")}</th></tr></thead>
          <tbody className="divide-y divide-[#edf2ef]">
            {docs.slice(0, docLimit).map((doc) => <tr key={docKey(doc)} tabIndex={0} title={t("View details")} onClick={(event) => openView({ kind: "document", row: doc }, event.currentTarget)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView({ kind: "document", row: doc }, event.currentTarget); } }} className="cursor-pointer outline-none transition-colors hover:bg-[#f4f9f7] focus-visible:bg-[#eef6f3]">
              <td className="px-5 py-3.5"><p className="text-sm font-black text-[#153d34]">{doc.entity_name}</p><p className="mt-0.5 text-xs capitalize text-[#89a099]">{doc.entity_type === "driver" ? t("Driver") : t("Vehicle")} · {doc.entity_code}</p></td>
              <td className="px-4 py-3.5 text-[13px] font-bold text-[#46675e]">{t(doc.document_type)}</td>
              <td className="px-4 py-3.5 text-[13px] text-[#46675e]">{date(doc.expires_on)}</td>
              <td className={cn("px-4 py-3.5 text-[13px] font-black", doc.days_left < 0 ? "text-rose-600" : doc.state === "expiring" ? "text-amber-600" : "text-[#46675e]")}>{doc.days_left < 0 ? t("{count} days overdue", { count: Math.abs(doc.days_left) }) : t("{count} days", { count: doc.days_left })}</td>
              <td className="px-5 py-3.5"><Badge tone={stateTone(doc.state)}>{t(stateText[doc.state] ?? doc.state)}</Badge></td>
              <td className="px-5 py-3.5"><RecordActions onEdit={() => setEditing({ kind: "document", row: doc })} /></td>
            </tr>)}
            {!loading && !docs.length && <tr><td colSpan={6} className="py-12 text-center text-sm font-semibold text-[#789088]">{t("No documents match this filter.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <ScrollFooter count={Math.min(docLimit, docs.length)} total={docs.length} loading={loading} more={docLimit < docs.length} onMore={() => setDocLimit((limit) => Math.min(limit + BATCH_SIZE, docs.length))} />
    </Card>

    <Card className="overflow-hidden border-[#dce8e3]">
      <div className="flex flex-col gap-3 border-b border-[#edf2ef] p-4">
        <h3 className="text-base font-bold text-[#153d34]">{t("Accidents & problems")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative w-full sm:w-72"><Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" /><input type="search" aria-label={t("Search number, vehicle, driver, location...")} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search number, vehicle, driver, location...")} className="h-9 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-10 pe-3 text-sm outline-none focus:border-[#66a595] focus:ring-4 focus:ring-emerald-50" /></label>
          {[
            { value: status, set: setStatus, label: t("Status"), all: t("All statuses"), options: labelOptions("incidentStatus", ["open", "investigating", "resolved"]) },
            { value: severity, set: setSeverity, label: t("How serious"), all: t("All levels"), options: labelOptions("severity", SEVERITIES) },
            { value: type, set: setType, label: t("Type"), all: t("All types"), options: labelOptions("incidentType", TYPES) },
          ].map((f) => <CustomSelect key={f.label} variant="compact" aria-label={f.label} value={f.value} onValueChange={f.set} options={[{ value: "all", label: f.all }, ...f.options.map((o) => ({ ...o, label: t(o.label) }))]} containerClassName="w-auto max-w-full" className="h-9 min-w-[130px] text-sm" />)}
        </div>
      </div>
      <div ref={incidentsViewport} tabIndex={0} aria-label={t("Accidents & problems")} className="max-h-[30rem] overflow-auto" onScroll={(event) => {
        if (!incError && !incLoading && hasMoreIncidents && nearTableEnd(event.currentTarget)) void loadIncidents(incidents.page + 1);
      }}>
        <table className="w-full min-w-[980px] text-start">
          <thead className={tableHead}><tr><th className="px-5 py-3.5">{t("Problem")}</th><th className="px-4 py-3.5">{t("Vehicle & driver")}</th><th className="px-4 py-3.5">{t("Details")}</th><th className="px-4 py-3.5">{t("How serious")}</th><th className="px-4 py-3.5">{t("Cost")}</th><th className="px-4 py-3.5">{t("Status")}</th><th className="px-5 py-3.5 text-end">{t("Action")}</th></tr></thead>
          <tbody className="divide-y divide-[#edf2ef]">
            {incidents.rows.map((incident) => <tr key={incident.id} tabIndex={0} title={t("View details")} onClick={(event) => openView({ kind: "incident", row: incident }, event.currentTarget)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView({ kind: "incident", row: incident }, event.currentTarget); } }} className="cursor-pointer align-top outline-none transition-colors hover:bg-[#f4f9f7] focus-visible:bg-[#eef6f3]">
              <td className="px-5 py-4"><p className="text-sm font-black text-[#153d34]">{incident.incident_number}</p><p className="mt-1 text-xs text-[#89a099]">{t(codeLabel("incidentType", incident.incident_type))} · {date(incident.occurred_at)}</p></td>
              <td className="px-4 py-4"><p className="text-[13px] font-bold text-[#46675e]">{incident.registration_number ?? t("No vehicle")}</p><p className="mt-1 text-xs text-[#849b94]">{incident.driver_name ?? t("No driver")}{incident.shipment_number ? ` · ${incident.shipment_number}` : ""}</p></td>
              <td className="max-w-[320px] px-4 py-4"><p className="text-[13px] text-[#46675e]">{incident.description}</p>{incident.location && <p className="mt-1 text-xs text-[#849b94]">{incident.location}</p>}</td>
              <td className="px-4 py-4"><Badge tone={severityTone(incident.severity)}>{t(codeLabel("severity", incident.severity))}</Badge></td>
              <td className="px-4 py-4 text-sm font-black text-[#153d34]">{money(incident.cost)}</td>
              <td className="px-4 py-4"><Badge tone={statusTone(incident.status)}>{t(codeLabel("incidentStatus", incident.status))}</Badge>{incident.resolved_at && <p className="mt-1 text-[10px] text-[#8ba099]">{date(incident.resolved_at)}</p>}</td>
              <td className="px-5 py-4">
                <RecordActions
                  onEdit={() => setEditing({ kind: "incident", row: incident })}
                >
                  <button type="button" onClick={() => removeIncident(incident)} aria-label={t("Delete {number}", { number: incident.incident_number })} className="grid size-9 place-items-center rounded-lg border border-rose-100 text-rose-600 hover:bg-rose-50"><Trash2 size={14} /></button>
                </RecordActions>
              </td>
            </tr>)}
            {!incLoading && !incError && !incidents.rows.length && <tr><td colSpan={7} className="py-12 text-center text-sm font-semibold text-[#789088]">{t("Nothing found.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <ScrollFooter count={incidents.rows.length} total={incidents.total} loading={incLoading} more={hasMoreIncidents} error={incError} onMore={() => void loadIncidents(incidents.page + 1)} />
    </Card>

    </div>
    {editing?.kind === "document" && <EditDocumentDialog document={editing.row} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); if (view) closeView(); void loadSummary(); }} />}
  </>;
}

function nearTableEnd(element: HTMLDivElement) {
  return element.scrollHeight - element.scrollTop - element.clientHeight < 100;
}

function ScrollFooter({ count, total, loading, more, error, onMore }: {
  count: number; total: number; loading: boolean; more: boolean; error?: boolean; onMore: () => void;
}) {
  const t = useT();
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-t border-[#edf2ef] px-4 py-2">
      <span role="status" className="text-xs font-medium text-[#52736a]">
        {loading ? t("Loading…") : error ? t("Could not load problems") : t("Showing {from}–{to} of {total}", { from: count ? 1 : 0, to: count, total })}
      </span>
      {!loading && (more || error) && <Button type="button" size="sm" variant="secondary" onClick={onMore}>{t(error ? "Retry" : "Load more")}</Button>}
    </div>
  );
}

function RecordActions({ onEdit, children }: {
  onEdit: () => void; children?: ReactNode;
}) {
  const t = useT();
  return (
    // Clicks here must not also open the row.
    <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex items-center gap-1.5">
      <Button type="button" size="sm" variant="secondary" onClick={onEdit}><Pencil size={14} aria-hidden="true" />{t("Edit")}</Button>
      {children}
    </div>
  );
}

function ComplianceRecordView({ record, onBack, onEdit }: { record: RecordView; onBack: () => void; onEdit: () => void }) {
  const t = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  const title = record.kind === "document" ? t(record.row.document_type) : record.row.incident_number;
  const fields: [string, string | null][] = record.kind === "document" ? [
    ["Truck / driver", record.row.entity_name],
    ["Code", record.row.entity_code],
    ["Expires on", date(record.row.expires_on)],
    ["Status", t(stateText[record.row.state])],
  ] : [
    ["Type", t(codeLabel("incidentType", record.row.incident_type))],
    ["Status", t(codeLabel("incidentStatus", record.row.status))],
    ["How serious", t(codeLabel("severity", record.row.severity))],
    ["Cost", money(record.row.cost)],
    ["When did it happen?", date(record.row.occurred_at)],
    ["Resolved on", record.row.resolved_at ? date(record.row.resolved_at) : null],
    ["Location", record.row.location],
    ["Vehicle", record.row.registration_number],
    ["Driver", record.row.driver_name],
    ["Shipment", record.row.shipment_number],
  ];

  return (
    <section className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="secondary" onClick={onBack}><ArrowLeft size={16} className="rtl:rotate-180" aria-hidden="true" />{t("Back")}</Button>
          <Button type="button" onClick={onEdit}><Pencil size={16} aria-hidden="true" />{t("Edit")}</Button>
        </div>
        <h2 ref={heading} tabIndex={-1} className="mt-4 text-xl font-extrabold text-[#153d34]">{title}</h2>
      </Card>
      <Card className="p-5">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-xl border border-[#e1ebe7] bg-[#f7faf9] p-3">
              <dt className="text-xs font-semibold text-[#52736a]">{t(label)}</dt>
              <dd className="mt-1 break-words text-sm font-bold text-[#153d34]">{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
        {record.kind === "incident" && <div className="mt-5 border-t border-[#edf2ef] pt-4"><h3 className="text-sm font-bold text-[#153d34]">{t("Details")}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm text-[#46675e]">{record.row.description}</p></div>}
      </Card>
    </section>
  );
}

function EditDocumentDialog({ document, onClose, onSaved }: { document: DocumentRow; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [expiresOn, setExpiresOn] = useState(document.expires_on.slice(0, 10));
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.patch("/api/compliance/documents", { entity_id: document.entity_id, document_type: document.document_type, expires_on: expiresOn });
      toast.success(t("Document updated"));
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Update failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#dce8e3] bg-white p-5 shadow-2xl">
          <Dialog.Title className="text-lg font-extrabold text-[#153d34]">{t("Edit document")}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-[#52736a]">{document.entity_name} · {t(document.document_type)}</Dialog.Description>
          <form onSubmit={save} className="mt-5 space-y-4">
            <FloatingInput required type="date" label={t("Expires on")} value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild><Button type="button" variant="secondary" disabled={saving}>{t("Cancel")}</Button></Dialog.Close>
              <Button type="submit" disabled={saving || !expiresOn}>{t("Save changes")}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ReportIncidentDialog({ incident, onClose, onSaved }: { incident?: Incident; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  // A new page: start at the top.
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);
  const [vehicles, setVehicles] = useState<Option[]>([]); const [drivers, setDrivers] = useState<Option[]>([]); const [shipments, setShipments] = useState<Option[]>([]);
  const [form, setForm] = useState(() => {
    const occurred = incident ? new Date(incident.occurred_at) : new Date();
    return {
      incident_type: incident?.incident_type ?? "", severity: incident?.severity ?? "", status: incident?.status ?? "open",
      vehicle_id: "", driver_id: "", shipment_id: "", location: incident?.location ?? "",
      description: incident?.description ?? "", cost: incident ? String(incident.cost) : "",
      occurred_at: localDateTime(occurred),
    };
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (incident) return;
    Promise.all([
      crmApi.list<{ id: string; registration_number: string; make: string; model: string }>("vehicles"),
      crmApi.list<{ id: string; name: string; employee_code: string }>("drivers"),
      api.get<{ id: string; shipment_number: string; client_name: string }[]>("/api/shipments"),
    ]).then(([v, d, s]) => {
      setVehicles(v.map((x) => ({ id: x.id, label: `${x.registration_number} · ${x.make} ${x.model}` })));
      setDrivers(d.map((x) => ({ id: x.id, label: `${x.name} · ${x.employee_code}` })));
      setShipments(s.map((x) => ({ id: x.id, label: `${x.shipment_number} · ${x.client_name}` })));
    }).catch(() => toast.error(t("Could not load vehicles, drivers or shipments")));
  }, [incident, t]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = {
        incident_type: form.incident_type, severity: form.severity, description: form.description,
        cost: Number(form.cost || 0), location: form.location || null,
        occurred_at: incident && localDateTime(new Date(incident.occurred_at)) === form.occurred_at
          ? new Date(incident.occurred_at).toISOString()
          : new Date(form.occurred_at).toISOString(),
      };
      if (incident) {
        await api.patch(`/api/compliance/incidents/${incident.id}`, { ...payload, status: form.status });
        toast.success(t("Problem updated"), { description: incident.incident_number });
      } else {
        const created = await api.post<{ incident_number: string }>("/api/compliance/incidents", {
          ...payload, vehicle_id: form.vehicle_id || null, driver_id: form.driver_id || null, shipment_id: form.shipment_id || null,
        });
        toast.success(t("Problem reported"), { description: created.incident_number });
      }
      onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : t(incident ? "Update failed" : "Could not report problem")); }
    finally { setSaving(false); }
  }

  // Opens as its own page (like New booking), with a Back button.
  return <div className="space-y-6">
    <header className="flex items-center gap-3">
      <button type="button" onClick={onClose} disabled={saving} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5] disabled:opacity-50">
        <ArrowLeft size={17} className="rtl:rotate-180" />
      </button>
      <div>
        <h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{t(incident ? "Edit problem" : "Report a problem")}</h2>
        <p className="mt-1 text-sm text-[#789088]">{incident?.incident_number ?? t("Enter an accident, breakdown, challan or goods damage.")}</p>
      </div>
    </header>
    <Card className="mx-auto w-full max-w-5xl overflow-hidden border-[#dce8e3]">
        <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7">
          <CustomSelect required label={t("Type of problem")} placeholder={t("Select what happened")} value={form.incident_type} onValueChange={(incident_type) => setForm({ ...form, incident_type })} options={labelOptions("incidentType", TYPES).map((o) => ({ ...o, label: t(o.label) }))} />
          <CustomSelect required label={t("How serious")} placeholder={t("Select how serious it is")} value={form.severity} onValueChange={(severity) => setForm({ ...form, severity })} options={labelOptions("severity", SEVERITIES).map((o) => ({ ...o, label: t(o.label) }))} />
          {incident ? (
            <CustomSelect label={t("Status")} value={form.status} onValueChange={(status) => setForm({ ...form, status: status as Incident["status"] })} options={labelOptions("incidentStatus", ["open", "investigating", "resolved"]).map((o) => ({ ...o, label: t(o.label) }))} />
          ) : <>
          <CustomSelect label={t("Vehicle")} value={form.vehicle_id} onValueChange={(vehicle_id) => setForm({ ...form, vehicle_id })} options={[{ value: "", label: t("No vehicle") }, ...vehicles.map((o) => ({ value: o.id, label: o.label }))]} />
          <CustomSelect label={t("Driver")} value={form.driver_id} onValueChange={(driver_id) => setForm({ ...form, driver_id })} options={[{ value: "", label: t("No driver") }, ...drivers.map((o) => ({ value: o.id, label: o.label }))]} />
          <CustomSelect label={t("Shipment")} containerClassName="sm:col-span-2" value={form.shipment_id} onValueChange={(shipment_id) => setForm({ ...form, shipment_id })} options={[{ value: "", label: t("No shipment") }, ...shipments.map((o) => ({ value: o.id, label: o.label }))]} />
          </>}
          <FloatingInput required type="datetime-local" label={t("When did it happen?")} value={form.occurred_at} onChange={(e) => setForm({ ...form, occurred_at: e.target.value })} />
          <FloatingInput type="number" min="0" step="1" label={t("Cost (PKR)")} placeholder={t("e.g. 15000 (repair, fine or loss)")} value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
          <FloatingInput label={t("Location")} placeholder={t("e.g. M-2 Motorway near Kallar Kahar")} containerClassName="sm:col-span-2" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <FloatingTextarea required label={t("What happened?")} placeholder={t("e.g. Front tyre burst, truck stopped on shoulder, no injuries")} containerClassName="sm:col-span-2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-4 sm:col-span-2">
            <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>{t("Cancel")}</Button>
            <button type="submit" disabled={saving || form.description.trim().length < 5} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-5 text-sm font-black text-white transition hover:bg-[#db5729] disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t(incident ? "Save changes" : "Report a problem")}</button>
          </div>
        </form>
    </Card>
  </div>;
}
