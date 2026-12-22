"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { AlertTriangle, ArrowLeft, Banknote, Camera, Clock3, Copy, Eye, FileText, IdCard, Mail, Phone, Fuel, MapPin, Route, BadgeCheck, CalendarClock, Gauge, Info, Satellite, ScanLine, ScrollText, ShieldCheck, Smartphone, Ban, BookOpenText, Building2, Check, CircleCheck, Database, Pencil, Plus, Printer, RefreshCw, Search, Send, Trash2, Truck, UploadCloud, UserRound, WalletCards, Wrench, X } from "lucide-react";
import { rupeesInWords } from "@/lib/amount-words";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirm-toast";
import { archivedToast } from "@/lib/archive-toast";
import { api, crmApi, type CRMResource } from "@/lib/api-client";
import { Badge, Card } from "@/components/ui/primitives";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import type { Paged } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { DocumentDialog } from "@/components/print/document-dialog";
import { useUrlSync } from "@/lib/url-state";
import { PageSkeleton } from "@/components/ui/app-loader";
import { label, type LabelKind } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";
import type { Vars } from "@/lib/i18n";
import { ClientStatement } from "./client-statement";
import { InvoicePayments, type PaymentSummary } from "./invoice-payments";
import { ActivityHistory } from "./activity-history";
import { GpsDevicePanel } from "./gps-device-panel";
import { DriverCardPrintSheet, DriverIdCard, type DriverCardData } from "./driver-id-card";
import { DriverAvatar, DriverPhotoField, driverPhotoUrl, PhotoCropDialog, photoProblem, type PhotoChange } from "./driver-photo-field";
import type { TrackerCatalog, TrackerModel } from "@/lib/gps/catalog";

type Translate = (text: string, vars?: Vars) => string;
const receivedAmountHint = (total: number, amount: string, t: Translate) => {
  const left = round2(total - Number(amount));
  return Number(amount) > 0 && left > 0 ? t("Part payment: {left} will still be left", { left: money(left) }) : t("Full payment");
};

type RecordRow = Record<string, string | number | boolean | null> & { id: string };
type Field = {
  key: string; label: string; example?: string;
  /** "json": a list kept as JSON text in the form (e.g. tyres on a job card) */
  type?: "text" | "number" | "date" | "email" | "select" | "vehicle" | "boolean" | "json";
  required?: boolean; options?: string[]; hidden?: boolean; wide?: boolean;
  /** made by the server: not shown when adding, read-only when editing */
  auto?: boolean;
  /** filled in automatically, cannot be typed */
  readOnly?: boolean;
  /** label kind used to show the option codes in words */
  labelKind?: LabelKind;
};
type ResourceConfig = {
  title: string; description: string; singular: string; icon: typeof Truck; search: string;
  statusFilter?: { label: string; options: string[] };
  /** label kind used to show status codes in words */
  statusKind?: LabelKind;
  /** optional printable document for a row */
  printKind?: "invoice";
  fields: Field[];
  /** labels stay English here and are translated when shown; `format` gets `t` for any words it prints */
  columns: { key: string; label: string; format?: (row: RecordRow, t: Translate) => React.ReactNode; /** e.g. "w-[28%]" */ width?: string }[];
};
type VehicleOption = { id: string; registration_number: string; make: string; model: string; odometer_km: number };
type ClientOption = { id: string; code: string; name: string; payment_terms_days: number; active: boolean };
type BillableShipment = {
  id: string; shipment_number: string; consignment_number: string; origin_city: string; destination_city: string; cargo_description: string;
  cargo_weight_tons: number; freight_amount: number; delivered_at: string | null; created_at: string; selected: boolean;
};

/** Shows a DB code in words (labels.ts); codes with no kind are just tidied up. */
const codeText = (kind: LabelKind | undefined, value: string) => (kind ? label(kind, value) : value.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase()));
const statusBadge = (value: unknown, kind: LabelKind | undefined, t: Translate) => {
  const text = String(value ?? "");
  const tone = ["available", "paid", "completed", "active", "true"].includes(text) ? "success"
    : ["maintenance", "overdue", "high", "pending", "off_duty"].includes(text) ? "warning"
    : ["critical", "suspended", "void", "cancelled", "offline", "false"].includes(text) ? "danger" : "info";
  return <Badge tone={tone}>{t(codeText(kind, text))}</Badge>;
};
const money = (value: unknown) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const day = (value: unknown) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(value).slice(0, 10) + "T00:00:00")) : "—");
const isoToday = (offsetDays = 0) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
/** YYYY-MM-DD plus some days (no time zone shifts). */
const addDays = (iso: string, days: number) => { const [y, m, d] = iso.split("-").map(Number); if (!y || !m || !d) return ""; return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10); };
const round2 = (value: number) => Math.round(value * 100) / 100;
const DEFAULT_TAX_RATE = 16;
const PAGE_SIZE = 50;

const configs: Record<CRMResource, ResourceConfig> = {
  clients: {
    title: "Customer CRM", description: "Customers, contact persons, credit days and unpaid balances.", singular: "client", icon: Building2, search: "Search company, contact, email or code...",
    statusFilter: { label: "All clients", options: ["active", "inactive"] },
    fields: [
      { key: "code", label: "Client code", auto: true }, { key: "name", label: "Company name", required: true, example: "e.g. Indus Valley Textiles", wide: true },
      { key: "contact_name", label: "Contact person", example: "e.g. Ahmed Raza" }, { key: "email", label: "Email", type: "email", example: "e.g. logistics@company.pk" },
      { key: "phone", label: "Phone", example: "e.g. +92 21 3512 4488" }, { key: "credit_limit", label: "Credit limit (PKR)", type: "number", example: "e.g. 5000000" },
      { key: "outstanding", label: "Opening balance - old unpaid (PKR)", type: "number", example: "e.g. 0" }, { key: "payment_terms_days", label: "Credit days", type: "number", example: "e.g. 30" },
      { key: "active", label: "Status", type: "boolean" },
    ],
    columns: [
      { key: "name", label: "Company", width: "w-[30%]", format: (r) => <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{String(r.name ?? "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("")}</span><div className="min-w-0"><p className="truncate font-semibold text-slate-900">{String(r.name ?? "")}</p><p className="truncate font-mono text-[11px] font-medium text-slate-400">{String(r.code ?? "")}</p></div></div> },
      { key: "contact_name", label: "Contact", width: "w-[20%]", format: (r) => <div className="min-w-0"><p className="truncate text-slate-800">{String(r.contact_name ?? "—")}</p><p className="truncate text-[11px] font-medium text-slate-400">{String(r.phone ?? "")}</p></div> },
      { key: "payment_terms_days", label: "Credit", width: "w-[15%]", format: (r, t) => <div><p className="text-slate-800">{t("{count} days", { count: String(r.payment_terms_days ?? 0) })}</p><p className="text-[11px] font-medium text-slate-400">{t("limit {amount}", { amount: money(r.credit_limit) })}</p></div> },
      { key: "balance_due", label: "Balance due", width: "w-[20%]", format: (r, t) => { const due = Number(r.balance_due ?? r.outstanding ?? 0); const limit = Number(r.credit_limit ?? 0); const pct = limit > 0 ? Math.min(100, Math.round((due / limit) * 100)) : null; return <div className="min-w-0" title={t("Opening balance + unpaid invoices")}><p className={cn("font-bold tabular-nums", due > 0 ? "text-slate-900" : "text-emerald-700")}>{money(due)}</p>{pct !== null && <div className="mt-1 flex items-center gap-2"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><span className={cn("block h-full rounded-full", pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${pct}%` }} /></span><span className={cn("text-[10px] font-semibold", pct >= 100 ? "text-rose-600" : "text-slate-400")}>{pct}%</span></div>}</div>; } },
      { key: "active", label: "Status", width: "w-[10%]", format: (r, t) => <Badge tone={r.active === false ? "danger" : "success"}>{r.active === false ? t("Inactive") : t("Active")}</Badge> },
    ],
  },
  drivers: {
    title: "Drivers", description: "Licence, who is free, safety score and driving hours.", singular: "driver", icon: UserRound, search: "Search driver, staff code, phone or licence...",
    statusFilter: { label: "All statuses", options: ["available", "driving", "off_duty", "suspended"] }, statusKind: "driver",
    fields: [
      { key: "employee_code", label: "Staff code", auto: true }, { key: "name", label: "Full name", required: true, example: "e.g. Muhammad Tariq", wide: true },
      { key: "phone", label: "Phone", required: true, example: "e.g. +92 300 451 7822" }, { key: "cnic", label: "CNIC", example: "e.g. 42101-1234567-1" },
      { key: "license_number", label: "License number", required: true, example: "e.g. HTV-778812" }, { key: "license_type", label: "License type", example: "e.g. HTV" },
      { key: "license_expires_on", label: "License expiry", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["available", "driving", "off_duty", "suspended"], labelKind: "driver", example: "Select status" },
    ],
    columns: [{ key: "employee_code", label: "ID" }, { key: "name", label: "Driver", format: (r) => <span className="flex min-w-0 items-center gap-2.5"><DriverAvatar id={String(r.id)} version={r.photo_version} name={String(r.name ?? "")} className="size-8 rounded-lg text-[11px]" /><span className="truncate font-semibold text-slate-900">{String(r.name ?? "")}</span></span> }, { key: "phone", label: "Phone" }, { key: "license_number", label: "License" }, { key: "license_expires_on", label: "Licence expiry", format: (r) => <span className={cn(r.license_expires_on && String(r.license_expires_on) < isoToday() && "font-semibold text-rose-600")}>{day(r.license_expires_on)}</span> }, { key: "safety_score", label: "Safety", format: (r) => <strong className="text-emerald-700">{r.safety_score}/100</strong> }, { key: "current_hours", label: "Hours today", format: (r) => `${r.current_hours}h` }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "driver", t) }],
  },
  vehicles: {
    title: "Vehicles", description: "All trucks: capacity, fuel, location and service dates.", singular: "vehicle", icon: Truck, search: "Search truck no., brand, model or location...",
    statusFilter: { label: "All statuses", options: ["available", "on_route", "maintenance", "offline"] }, statusKind: "vehicle",
    fields: [
      { key: "registration_number", label: "Vehicle no.", required: true, example: "e.g. LES-4419" }, { key: "make", label: "Brand", required: true, example: "e.g. Hino" },
      { key: "model", label: "Model", required: true, example: "e.g. 500 FM" }, { key: "vehicle_type", label: "Vehicle type", required: true, example: "e.g. 40ft Container" },
      { key: "capacity_tons", label: "Capacity (tons)", type: "number", required: true, example: "e.g. 28" }, { key: "status", label: "Status", type: "select", options: ["available", "on_route", "maintenance", "offline"], labelKind: "vehicle", example: "Select status" },
      { key: "next_service_on", label: "Next service", type: "date" },
      { key: "insurance_expires_on", label: "Insurance expiry", type: "date" }, { key: "fitness_expires_on", label: "Fitness expiry", type: "date" },
    ],
    columns: [{ key: "registration_number", label: "Vehicle no." }, { key: "make", label: "Brand / model", format: (r) => <div><strong>{r.make}</strong> <span className="text-(--fp-tx-8aa098)">{r.model}</span></div> }, { key: "vehicle_type", label: "Type" }, { key: "capacity_tons", label: "Capacity", format: (r) => `${r.capacity_tons} t` }, { key: "fuel_level", label: "Fuel", format: (r) => <div className="flex items-center gap-2"><div className="h-1.5 w-14 rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", Number(r.fuel_level) < 25 ? "bg-rose-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${r.fuel_level}%` }} /></div>{Math.round(Number(r.fuel_level))}%</div> }, { key: "current_location", label: "Location" }, { key: "next_service_on", label: "Next service", format: (r) => day(r.next_service_on) }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "vehicle", t) }],
  },
  invoices: {
    title: "Invoices & payments", description: "Make invoices and track customer payments.", singular: "invoice", icon: WalletCards, search: "Search invoice, bilty or client...",
    printKind: "invoice",
    // "overdue" is only a filter: a sent invoice past its due date shows as overdue by itself.
    statusFilter: { label: "All statuses", options: ["draft", "sent", "partial", "overdue", "paid", "void"] }, statusKind: "invoice",
    fields: [], // invoices use their own form (InvoiceForm) with many bilties
    columns: [{ key: "invoice_number", label: "Invoice" }, { key: "bilty_numbers", label: "Bilties", format: (r, t) => <span title={String(r.bilty_numbers ?? "")}>{Number(r.bilty_count) > 1 ? `${t("{count} bilties", { count: String(r.bilty_count) })} · ` : ""}{String(r.bilty_numbers ?? r.shipment_number ?? "—")}</span> }, { key: "client_name", label: "Client" }, { key: "total_amount", label: "Total", format: (r) => <strong>{money(r.total_amount)}</strong> }, { key: "balance", label: "Left to pay", format: (r) => (["draft", "void", "paid"].includes(String(r.status)) || Number(r.balance ?? 0) <= 0 ? "—" : <span className="font-bold">{money(r.balance)}</span>) }, { key: "issued_on", label: "Date", format: (r) => day(r.issued_on) }, { key: "due_on", label: "Due", format: (r) => day(r.due_on) }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "invoice", t) }],
  },
  maintenance: {
    title: "Maintenance", description: "Job cards, service dates and costs. A completed job card with a final cost is added to Expenses.", singular: "job card", icon: Wrench, search: "Search job card, work, priority or truck...",
    statusFilter: { label: "All statuses", options: ["scheduled", "in_progress", "completed", "cancelled"] }, statusKind: "maintenance",
    fields: [
      { key: "vehicle_id", label: "Vehicle", type: "vehicle", required: true, example: "Select the truck to service" }, { key: "work_order_number", label: "Job card no.", readOnly: true },
      { key: "title", label: "Work to do", required: true, example: "e.g. Brake pads replacement", wide: true }, { key: "priority", label: "Priority", type: "select", options: ["normal", "high", "critical"], labelKind: "priority", example: "How urgent?" },
      { key: "status", label: "Status", type: "select", options: ["scheduled", "in_progress", "completed", "cancelled"], labelKind: "maintenance", example: "Select job card status" }, { key: "scheduled_on", label: "Service date", type: "date", required: true },
      { key: "completed_on", label: "Completed date", type: "date" }, { key: "estimated_cost", label: "Expected cost (PKR)", type: "number", example: "e.g. 45000" },
      { key: "actual_cost", label: "Final cost (PKR)", type: "number", example: "e.g. 47250" }, { key: "odometer_km", label: "Km reading at service", type: "number", example: "e.g. 184000" },
      { key: "notes", label: "Notes", example: "e.g. Replace front pads, check rotors", wide: true },
      { key: "category", label: "Type of work", type: "select", options: ["oil_service", "tyres", "brakes", "engine", "electrical", "suspension", "body", "inspection", "other"], example: "What kind of work?" },
      { key: "workshop", label: "Workshop / garage", example: "e.g. In-house workshop, Ali Motors" },
      { key: "mechanic", label: "Mechanic", example: "e.g. Ustad Rafiq" },
      { key: "parts_cost", label: "Parts cost (PKR)", type: "number", example: "e.g. 30000" },
      { key: "labor_cost", label: "Labour cost (PKR)", type: "number", example: "e.g. 8000" },
      { key: "tyres", label: "Tyres", type: "json", hidden: true },
    ],
    columns: [{ key: "work_order_number", label: "Job card" }, { key: "registration_number", label: "Vehicle" }, { key: "title", label: "Service" }, { key: "priority", label: "Priority", format: (r, t) => statusBadge(r.priority, "priority", t) }, { key: "scheduled_on", label: "Service date", format: (r) => day(r.scheduled_on) }, { key: "estimated_cost", label: "Expected", format: (r) => money(r.estimated_cost) }, { key: "actual_cost", label: "Final", format: (r) => (r.actual_cost == null ? "—" : money(r.actual_cost)) }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "maintenance", t) }],
  },
};

/** Reads ?q= / ?status= so links from search and notifications open pre-filtered.
 *  `listHeader`: optional title / description override, extra buttons, and hiding "Add …" on the list page. */
export function CRMResourcePage({ resource, listHeader }: { resource: CRMResource; listHeader?: ListHeader }) {
  return <Suspense fallback={null}><FromUrl resource={resource} listHeader={listHeader} /></Suspense>;
}
type ListHeader = { title?: string; description?: string; actions?: ReactNode; hideCreate?: boolean };
function FromUrl({ resource, listHeader }: { resource: CRMResource; listHeader?: ListHeader }) {
  const params = useSearchParams();
  // Keyed on the filters only: view / edit params change while the page is open and must not remount it.
  return <CRMResourceView key={`${params.get("q") ?? ""}|${params.get("status") ?? ""}`} resource={resource} listHeader={listHeader} initialQuery={params.get("q") ?? ""} initialStatus={params.get("status") ?? ""}
    restore={{ view: params.get("view"), edit: params.get("edit"), create: params.get("new") === "1", print: params.get("print"), statement: params.get("statement"), pay: params.get("pay") }} />;
}

/** Sub-page params kept in the URL so a refresh reopens the same view. */
type CRMRestore = { view: string | null; edit: string | null; create: boolean; print: string | null; statement: string | null; pay: string | null };

function CRMResourceView({ resource, listHeader, initialQuery, initialStatus, restore }: { resource: CRMResource; listHeader?: ListHeader; initialQuery: string; initialStatus: string; restore: CRMRestore }) {
  const t = useT();
  const config = configs[resource]; const Icon = config.icon;
  const isInvoices = resource === "invoices";
  const isVehicles = resource === "vehicles";
  const item = t(config.singular);
  const [rows, setRows] = useState<RecordRow[]>([]); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(initialQuery); const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(true); const [loadingMore, setLoadingMore] = useState(false); const [ready, setReady] = useState(false); const [saving, setSaving] = useState(false);
  const loadingMoreRef = useRef(false); const requestRef = useRef(0);
  /** Photo picked in the driver form; saved right after the driver record. */
  const driverPhoto = useRef<PhotoChange>(null);
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [viewing, setViewing] = useState<RecordRow | null>(null); const [creating, setCreating] = useState(false); const [paying, setPaying] = useState<RecordRow | null>(null);
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [invoiceDefaults, setInvoiceDefaults] = useState({ invoice_number: "", issued_on: "" });
  const [printId, setPrintId] = useState<string | null>(restore.print);
  const [activityVersion, setActivityVersion] = useState(0);
  const [statementFor, setStatementFor] = useState<RecordRow | null>(null);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [gpsBrand, setGpsBrand] = useState(""); const [gpsModel, setGpsModel] = useState(""); const [gpsImei, setGpsImei] = useState("");
  const [trackerModels, setTrackerModels] = useState<TrackerModel[]>([]);
  // While a record from the URL is still loading, keep its param so the address bar does not flicker.
  const [restoring, setRestoring] = useState(Boolean(restore.view || restore.edit || restore.statement || restore.pay));
  useUrlSync({
    view: viewing?.id ?? (restoring ? restore.view : null),
    edit: editing?.id ?? (restoring ? restore.edit : null),
    new: creating && "1",
    print: printId,
    statement: statementFor?.id ?? (restoring ? restore.statement : null),
    pay: paying?.id ?? (restoring ? restore.pay : null),
  });

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    loadingMoreRef.current = false; setLoadingMore(false);
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1", pageSize: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      if (status) params.set("status", status);
      const result = await api.get<Paged<RecordRow>>(`/api/crm/${resource}?${params}`);
      if (requestRef.current === requestId) { setRows(result.rows); setTotal(result.total); }
    } catch (error) {
      if (requestRef.current === requestId) toast.error(error instanceof Error ? error.message : t("Could not load data"));
    } finally {
      if (requestRef.current === requestId) { setLoading(false); setReady(true); }
    }
  }, [query, status, resource, t]);
  useEffect(() => { const timer = setTimeout(load, 220); return () => clearTimeout(timer); }, [load]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMoreRef.current || rows.length >= total) return;
    const requestId = requestRef.current;
    const page = Math.floor(rows.length / PAGE_SIZE) + 1;
    loadingMoreRef.current = true; setLoadingMore(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      if (status) params.set("status", status);
      const result = await api.get<Paged<RecordRow>>(`/api/crm/${resource}?${params}`);
      if (requestRef.current === requestId) { setRows((current) => [...current, ...result.rows]); setTotal(result.total); }
    } catch (error) {
      if (requestRef.current === requestId) toast.error(error instanceof Error ? error.message : t("Could not load more data"));
    } finally {
      if (requestRef.current === requestId) { loadingMoreRef.current = false; setLoadingMore(false); }
    }
  }, [loading, rows.length, total, query, status, resource, t]);

  async function loadReferences() {
    try {
      if (config.fields.some((f) => f.type === "vehicle")) setVehicles(await crmApi.list<VehicleOption>("vehicles"));
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load options")); }
  }

  function showCreate() {
    driverPhoto.current = null;
    setEditing(null);
    setViewing(null);
    setCreating(true);
    setGpsBrand(""); setGpsModel(""); setGpsImei("");
    const blank: Record<string, string | number> = Object.fromEntries(config.fields.map((field) => [field.key, field.type === "boolean" ? "true" : ""]));
    const stamp = `${Date.now()}`.slice(-5);
    if (isInvoices) setInvoiceDefaults({ invoice_number: `INV-${new Date().getFullYear()}-${stamp}`, issued_on: isoToday() });
    if (resource === "maintenance") Object.assign(blank, { work_order_number: `WO-${stamp}` });
    setForm(blank); loadReferences();
  }
  function showEdit(row: RecordRow) {
    driverPhoto.current = null;
    setEditing(row);
    setViewing(null);
    setCreating(false);
    setForm(Object.fromEntries(config.fields.map((field) => { const value = row[field.key]; return [field.key, typeof value === "boolean" ? String(value) : field.type === "json" ? (value ? JSON.stringify(value) : "") : field.type === "date" && value ? String(value).slice(0, 10) : value ?? ""]; })));
    loadReferences();
  }
  function showView(row: RecordRow) {
    setEditing(null);
    setCreating(false);
    setViewing(row);
  }
  // Reopen the sub-page the URL points to (after a refresh or from a shared link).
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (restore.create) { showCreate(); return; }
      const id = restore.edit ?? restore.view ?? restore.pay ?? restore.statement;
      if (!id) return;
      try {
        const row = await api.get<RecordRow>(`/api/crm/${resource}/${id}`);
        if (restore.edit) showEdit(row);
        else if (restore.view) showView(row);
        else if (restore.pay) setPaying(row);
        else if (restore.statement) setStatementFor(row);
      } catch { /* deleted or no access: stay on the list */ }
      finally { setRestoring(false); }
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once with the params the page opened with
  }, []);
  function closePage() {
    driverPhoto.current = null;
    setEditing(null);
    setViewing(null);
    setCreating(false);
    setPaying(null);
  }
  function markFiltersLoading() {
    requestRef.current += 1;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
  }
  function pickVehicle(id: string) {
    const vehicle = vehicles.find((v) => v.id === id);
    setForm({ ...form, vehicle_id: id, odometer_km: form.odometer_km || (vehicle ? vehicle.odometer_km : "") });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault(); setSaving(true);
    // Empty fields are left out on create so the server's defaults apply; on edit they clear optional values.
    const entries: [string, unknown][] = [];
    for (const field of config.fields) {
      const raw = form[field.key];
      if (field.auto && !editing) continue; // the server makes the code
      if (raw === "" || raw === undefined) { if (editing && !field.required && !field.auto) entries.push([field.key, null]); continue; }
      if (field.type === "json") {
        const list = JSON.parse(String(raw)) as unknown[];
        if (list.length || editing) entries.push([field.key, list.length ? list : null]);
        continue;
      }
      entries.push([field.key, field.type === "number" ? Number(raw) : field.type === "boolean" ? raw === "true" : raw]);
    }
    const payload = Object.fromEntries(entries);
    try {
      if (isVehicles && !editing && (gpsBrand || gpsModel || gpsImei) && (!gpsBrand || !gpsModel || !/^[A-Za-z0-9_-]{8,32}$/.test(gpsImei))) throw new Error("Complete tracker brand, model and device identifier, or leave all three blank");
      let savedId = editing?.id;
      if (editing) await crmApi.update(resource, editing.id, payload);
      else {
        const saved = await crmApi.create<RecordRow>(resource, payload);
        savedId = saved.id;
        if (isVehicles && gpsBrand && gpsModel && gpsImei) {
          try { await api.post("/api/gps/devices", { vehicle_id: saved.id, brand: gpsBrand, model: gpsModel, imei: gpsImei }); }
          catch (gpsError) { setViewing(saved); setCreating(false); toast.error(`Vehicle saved, but GPS registration failed: ${gpsError instanceof Error ? gpsError.message : "unknown error"}. Retry below.`); load(); return; }
        }
      }
      const photo = resource === "drivers" ? driverPhoto.current : null;
      if (photo && savedId) {
        try {
          if (photo === "remove") await api.delete(`/api/crm/drivers/${savedId}/photo`);
          else await api.putFile(`/api/crm/drivers/${savedId}/photo`, photo.blob);
          driverPhoto.current = null;
        } catch (photoError) {
          toast.error(t("{item} saved, but the photo was not: {reason}", { item, reason: photoError instanceof Error ? photoError.message : t("unknown error") }));
        }
      }
      toast.success(editing ? t("{item} updated", { item }) : t("{item} created", { item })); closePage(); load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Save failed")); }
    finally { setSaving(false); }
  }
  async function remove(row: RecordRow) {
    if (!(await confirmToast(t("Delete this {item}?", { item }), { danger: true, description: t("It moves to the archive. You can restore it for 30 days."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return false;
    try { const result = await crmApi.remove(resource, row.id); archivedToast(t("{item} deleted", { item }), result?.archive_id, load); load(); return true; }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); return false; }
  }
  /** One-click invoice actions: Mark sent, Mark paid, Cancel invoice. */
  async function setInvoiceStatus(row: RecordRow, next: "sent" | "paid" | "void") {
    if (next === "paid") {
      setEditing(null);
      setViewing(null);
      setCreating(false);
      setPaying(row);
      return;
    }
    const number = String(row.invoice_number);
    const question = next === "sent" ? t("Mark invoice {number} as sent?", { number }) : t("Cancel invoice {number}?", { number });
    const description = next === "sent" ? t("Do this after you give or send the invoice to the customer.")
      : t("The invoice stays in the list as Cancelled and its bilties can be billed again. This cannot be undone.");
    const ok = await confirmToast(question, { danger: next === "void", description, confirmLabel: next === "void" ? t("Cancel invoice") : t("Yes"), cancelLabel: next === "void" ? t("Keep it") : t("No") });
    if (!ok) return;
    try {
      await crmApi.update("invoices", row.id, { status: next });
      toast.success(next === "sent" ? t("Invoice marked as sent") : t("Invoice cancelled"));
      if (viewing?.id === row.id) { setViewing({ ...viewing, status: next }); setActivityVersion((value) => value + 1); }
      load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not update the invoice")); }
  }

  const actionButton = "grid size-8 place-items-center rounded-lg text-(--fp-tx-5f7e75) hover:bg-(--fp-bg-e9f5f1) hover:text-(--fp-tx-0f5448)";
  const textButton = "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-(--fp-ln-dce8e3) px-2 text-[11px] font-semibold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-e9f5f1)";
  function rowActions(row: RecordRow) {
    const invoiceStatus = String(row.status ?? "");
    const canEdit = !isInvoices || invoiceStatus !== "void";
    // Sent / paid invoices are never deleted: cancel them instead.
    const canDelete = !isInvoices || ["draft", "void"].includes(invoiceStatus);
    return <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex flex-nowrap items-center justify-end gap-1">
      {isInvoices && invoiceStatus === "draft" && <button type="button" onClick={() => setInvoiceStatus(row, "sent")} className={textButton} title={t("Mark as sent to customer")}><Send size={13} />{t("Mark sent")}</button>}
      {isInvoices && ["sent", "overdue", "partial"].includes(invoiceStatus) && <button type="button" onClick={() => setInvoiceStatus(row, "paid")} className={cn(textButton, "border-emerald-200 text-emerald-700 hover:bg-emerald-50")} title={t("Record money received (full or part)")}><CircleCheck size={13} />{t("Receive payment")}</button>}
      {resource === "clients" && <button type="button" onClick={() => setStatementFor(row)} aria-label={t("Statement (khata)")} title={t("Statement (khata)")} className={actionButton}><BookOpenText size={15} /></button>}
      {config.printKind && <button type="button" onClick={() => setPrintId(row.id)} aria-label={t("View / print")} title={t("View / print / save as PDF")} className={actionButton}><Printer size={15} /></button>}
      {canEdit && <button type="button" aria-label={t("Edit")} title={t("Edit")} onClick={() => showEdit(row)} className={actionButton}><Pencil size={15} /></button>}
      {isInvoices && invoiceStatus !== "void" && <button type="button" aria-label={t("Cancel invoice")} title={t("Cancel invoice")} onClick={() => setInvoiceStatus(row, "void")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-9aa9a5) hover:bg-rose-50 hover:text-rose-600"><Ban size={15} /></button>}
      {canDelete && <button type="button" aria-label={t("Delete")} title={t("Delete")} onClick={() => remove(row)} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-9aa9a5) hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>}
    </div>;
  }

  if (!ready) return <PageSkeleton message={t("Loading")} stats={0} />;
  if (printId && config.printKind) {
    return <DocumentDialog key={printId} kind={config.printKind} id={printId} presentation="page" onClose={() => setPrintId(null)} />;
  }
  if (statementFor) {
    return <ClientStatement key={statementFor.id} clientId={statementFor.id} clientName={`${String(statementFor.name ?? "")} (${String(statementFor.code ?? "")})`} onBack={() => setStatementFor(null)} />;
  }
  if (paying) {
    return <div className="space-y-6">
      <header className="flex items-center gap-3">
        <button type="button" onClick={() => setPaying(null)} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)">
          <ArrowLeft size={17} className="rtl:rotate-180" />
        </button>
        <div>
          <h2 className="text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{t("Receive payment")}</h2>
          <p className="mt-1 text-sm text-(--fp-tx-789088)">{t("{invoice} · {amount}", { invoice: String(paying.invoice_number), amount: money(paying.total_amount) })}</p>
        </div>
      </header>
      <InvoicePaymentForm
        invoice={paying}
        onCancel={() => setPaying(null)}
        onSaved={() => { setPaying(null); load(); }}
      />
    </div>;
  }
  if (viewing || editing || creating) {
    const pageTitle = viewing ? t("View {item}", { item }) : editing ? t("Edit {item}", { item }) : t("Add {item}", { item });
    const pageDescription = viewing
      ? String(viewing[config.columns[0]?.key] ?? "")
      : isInvoices ? t("Pick the customer, then tick the bilties to bill.") : t("Fields marked required must be filled.");
    return <div className="space-y-6">
      <header className="flex items-center gap-3">
        <button type="button" onClick={closePage} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)">
          <ArrowLeft size={17} className="rtl:rotate-180" />
        </button>
        <div>
          <h2 className="text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{pageTitle}</h2>
          <p className="mt-1 text-sm text-(--fp-tx-789088)">{pageDescription || t(config.description)}</p>
        </div>
      </header>
      {isInvoices && !viewing ? <InvoiceForm
        key={editing?.id ?? `new-${invoiceDefaults.invoice_number}`}
        editing={editing}
        defaults={invoiceDefaults}
        onCancel={closePage}
        onSaved={() => { closePage(); load(); }}
      />
      : isInvoices && viewing ? <InvoiceView row={viewing} activityVersion={activityVersion} onPrint={() => setPrintId(viewing.id)} onEdit={() => showEdit(viewing)}
          onDelete={() => remove(viewing).then((deleted) => { if (deleted) closePage(); })} onStatus={(next) => setInvoiceStatus(viewing, next)}
          onPaymentsChanged={(summary) => { setViewing(withPayment(viewing, summary)); setActivityVersion((value) => value + 1); load(); }} />
      : resource === "maintenance" && viewing ? <MaintenanceView row={viewing} item={item} onEdit={() => showEdit(viewing)} onChanged={(next) => { setViewing(next); load(); }} onDelete={() => remove(viewing).then((deleted) => { if (deleted) closePage(); })} />
      : resource === "maintenance" ? <MaintenanceForm fields={config.fields} form={form} setForm={setForm} editing={Boolean(editing)} saving={saving} item={item} vehicles={vehicles} onPickVehicle={pickVehicle} onSubmit={save} onCancel={closePage} />
      : resource === "clients" && viewing ? <ClientView row={viewing} item={item} onEdit={() => showEdit(viewing)} onStatement={() => setStatementFor(viewing)} onDelete={() => remove(viewing).then((deleted) => { if (deleted) closePage(); })} />
      : resource === "clients" ? <ClientForm fields={config.fields} form={form} setForm={setForm} editing={Boolean(editing)} saving={saving} item={item} onSubmit={save} onCancel={closePage} />
      : resource === "drivers" && viewing ? <DriverView row={viewing} item={item} onEdit={() => showEdit(viewing)} onDelete={() => remove(viewing).then((deleted) => { if (deleted) closePage(); })} />
      : resource === "drivers" ? <DriverForm key={editing ? String(editing.id) : "new"} fields={config.fields} form={form} setForm={setForm} editing={Boolean(editing)} saving={saving} item={item} onSubmit={save} onCancel={closePage}
          photo={editing ? driverPhotoUrl(String(editing.id), editing.photo_version) : null} onPhoto={(change) => { driverPhoto.current = change; }} />
      : isVehicles && viewing ? <VehicleView row={viewing} item={item} onEdit={() => showEdit(viewing)} onDelete={() => remove(viewing).then((deleted) => { if (deleted) closePage(); })} />
      : isVehicles ? <VehicleForm
        fields={config.fields} form={form} setForm={setForm} editing={Boolean(editing)} saving={saving} item={item}
        onSubmit={save} onCancel={closePage}
        gps={{ brand: gpsBrand, model: gpsModel, imei: gpsImei, setBrand: setGpsBrand, setModel: setGpsModel, setImei: setGpsImei, models: trackerModels }}
        loadCatalog={() => { if (!trackerModels.length) api.get<TrackerCatalog>("/api/gps/catalog").then((result) => setTrackerModels(result.models)).catch((error) => toast.error(error instanceof Error ? error.message : "Could not load GPS models")); }}
      /> : <Card className="mx-auto w-full max-w-5xl overflow-hidden border-(--fp-ln-dce8e3)">
        {viewing ?<div className="p-5 sm:p-7">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {config.columns.map((column) => (
              <div key={column.key} className="min-w-0 rounded-xl border border-(--fp-ln-e6eeeb) bg-(--fp-bg-f8fbfa) p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(column.label)}</p>
                <div className="mt-2 break-words text-sm font-bold text-(--fp-tx-31584f)">{column.format ? column.format(viewing, t) : String(viewing[column.key] ?? "—")}</div>
              </div>
            ))}
          </div>
          {isVehicles && <GpsDevicePanel vehicleId={viewing.id} registration={String(viewing.registration_number)} />}
          {isInvoices && String(viewing.status) !== "draft" && <InvoicePayments key={viewing.id} invoiceId={viewing.id} total={Number(viewing.total_amount)} onChanged={(summary) => { setViewing(withPayment(viewing, summary)); setActivityVersion((value) => value + 1); load(); }} />}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-(--fp-ln-edf2ef) pt-5">
            {isInvoices && ["sent", "overdue", "partial"].includes(String(viewing.status)) && <button type="button" onClick={() => setInvoiceStatus(viewing, "paid")} className="inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"><CircleCheck size={15} />{t("Receive payment")}</button>}
            {config.printKind && <button type="button" onClick={() => setPrintId(viewing.id)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)"><Printer size={15} />{t("View / print")}</button>}
            {(!isInvoices || String(viewing.status) !== "void") && <button type="button" onClick={() => showEdit(viewing)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white hover:bg-(--fp-bg-0b4239)"><Pencil size={15} />{t("Edit {item}", { item })}</button>}
          </div>
          {isInvoices && <div className="mt-5"><ActivityHistory key={`${viewing.id}-${activityVersion}`} entity="invoice" id={viewing.id} /></div>}
        </div>
        : <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7">
          {config.fields.filter((field) => !field.hidden && !(field.auto && !editing)).map((field) => <div key={field.key} className={cn(field.wide && "sm:col-span-2")}>
            {field.type === "select" ? <CustomSelect required={field.required} label={t(field.label)} placeholder={field.example && t(field.example)} value={String(form[field.key] ?? "")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={(field.options ?? []).map((option) => ({ value: option, label: t(codeText(field.labelKind, option)) }))} />
            : field.type === "boolean" ? <CustomSelect label={t(field.label)} value={String(form[field.key] ?? "true")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={[{ value: "true", label: t("Active") }, { value: "false", label: t("Inactive") }]} />
            : field.type === "vehicle" ? <CustomSelect required={field.required} label={t(field.label)} placeholder={field.example && t(field.example)} value={String(form[field.key] ?? "")} onValueChange={pickVehicle} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model}` }))} />
            : field.auto || field.readOnly ? <FloatingInput readOnly tabIndex={-1} label={t(field.label)} hint={t("Made automatically")} value={form[field.key] ?? ""} className="cursor-default bg-(--fp-bg-f4f8f6) text-(--fp-tx-54736b)" />
            : <FloatingInput required={field.required} type={field.type ?? "text"} label={t(field.label)} placeholder={field.example && t(field.example)} value={form[field.key] ?? ""} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} />}
          </div>)}
          {!editing && config.fields.some((field) => field.auto) && <p className="text-xs text-(--fp-tx-789088) sm:col-span-2">{t("The {field} is made automatically when you save.", { field: t(config.fields.find((field) => field.auto)?.label ?? "").toLowerCase() })}</p>}
          <div className="flex justify-end gap-2 border-t border-(--fp-ln-edf2ef) pt-5 sm:col-span-2">
            <button type="button" onClick={closePage} className="inline-flex h-11 items-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
            <button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button>
          </div>
        </form>}
      </Card>}
    </div>;
  }

  return <div>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Icon size={21} /></span><div className="min-w-0"><h2 className="text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{t(listHeader?.title ?? config.title)}</h2><p className="mt-1 text-sm text-(--fp-tx-789088)">{t(listHeader?.description ?? config.description)}</p></div></div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {listHeader?.actions}
        {!listHeader?.hideCreate && <button onClick={showCreate} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white hover:bg-(--fp-bg-0b4239)"><Plus size={17} />{t("Add {item}", { item })}</button>}
      </div>
    </div>
    <Card className="overflow-hidden border-(--fp-ln-dce8e3)">
      <div className="flex flex-col gap-2 border-b border-(--fp-ln-edf2ef) p-3 sm:gap-3 sm:p-4 lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          {loading ? <RefreshCw size={17} className="absolute start-3 top-1/2 -translate-y-1/2 animate-spin text-(--fp-tx-0f5448)" /> : <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-8ba099)" />}
          <input value={query} onChange={(e) => { setQuery(e.target.value); markFiltersLoading(); }} placeholder={t(config.search)} className="h-11 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-10 pe-3 text-sm outline-none transition placeholder:text-(--fp-tx-a9bbb5) focus:border-(--fp-ln-66a595) focus:bg-surface focus:ring-4 focus:ring-emerald-50" />
        </label>
        <div className="flex items-center gap-2 sm:gap-3">
          {config.statusFilter && <CustomSelect variant="compact" aria-label={t("Status filter")} value={status} onValueChange={(v) => { setStatus(v); markFiltersLoading(); }} options={[{ value: "", label: t(config.statusFilter.label) }, ...config.statusFilter.options.map((option) => ({ value: option, label: resource === "clients" ? (option === "active" ? t("Active") : t("Inactive")) : t(codeText(config.statusKind, option)) }))]} containerClassName="min-w-0 flex-1 lg:w-auto lg:flex-none" className="h-11 w-full text-sm lg:min-w-[170px]" />}
          <button type="button" onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-11 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) text-(--fp-tx-54736b) transition hover:bg-(--fp-bg-f2f7f5)"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
          <span className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-(--fp-bg-eef7f4) px-3 text-sm font-bold text-(--fp-tx-0f5448)"><Database size={15} />{t("{count} entries", { count: total.toLocaleString() })}</span>
        </div>
      </div>
      <div className="max-h-[65vh] overflow-y-auto overflow-x-hidden" onScroll={(event) => {
        const element = event.currentTarget;
        if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) void loadMore();
      }}>{isVehicles ? <VehicleGrid rows={rows} loading={loading} loadingMore={loadingMore} item={item} onOpen={showView} onEdit={showEdit} onDelete={remove} /> : <>
        <div className="space-y-2 p-3 2xl:hidden">{rows.map((row) => <article key={row.id} tabIndex={0} onClick={() => showView(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showView(row); } }} className="cursor-pointer rounded-xl border border-(--fp-ln-e4ede8) bg-surface p-4 outline-none hover:bg-(--fp-bg-f7faf9) focus-visible:ring-2 focus-visible:ring-(--fp-ln-0f5448)">
          <div className="grid grid-cols-2 gap-3">{config.columns.filter((column, index) => index < 4 || column.key === "status").map((column) => <div key={column.key} className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-(--fp-tx-89a099)">{t(column.label)}</p><div className="mt-1 break-words text-xs font-semibold text-(--fp-tx-31584f)">{column.format ? column.format(row, t) : String(row[column.key] ?? "—")}</div></div>)}</div>
          <div className="mt-3 border-t border-(--fp-ln-edf2ef) pt-3">{rowActions(row)}</div>
        </article>)}
          {!loading && !rows.length && <p className="py-12 text-center text-sm text-(--fp-tx-789088)">{t("Nothing found")}</p>}
          {(loading || loadingMore) && <p className="py-3 text-center text-xs text-(--fp-tx-789088)">{t("Loading")}</p>}
        </div>
        <table className="hidden w-full table-fixed text-start 2xl:table">
        {config.columns.some((column) => column.width) && <colgroup>{config.columns.map((column) => <col key={column.key} className={column.width} />)}<col className="w-[150px]" /></colgroup>}
        <thead className="sticky top-0 z-10"><tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{config.columns.map((column) => <th key={column.key} className="bg-(--fp-bg-f7faf9) px-4 py-3.5 text-start first:ps-5">{t(column.label)}</th>)}<th className="bg-(--fp-bg-f7faf9) px-5 py-3.5 text-end">{t("Actions")}</th></tr></thead>
        <tbody className="divide-y divide-(--fp-ln-edf2ef)">
          {rows.map((row, index) => <motion.tr initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .02, .2) }} key={row.id} tabIndex={0} title={t("View details")} onClick={() => showView(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showView(row); } }} className="cursor-pointer outline-none transition-colors hover:bg-(--fp-bg-f4f9f7) focus-visible:bg-(--fp-bg-eef6f3)">
            {config.columns.map((column) => <td key={column.key} className="overflow-hidden text-ellipsis px-3 py-4 text-[13px] font-semibold text-(--fp-tx-46675e) first:ps-5">{column.format ? column.format(row, t) : String(row[column.key] ?? "—")}</td>)}
            <td className="px-5 py-4">{rowActions(row)}</td>
          </motion.tr>)}
          {loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="py-12 text-center text-sm font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading")}</span></td></tr>}
          {loading && rows.length > 0 && <tr><td colSpan={config.columns.length + 1} className="py-3 text-center text-xs font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Updating results")}</span></td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-(--fp-tx-a8bab5)" /><p className="mt-3 font-bold text-(--fp-tx-54736b)">{t("Nothing found")}</p><p className="mt-1 text-sm text-(--fp-tx-91a49f)">{t("Add a new {item} or change your search.", { item })}</p></td></tr>}
          {loadingMore && <tr><td colSpan={config.columns.length + 1} className="py-3 text-center text-xs font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></td></tr>}
        </tbody>
      </table></>}</div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--fp-ln-edf2ef) px-4 py-3 text-xs text-(--fp-tx-789088)">
        <span>{t("Showing {shown} of {total}", { shown: rows.length.toLocaleString(), total: total.toLocaleString() })}</span>
        {loading || loadingMore ? <span className="inline-flex items-center gap-2 font-semibold"><RefreshCw size={13} className="animate-spin" />{loadingMore ? t("Loading more") : t("Loading")}</span> : rows.length < total ? <span>{t("Scroll to load more")}</span> : <span>{t("All entries loaded")}</span>}
      </div>
    </Card>
  </div>;
}

const VEHICLE_TYPES = ["20ft Container", "40ft Container", "22ft Flatbed", "Mazda", "Shehzore", "Oil tanker", "Reefer"];
const VEHICLE_STATUS_TONE: Record<string, { dot: string; on: string }> = {
  available: { dot: "bg-emerald-500", on: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  on_route: { dot: "bg-sky-500", on: "border-sky-300 bg-sky-50 text-sky-800" },
  maintenance: { dot: "bg-amber-500", on: "border-amber-300 bg-amber-50 text-amber-800" },
  offline: { dot: "bg-slate-400", on: "border-slate-300 bg-slate-100 text-slate-700" },
};
/** Days from today to an ISO date (negative = already passed). */
const daysUntil = (iso: string) => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number); const [ty, tm, td] = isoToday().split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
};
function DueChip({ iso, t }: { iso: string; t: Translate }) {
  const days = daysUntil(iso);
  if (days === null) return <span className="rounded-full bg-(--fp-bg-eef3f1) px-2 py-0.5 text-[10px] font-bold text-(--fp-tx-8aa098)">{t("Not set")}</span>;
  const tone = days < 0 ? "bg-rose-50 text-rose-700" : days <= 30 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700";
  const text = days < 0 ? t("Expired {count}d ago", { count: String(-days) }) : days === 0 ? t("Today") : t("In {count} days", { count: String(days) });
  return <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", tone)}>{text}</span>;
}

function FormSection({ icon: SectionIcon, step, title, hint, children, aside, className }: { icon: typeof Truck; step: number; title: string; hint: string; children: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  return <section className={cn("min-w-0 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 shadow-[0_1px_2px_rgba(16,45,39,.04)] sm:p-6", className)}>
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)">
          <SectionIcon size={18} />
          <span className="absolute -end-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-(--fp-bg-0f5448) text-[10px] font-bold text-white ring-2 ring-surface">{step}</span>
        </span>
        <div><h3 className="text-[15px] font-bold tracking-[-.01em] text-(--fp-tx-102d27)">{title}</h3><p className="mt-0.5 text-xs text-(--fp-tx-789088)">{hint}</p></div>
      </div>
      {aside}
    </div>
    {children}
  </section>;
}

type GpsDraft = { brand: string; model: string; imei: string; setBrand: (v: string) => void; setModel: (v: string) => void; setImei: (v: string) => void; models: TrackerModel[] };

function VehicleForm({ fields, form, setForm, editing, saving, item, onSubmit, onCancel, gps, loadCatalog }: {
  fields: Field[]; form: Record<string, string | number>; setForm: (next: Record<string, string | number>) => void;
  editing: boolean; saving: boolean; item: string; onSubmit: (event: React.FormEvent) => void; onCancel: () => void;
  gps: GpsDraft; loadCatalog: () => void;
}) {
  const t = useT();
  const [trackerOn, setTrackerOn] = useState(Boolean(gps.brand || gps.model || gps.imei));
  const value = (key: string) => String(form[key] ?? "");
  const set = (key: string, next: string) => setForm({ ...form, [key]: next });
  const field = (key: string) => fields.find((f) => f.key === key)!;
  const input = (key: string, extra?: Partial<React.ComponentProps<typeof FloatingInput>>) => {
    const f = field(key);
    return <FloatingInput required={f.required} type={f.type ?? "text"} label={t(f.label)} placeholder={f.example && t(f.example)} value={value(key)} onChange={(e) => set(key, e.target.value)} {...extra} />;
  };

  const required = fields.filter((f) => f.required);
  const filled = required.filter((f) => value(f.key).trim() !== "").length;
  const progress = Math.round((filled / Math.max(required.length, 1)) * 100);
  const status = value("status");
  const statusField = field("status");
  const imeiValid = /^[A-Za-z0-9_-]{8,32}$/.test(gps.imei);
  const dates = [
    { key: "next_service_on", label: "Next service", icon: Wrench },
    { key: "insurance_expires_on", label: "Insurance expiry", icon: ShieldCheck },
    { key: "fitness_expires_on", label: "Fitness expiry", icon: BadgeCheck },
  ];

  function toggleTracker() {
    const next = !trackerOn;
    setTrackerOn(next);
    if (next) loadCatalog(); else { gps.setBrand(""); gps.setModel(""); gps.setImei(""); }
  }

  return <form onSubmit={onSubmit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
    <div className="grid content-start gap-5 2xl:grid-cols-2">
      <FormSection icon={Truck} step={1} title={t("Vehicle identity")} hint={t("Number plate, brand and model as written on the registration book.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{input("registration_number", { onChange: (e) => set("registration_number", e.target.value.toUpperCase()), leftIcon: <ScanLine size={16} />, className: "uppercase tracking-[.06em]" })}</div>
          {input("make")}
          {input("model")}
        </div>
      </FormSection>

      <FormSection icon={Gauge} step={2} title={t("Type, capacity & status")} hint={t("Used when planning trips and matching loads to trucks.")}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            {input("vehicle_type")}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {VEHICLE_TYPES.map((type) => <button key={type} type="button" onClick={() => set("vehicle_type", type)} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold transition", value("vehicle_type") === type ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white" : "border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2) hover:text-(--fp-tx-0f5448)")}>{t(type)}</button>)}
            </div>
          </div>
          <div>
            {input("capacity_tons", { min: 0, step: "0.1", rightSlot: <span className="text-xs font-bold text-(--fp-tx-8aa098)">{t("tons")}</span> })}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[10, 20, 28, 40].map((tons) => <button key={tons} type="button" onClick={() => set("capacity_tons", String(tons))} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold transition", value("capacity_tons") === String(tons) ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white" : "border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2) hover:text-(--fp-tx-0f5448)")}>{tons} t</button>)}
            </div>
          </div>
          <div className="sm:col-span-2">
            <p className="mb-2 text-xs font-semibold text-(--fp-tx-45665d)">{t("Current status")}</p>
            <div role="radiogroup" aria-label={t("Status")} className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {(statusField.options ?? []).map((option) => {
                const tone = VEHICLE_STATUS_TONE[option] ?? VEHICLE_STATUS_TONE.offline; const on = status === option;
                return <button key={option} type="button" role="radio" aria-checked={on} onClick={() => set("status", on ? "" : option)} className={cn("flex h-11 items-center gap-2 rounded-xl border-[1.5px] px-3 text-sm font-semibold transition", on ? tone.on : "border-(--fp-ln-d3e2dc) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2)")}>
                  <span className={cn("size-2 rounded-full", tone.dot, !on && "opacity-60")} />{t(codeText(statusField.labelKind, option))}
                  {on && <Check size={14} className="ms-auto" />}
                </button>;
              })}
            </div>
            {!status && !editing && <p className="mt-2 text-[11px] text-(--fp-tx-91a49f)">{t("Leave empty to start as Available.")}</p>}
          </div>
        </div>
      </FormSection>

      <FormSection icon={CalendarClock} step={3} title={t("Service & papers")} hint={t("You get a reminder before these dates come up.")} className="2xl:col-span-2">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {dates.map((d) => <div key={d.key} className="rounded-xl border border-(--fp-ln-e6eeeb) bg-(--fp-bg-f8fbfa) p-3">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-(--fp-tx-31584f)"><d.icon size={14} className="text-(--fp-tx-0f5448)" />{t(d.label)}</span>
              <DueChip iso={value(d.key)} t={t} />
            </div>
            {input(d.key, { labelBgClassName: "bg-(--fp-bg-f8fbfa)" })}
          </div>)}
        </div>
      </FormSection>

      {!editing && <FormSection icon={Satellite} step={4} title={t("GPS tracker")} hint={t("Optional. No device yet? Skip it and connect from vehicle details later.")} className="2xl:col-span-2"
        aside={<button type="button" role="switch" aria-checked={trackerOn} aria-label={t("Add tracker now")} onClick={toggleTracker} className="flex shrink-0 items-center gap-2 text-xs font-semibold text-(--fp-tx-45665d)">
          <span className="hidden sm:inline">{trackerOn ? t("Adding now") : t("Add now")}</span>
          <span className={cn("relative h-6 w-11 rounded-full transition", trackerOn ? "bg-(--fp-bg-0f5448)" : "bg-(--fp-bg-d3e2dc)")}><span className={cn("absolute top-0.5 size-5 rounded-full bg-surface shadow transition-all", trackerOn ? "start-[22px]" : "start-0.5")} /></span>
        </button>}>
        {trackerOn ? <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <CustomSelect label={t("Tracker brand")} placeholder={gps.models.length ? t("Select brand") : t("Loading")} value={gps.brand} onValueChange={(v) => { gps.setBrand(v); gps.setModel(""); }} options={[...new Set(gps.models.map((entry) => entry.brand))].map((v) => ({ value: v, label: v }))} />
          <CustomSelect label={t("Tracker model")} placeholder={gps.brand ? t("Select model") : t("Pick brand first")} value={gps.model} onValueChange={gps.setModel} options={gps.models.filter((entry) => entry.brand === gps.brand).map((entry) => ({ value: entry.model, label: entry.model }))} />
          <FloatingInput label={t("IMEI / device ID")} placeholder={t("8–32 letters or digits")} value={gps.imei} onChange={(event) => gps.setImei(event.target.value.trim())} error={gps.imei && !imeiValid ? t("8–32 letters, digits, - or _") : undefined} />
        </motion.div>
        : <div className="flex items-center gap-3 rounded-xl border border-dashed border-(--fp-ln-cfdfd9) bg-(--fp-bg-f8fbfa) px-4 py-3 text-xs text-(--fp-tx-6b8a81)">
          <Info size={15} className="shrink-0 text-(--fp-tx-8aa098)" />{t("The vehicle and portal work normally without a tracker. Live location starts once one is connected.")}
        </div>}
      </FormSection>}
    </div>

    <aside className="lg:sticky lg:top-24 lg:self-start">
      <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-[0_8px_30px_rgba(16,45,39,.06)]">
        <div className="relative bg-gradient-to-br from-(--fp-bg-0f5448) to-(--fp-bg-0b3d34) p-5 text-white">
          <Truck size={88} strokeWidth={1} className="absolute -bottom-3 -end-3 text-white/10" />
          <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-white/60">{t("Preview")}</p>
          <div className="mt-3 inline-flex rounded-lg border-2 border-(--fp-ln-102d27) bg-surface px-3 py-1.5 font-mono text-lg font-black tracking-[.12em] text-(--fp-tx-102d27) shadow-sm">
            {value("registration_number") || "ABC-0000"}
          </div>
          <p className="mt-3 truncate text-sm font-bold">{[value("make"), value("model")].filter(Boolean).join(" ") || t("Brand & model")}</p>
          <p className="mt-0.5 truncate text-xs text-white/70">{[value("vehicle_type"), value("capacity_tons") && `${value("capacity_tons")} t`].filter(Boolean).join(" · ") || t("Type · capacity")}</p>
          <div className="mt-3">{status ? statusBadge(status, "vehicle", t) : <Badge tone="success">{t("Available")}</Badge>}</div>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <div className="mb-1.5 flex justify-between text-xs font-semibold"><span className="text-(--fp-tx-45665d)">{t("Required fields")}</span><span className="text-(--fp-tx-0f5448)">{filled}/{required.length}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><motion.div className="h-full rounded-full bg-(--fp-bg-0f5448)" animate={{ width: `${progress}%` }} transition={{ type: "spring", stiffness: 140, damping: 20 }} /></div>
          </div>
          <ul className="space-y-2">
            {dates.map((d) => <li key={d.key} className="flex items-center justify-between gap-2 text-xs"><span className="text-(--fp-tx-54736b)">{t(d.label)}</span><DueChip iso={value(d.key)} t={t} /></li>)}
            {!editing && <li className="flex items-center justify-between gap-2 text-xs"><span className="text-(--fp-tx-54736b)">{t("GPS tracker")}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", trackerOn && gps.brand && gps.model && imeiValid ? "bg-emerald-50 text-emerald-700" : "bg-(--fp-bg-eef3f1) text-(--fp-tx-8aa098)")}>{trackerOn && gps.brand && gps.model && imeiValid ? t("Ready") : t("Later")}</span></li>}
          </ul>
          <div className="grid gap-2 border-t border-(--fp-ln-edf2ef) pt-4">
            <button disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button>
            <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
          </div>
        </div>
      </div>
    </aside>
  </form>;
}

const LICENSE_TYPES = ["LTV", "HTV", "PSV", "LTV + HTV", "Motorcycle"];
const DRIVER_STATUS_TONE: Record<string, { dot: string; on: string }> = {
  available: { dot: "bg-emerald-500", on: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  driving: { dot: "bg-sky-500", on: "border-sky-300 bg-sky-50 text-sky-800" },
  off_duty: { dot: "bg-amber-500", on: "border-amber-300 bg-amber-50 text-amber-800" },
  suspended: { dot: "bg-rose-500", on: "border-rose-300 bg-rose-50 text-rose-800" },
};
/** 4210112345671 → 42101-1234567-1 while typing. */
const maskCnic = (raw: string) => { const d = raw.replace(/\D/g, "").slice(0, 13); return [d.slice(0, 5), d.slice(5, 12), d.slice(12)].filter(Boolean).join("-"); };

/** Numbered neutral section used by the customer form. */
function ClientBlock({ n, icon: Icon, title, hint, children, aside }: { n: number; icon: typeof Truck; title: string; hint: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
      <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon size={17} /><span className="absolute -end-1 -top-1 grid size-4 place-items-center rounded-full bg-ink-900 text-[9px] font-bold text-white ring-2 ring-surface">{n}</span></span>
      <div className="min-w-0 flex-1"><h3 className="text-[15px] font-semibold text-slate-900">{title}</h3><p className="text-xs text-slate-500">{hint}</p></div>
      {aside}
    </div>
    <div className="p-5">{children}</div>
  </section>;
}
const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";

function ClientForm({ fields, form, setForm, editing, saving, item, onSubmit, onCancel }: {
  fields: Field[]; form: Record<string, string | number>; setForm: (next: Record<string, string | number>) => void;
  editing: boolean; saving: boolean; item: string; onSubmit: (event: React.FormEvent) => void; onCancel: () => void;
}) {
  const t = useT();
  const value = (key: string) => String(form[key] ?? "");
  const set = (key: string, next: string) => setForm({ ...form, [key]: next });
  const field = (key: string) => fields.find((f) => f.key === key)!;
  const input = (key: string, extra?: Partial<React.ComponentProps<typeof FloatingInput>>) => {
    const f = field(key);
    return <FloatingInput required={f.required} type={f.type ?? "text"} label={t(f.label)} placeholder={f.example && t(f.example)} value={value(key)} onChange={(e) => set(key, e.target.value)} {...extra} />;
  };
  const chip = (on: boolean) => cn("inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300");
  const active = value("active") !== "false";
  const name = value("name");
  const limit = Number(value("credit_limit") || 0); const opening = Number(value("outstanding") || 0);
  const missing = !name.trim();

  return <form onSubmit={onSubmit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
    <div className="min-w-0 space-y-5">
      <ClientBlock n={1} icon={Building2} title={t("Company & contact")} hint={t("Name and how to reach the customer.")}
        aside={editing ? <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">{value("code")}</span> : <span className="text-[11px] text-slate-400">{t("Code is made on save")}</span>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{input("name", { leftIcon: <Building2 size={16} /> })}</div>
          {input("contact_name", { leftIcon: <UserRound size={16} /> })}
          {input("phone", { type: "tel", inputMode: "tel", leftIcon: <Phone size={16} /> })}
          <div className="sm:col-span-2">{input("email", { leftIcon: <Mail size={16} /> })}</div>
        </div>
      </ClientBlock>

      <ClientBlock n={2} icon={WalletCards} title={t("Credit & balance")} hint={t("Used for due dates on invoices and the statement (khata).")}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            {input("payment_terms_days", { min: 0, rightSlot: <span className="text-xs font-semibold text-slate-400">{t("days")}</span> })}
            <div className="mt-2 flex flex-wrap gap-1.5">{[0, 15, 30, 45, 60, 90].map((d) => <button key={d} type="button" onClick={() => set("payment_terms_days", String(d))} className={chip(value("payment_terms_days") === String(d))}>{d === 0 ? t("Cash") : t("{count} days", { count: d })}</button>)}</div>
          </div>
          <div>
            {input("credit_limit", { min: 0, leftIcon: <span className="text-xs font-bold">Rs</span> })}
            <div className="mt-2 flex flex-wrap gap-1.5">{[500000, 1000000, 2500000, 5000000].map((v) => <button key={v} type="button" onClick={() => set("credit_limit", String(v))} className={chip(value("credit_limit") === String(v))}>{v >= 1000000 ? `${v / 1000000}M` : `${v / 1000}K`}</button>)}</div>
          </div>
          <div className="md:col-span-2">
            {input("outstanding", { min: 0, leftIcon: <span className="text-xs font-bold">Rs</span> })}
            <p className="mt-1.5 text-[11px] text-slate-500">{t("Money the customer already owed before using FleetPulse. It starts the statement balance.")}</p>
          </div>
        </div>
      </ClientBlock>

      <ClientBlock n={3} icon={CircleCheck} title={t("Status")} hint={t("Inactive customers cannot get new bookings.")}>
        <div role="radiogroup" aria-label={t("Status")} className="grid gap-2 sm:grid-cols-2">
          {([["true", "Active", "Can book and be billed", "border-emerald-300 bg-emerald-50 text-emerald-800", "bg-emerald-500"], ["false", "Inactive", "Hidden from new bookings", "border-slate-300 bg-slate-100 text-slate-700", "bg-slate-400"]] as const).map(([v, label, hint, onCls, dot]) => { const on = (value("active") || "true") === v; return <button key={v} type="button" role="radio" aria-checked={on} onClick={() => set("active", v)}
            className={cn("flex items-center gap-3 rounded-xl border-[1.5px] px-4 py-3 text-start transition", on ? onCls : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>
            <span className={cn("size-2.5 shrink-0 rounded-full", dot, !on && "opacity-50")} /><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{t(label)}</span><span className="block text-[11px] opacity-75">{t(hint)}</span></span>{on && <Check size={15} />}
          </button>; })}
        </div>
      </ClientBlock>
    </div>

    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-indigo-50 text-base font-bold text-indigo-700">{initialsOf(name || "?")}</span>
          <div className="min-w-0"><p className="truncate text-base font-bold text-slate-900">{name || <span className="text-slate-300">{t("Company name")}</span>}</p><p className="truncate text-xs text-slate-500">{value("contact_name") || t("No contact yet")}</p></div>
        </div>
        <dl className="divide-y divide-slate-100 px-5 text-sm">
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Phone")}</dt><dd className="truncate font-medium text-slate-800">{value("phone") || "—"}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Credit days")}</dt><dd className="font-medium text-slate-800">{value("payment_terms_days") ? t("{count} days", { count: value("payment_terms_days") }) : "—"}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Credit limit")}</dt><dd className="font-medium text-slate-800">{limit ? money(limit) : "—"}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Opening balance")}</dt><dd className={cn("font-medium", opening > 0 ? "text-orange-600" : "text-slate-800")}>{money(opening)}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Status")}</dt><dd><Badge tone={active ? "success" : "danger"}>{active ? t("Active") : t("Inactive")}</Badge></dd></div>
        </dl>
        <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <button disabled={saving || missing} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
          {missing && <p className="text-center text-[11px] text-slate-400">{t("Enter the company name to save")}</p>}
        </div>
      </div>
    </aside>
  </form>;
}

const JOB_CATEGORIES: Record<string, string> = { oil_service: "Oil & filter", tyres: "Tyres", brakes: "Brakes", engine: "Engine", electrical: "Electrical", suspension: "Suspension", body: "Body work", inspection: "Inspection", other: "Other" };
const JOB_STATUS = {
  scheduled: { label: "Scheduled", dot: "bg-indigo-500", pill: "bg-indigo-50 text-indigo-700 ring-indigo-200", on: "border-indigo-300 bg-indigo-50 text-indigo-800", bar: "bg-indigo-500" },
  in_progress: { label: "In progress", dot: "bg-amber-500", pill: "bg-amber-50 text-amber-700 ring-amber-200", on: "border-amber-300 bg-amber-50 text-amber-800", bar: "bg-amber-500" },
  completed: { label: "Completed", dot: "bg-emerald-500", pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", on: "border-emerald-300 bg-emerald-50 text-emerald-800", bar: "bg-emerald-500" },
  cancelled: { label: "Cancelled", dot: "bg-slate-400", pill: "bg-slate-100 text-slate-600 ring-slate-200", on: "border-slate-300 bg-slate-100 text-slate-700", bar: "bg-slate-400" },
} as const;
const JOB_PRIORITY = {
  normal: { label: "Normal", on: "border-slate-300 bg-slate-100 text-slate-800", pill: "bg-slate-100 text-slate-700 ring-slate-200" },
  high: { label: "High", on: "border-amber-300 bg-amber-50 text-amber-800", pill: "bg-amber-50 text-amber-700 ring-amber-200" },
  critical: { label: "Critical", on: "border-rose-300 bg-rose-50 text-rose-800", pill: "bg-rose-50 text-rose-700 ring-rose-200" },
} as const;

/** One tyre on a job card (kept as JSON on the job card). */
type Tyre = { position: string; action: "new" | "replaced" | "repaired" | "rotated" | "retreaded"; serial_no?: string | null; old_serial_no?: string | null; brand?: string | null; size?: string | null; warranty_start?: string | null; warranty_end?: string | null; warranty_km?: number | string | null; tread_mm?: number | string | null; price?: number | string | null };
const TYRE_POSITIONS = ["Front left", "Front right", "Rear left outer", "Rear left inner", "Rear right outer", "Rear right inner", "2nd axle left outer", "2nd axle left inner", "2nd axle right outer", "2nd axle right inner", "Trailer left", "Trailer right", "Spare"];
const TYRE_ACTIONS: Record<Tyre["action"], string> = { new: "New fit", replaced: "Replaced", repaired: "Puncture / repair", rotated: "Rotated", retreaded: "Retreaded" };
const parseTyres = (raw: unknown): Tyre[] => { if (Array.isArray(raw)) return raw as Tyre[]; if (typeof raw !== "string" || !raw.trim()) return []; try { const list = JSON.parse(raw); return Array.isArray(list) ? list : []; } catch { return []; } };
const addMonths = (iso: string, months: number) => { const [y, m, d] = iso.split("-").map(Number); if (!y) return ""; const date = new Date(Date.UTC(y, m - 1 + months, d)); return date.toISOString().slice(0, 10); };
/** Warranty state of a tyre: valid / ends soon (30 days) / expired. */
function tyreWarranty(tyre: Tyre) {
  if (!tyre.warranty_end) return null;
  const [y, m, d] = tyre.warranty_end.split("-").map(Number); const [ty, tm, td] = isoToday().split("-").map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
  return { days, tone: days < 0 ? "bg-rose-50 text-rose-700 ring-rose-200" : days <= 30 ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200" };
}

/** Tyres worked on in this job: position, what was done, serial numbers, warranty and price. */
function TyreEditor({ tyres, onChange, serviceDate }: { tyres: Tyre[]; onChange: (next: Tyre[]) => void; serviceDate: string }) {
  const t = useT();
  const update = (index: number, patch: Partial<Tyre>) => onChange(tyres.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const used = new Set(tyres.map((row) => row.position));
  const add = () => onChange([...tyres, { position: TYRE_POSITIONS.find((p) => !used.has(p)) ?? "Spare", action: "new", warranty_start: serviceDate || isoToday() }]);
  const total = tyres.reduce((s, row) => s + Number(row.price || 0), 0);
  const chip = (on: boolean) => cn("inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300");
  return <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
      <div><p className="text-sm font-semibold text-slate-900">{t("Tyre details")}</p><p className="text-xs text-slate-500">{t("Serial number, position and warranty of each tyre. Used for warranty claims.")}</p></div>
      <div className="flex items-center gap-2">
        {total > 0 && <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">{t("{count} tyres · {amount}", { count: tyres.length, amount: money(total) })}</span>}
        <button type="button" onClick={add} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink-900 px-3 text-xs font-semibold text-white hover:bg-ink-800"><Plus size={14} />{t("Add tyre")}</button>
      </div>
    </div>
    {!tyres.length ? <button type="button" onClick={add} className="grid w-full place-items-center px-4 py-8 text-center text-slate-500 hover:text-slate-900"><span className="grid size-11 place-items-center rounded-full border-2 border-dashed border-slate-300"><Plus size={18} /></span><span className="mt-2 text-sm font-semibold">{t("Add the first tyre")}</span><span className="text-xs text-slate-400">{t("One entry per tyre fitted, replaced or repaired")}</span></button>
    : <div className="space-y-3 p-3">
      {tyres.map((tyre, i) => { const w = tyreWarranty(tyre); return <div key={i} className="rounded-xl border border-slate-200 bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
          <span className="grid size-7 place-items-center rounded-full bg-ink-900 text-[11px] font-bold text-white">{i + 1}</span>
          <select value={tyre.position} onChange={(e) => update(i, { position: e.target.value })} aria-label={t("Position")} className="h-8 rounded-lg border border-slate-200 bg-surface px-2 text-xs font-semibold text-slate-800 outline-none focus:border-slate-400">
            {[...new Set([tyre.position, ...TYRE_POSITIONS])].map((p) => <option key={p} value={p}>{t(p)}</option>)}
          </select>
          <div className="flex flex-wrap gap-1">{(Object.keys(TYRE_ACTIONS) as Tyre["action"][]).map((a) => <button key={a} type="button" onClick={() => update(i, { action: a })} className={chip(tyre.action === a)}>{t(TYRE_ACTIONS[a])}</button>)}</div>
          {w && <span className={cn("ms-auto rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1", w.tone)}>{w.days < 0 ? t("Warranty expired") : t("Warranty {count} days left", { count: w.days })}</span>}
          <button type="button" onClick={() => onChange(tyres.filter((_, j) => j !== i))} aria-label={t("Remove tyre")} className={cn("grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600", !w && "ms-auto")}><Trash2 size={14} /></button>
        </div>
        <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
          <FloatingInput label={t("Tyre serial no.")} placeholder="e.g. MRF-2318-77412" value={tyre.serial_no ?? ""} onChange={(e) => update(i, { serial_no: e.target.value.toUpperCase() })} className="font-mono" />
          <FloatingInput label={t("Brand")} placeholder="e.g. Bridgestone" value={tyre.brand ?? ""} onChange={(e) => update(i, { brand: e.target.value })} />
          <FloatingInput label={t("Size")} placeholder="e.g. 315/80 R22.5" value={tyre.size ?? ""} onChange={(e) => update(i, { size: e.target.value })} />
          {tyre.action === "replaced" ? <FloatingInput label={t("Old tyre serial no.")} placeholder={t("Tyre taken off")} value={tyre.old_serial_no ?? ""} onChange={(e) => update(i, { old_serial_no: e.target.value.toUpperCase() })} className="font-mono" />
            : <FloatingInput type="number" min={0} label={t("Price (PKR)")} placeholder="e.g. 85000" value={String(tyre.price ?? "")} onChange={(e) => update(i, { price: e.target.value })} leftIcon={<span className="text-xs font-bold">Rs</span>} />}
          <div>
            <FloatingInput type="date" label={t("Warranty start")} value={tyre.warranty_start ?? ""} onChange={(e) => update(i, { warranty_start: e.target.value })} />
          </div>
          <div>
            <FloatingInput type="date" label={t("Warranty end")} value={tyre.warranty_end ?? ""} min={tyre.warranty_start ?? undefined} onChange={(e) => update(i, { warranty_end: e.target.value })} />
            {tyre.warranty_start && <div className="mt-1.5 flex flex-wrap gap-1">{[6, 12, 24, 36].map((mo) => <button key={mo} type="button" onClick={() => update(i, { warranty_end: addMonths(tyre.warranty_start!, mo) })} className={chip(tyre.warranty_end === addMonths(tyre.warranty_start!, mo))}>{mo < 12 ? t("{count} months", { count: mo }) : t("{count} yr", { count: mo / 12 })}</button>)}</div>}
          </div>
          <FloatingInput type="number" min={0} label={t("Warranty km")} placeholder="e.g. 100000" value={String(tyre.warranty_km ?? "")} onChange={(e) => update(i, { warranty_km: e.target.value })} rightSlot={<span className="text-xs font-semibold text-slate-400">km</span>} />
          {tyre.action === "replaced"
            ? <FloatingInput type="number" min={0} label={t("Price (PKR)")} placeholder="e.g. 85000" value={String(tyre.price ?? "")} onChange={(e) => update(i, { price: e.target.value })} leftIcon={<span className="text-xs font-bold">Rs</span>} />
            : <FloatingInput type="number" min={0} step="0.1" label={t("Tread depth")} placeholder="e.g. 16" value={String(tyre.tread_mm ?? "")} onChange={(e) => update(i, { tread_mm: e.target.value })} rightSlot={<span className="text-xs font-semibold text-slate-400">mm</span>} />}
        </div>
      </div>; })}
    </div>}
  </div>;
}

/** List kept in the form: empty fields become null (the server trims text and reads numbers). Not trimmed here, so spaces can be typed. */
const cleanTyres = (tyres: Tyre[]) => tyres.map((row) => {
  const text = (v: unknown) => (v == null || String(v) === "" ? null : String(v));
  const num = (v: unknown) => (v == null || String(v).trim() === "" ? null : (v as number | string));
  return { position: row.position, action: row.action, serial_no: text(row.serial_no), old_serial_no: row.action === "replaced" ? text(row.old_serial_no) : null, brand: text(row.brand), size: text(row.size), warranty_start: text(row.warranty_start), warranty_end: text(row.warranty_end), warranty_km: num(row.warranty_km), tread_mm: num(row.tread_mm), price: num(row.price) };
});

function MaintenanceForm({ fields, form, setForm, editing, saving, item, vehicles, onPickVehicle, onSubmit, onCancel }: {
  fields: Field[]; form: Record<string, string | number>; setForm: (next: Record<string, string | number>) => void;
  editing: boolean; saving: boolean; item: string; vehicles: VehicleOption[]; onPickVehicle: (id: string) => void;
  onSubmit: (event: React.FormEvent) => void; onCancel: () => void;
}) {
  const t = useT();
  const value = (key: string) => String(form[key] ?? "");
  const set = (patch: Record<string, string>) => setForm({ ...form, ...patch });
  const field = (key: string) => fields.find((f) => f.key === key)!;
  const input = (key: string, extra?: Partial<React.ComponentProps<typeof FloatingInput>>) => {
    const f = field(key);
    return <FloatingInput required={f.required} type={f.type ?? "text"} label={t(f.label)} placeholder={f.example && t(f.example)} value={value(key)} onChange={(e) => set({ [key]: e.target.value })} {...extra} />;
  };
  const chip = (on: boolean) => cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300");
  const vehicle = vehicles.find((v) => v.id === value("vehicle_id"));
  const status = (value("status") || "scheduled") as keyof typeof JOB_STATUS;
  const priority = (value("priority") || "normal") as keyof typeof JOB_PRIORITY;
  const parts = Number(value("parts_cost") || 0); const labour = Number(value("labor_cost") || 0);
  const expected = Number(value("estimated_cost") || 0); const final = Number(value("actual_cost") || 0);
  const variance = final && expected ? final - expected : null;
  const tyres = parseTyres(form.tyres);
  const tyreTotal = tyres.reduce((s, row) => s + Number(row.price || 0), 0);
  const missing = [!value("vehicle_id") && t("truck"), !value("title").trim() && t("work to do"), !value("scheduled_on") && t("service date")].filter(Boolean) as string[];
  function pickStatus(next: keyof typeof JOB_STATUS) {
    // Completing a job fills today's date if none is set.
    set({ status: next, ...(next === "completed" && !value("completed_on") ? { completed_on: isoToday() } : {}) });
  }

  return <form onSubmit={onSubmit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
    <div className="min-w-0 space-y-5">
      <ClientBlock n={1} icon={Truck} title={t("Truck & work")} hint={t("Which truck and what needs to be done.")}
        aside={<span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">{value("work_order_number") || t("No. made on save")}</span>}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <CustomSelect required label={t("Vehicle")} placeholder={t("Select the truck to service")} value={value("vehicle_id")} onValueChange={onPickVehicle} options={vehicles.map((v) => ({ value: v.id, label: v.registration_number, description: `${v.make} ${v.model} · ${Number(v.odometer_km).toLocaleString("en-PK")} km` }))} />
            {vehicle && <p className="mt-1.5 text-[11px] text-slate-500">{t("Odometer now: {km} km", { km: Number(vehicle.odometer_km).toLocaleString("en-PK") })}</p>}
          </div>
          {input("title", { leftIcon: <Wrench size={16} /> })}
        </div>
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold text-slate-600">{t("Type of work")}</p>
          <div className="flex flex-wrap gap-1.5">{Object.entries(JOB_CATEGORIES).map(([k, l]) => <button key={k} type="button" onClick={() => set({ category: value("category") === k ? "" : k, ...(!value("title").trim() && k !== "other" ? { title: t(l) } : {}) })} className={chip(value("category") === k)}>{t(l)}</button>)}</div>
        </div>
        {value("category") === "tyres" && <TyreEditor tyres={tyres} serviceDate={value("scheduled_on")} onChange={(next) => set({ tyres: next.length ? JSON.stringify(cleanTyres(next)) : "" })} />}
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold text-slate-600">{t("Priority")}</p>
          <div role="radiogroup" className="grid grid-cols-3 gap-2">{(Object.keys(JOB_PRIORITY) as (keyof typeof JOB_PRIORITY)[]).map((k) => { const on = priority === k; return <button key={k} type="button" role="radio" aria-checked={on} onClick={() => set({ priority: k })} className={cn("flex h-10 items-center justify-center gap-1.5 rounded-xl border-[1.5px] text-sm font-semibold transition", on ? JOB_PRIORITY[k].on : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>{k === "critical" && <AlertTriangle size={14} />}{t(JOB_PRIORITY[k].label)}</button>; })}</div>
        </div>
      </ClientBlock>

      <ClientBlock n={2} icon={CalendarClock} title={t("Schedule & status")} hint={t("When it is planned and how far the work has got.")}>
        <div role="radiogroup" className="grid grid-cols-2 gap-2 md:grid-cols-4">{(Object.keys(JOB_STATUS) as (keyof typeof JOB_STATUS)[]).map((k) => { const on = status === k; return <button key={k} type="button" role="radio" aria-checked={on} onClick={() => pickStatus(k)} className={cn("flex h-10 items-center gap-2 rounded-xl border-[1.5px] px-3 text-sm font-semibold transition", on ? JOB_STATUS[k].on : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}><span className={cn("size-2 rounded-full", JOB_STATUS[k].dot, !on && "opacity-50")} />{t(JOB_STATUS[k].label)}{on && <Check size={14} className="ms-auto" />}</button>; })}</div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            {input("scheduled_on")}
            <div className="mt-2 flex flex-wrap gap-1.5">{[["Today", 0], ["Tomorrow", 1], ["Next week", 7]].map(([l, d]) => <button key={l as string} type="button" onClick={() => set({ scheduled_on: isoToday(d as number) })} className={chip(value("scheduled_on") === isoToday(d as number))}>{t(l as string)}</button>)}</div>
          </div>
          {input("completed_on", { hint: status === "completed" ? undefined : t("Filled when the job is completed") })}
          {input("odometer_km", { min: 0, rightSlot: <span className="text-xs font-semibold text-slate-400">km</span> })}
        </div>
      </ClientBlock>

      <ClientBlock n={3} icon={WalletCards} title={t("Workshop & cost")} hint={t("Who did the work and what it cost. A completed job with a final cost is added to Expenses.")}>
        <div className="grid gap-4 md:grid-cols-2">
          {input("workshop", { leftIcon: <Building2 size={16} /> })}
          {input("mechanic", { leftIcon: <UserRound size={16} /> })}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {input("estimated_cost", { min: 0, leftIcon: <span className="text-xs font-bold">Rs</span> })}
          {input("parts_cost", { min: 0, leftIcon: <span className="text-xs font-bold">Rs</span> })}
          {input("labor_cost", { min: 0, leftIcon: <span className="text-xs font-bold">Rs</span> })}
          {input("actual_cost", { min: 0, leftIcon: <span className="text-xs font-bold">Rs</span> })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {value("category") === "tyres" && tyreTotal > 0 && parts !== tyreTotal && <button type="button" onClick={() => set({ parts_cost: String(tyreTotal) })} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 px-3 font-semibold text-slate-700 hover:bg-slate-50"><Check size={13} />{t("Parts = tyres ({amount})", { amount: money(tyreTotal) })}</button>}
          {parts + labour > 0 && Number(value("actual_cost") || 0) !== parts + labour && <button type="button" onClick={() => set({ actual_cost: String(parts + labour) })} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 px-3 font-semibold text-slate-700 hover:bg-slate-50"><Check size={13} />{t("Final = parts + labour ({amount})", { amount: money(parts + labour) })}</button>}
          {variance !== null && <span className={cn("rounded-full px-2.5 py-1 font-semibold", variance > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{variance > 0 ? t("{amount} over the estimate", { amount: money(variance) }) : variance < 0 ? t("{amount} under the estimate", { amount: money(-variance) }) : t("On the estimate")}</span>}
        </div>
      </ClientBlock>

      <ClientBlock n={4} icon={FileText} title={t("Notes")} hint={t("Parts changed, things to check next time.")}>
        <FloatingTextarea label={t("Notes")} placeholder={t("e.g. Replace front pads, check rotors")} rows={3} value={value("notes")} onChange={(e) => set({ notes: e.target.value })} />
      </ClientBlock>
    </div>

    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
        <div className={cn("h-1", JOB_STATUS[status].bar)} />
        <div className="border-b border-slate-100 px-5 py-4">
          <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{editing ? t("Job card") : t("New job card")}</p>
          <p className="mt-1 truncate text-lg font-bold text-slate-900">{value("title") || <span className="text-slate-300">{t("Work to do")}</span>}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", JOB_STATUS[status].pill)}><span className={cn("size-1.5 rounded-full", JOB_STATUS[status].dot)} />{t(JOB_STATUS[status].label)}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", JOB_PRIORITY[priority].pill)}>{t(JOB_PRIORITY[priority].label)}</span>
            {value("category") && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{t(JOB_CATEGORIES[value("category")] ?? value("category"))}{value("category") === "tyres" && tyres.length ? ` · ${tyres.length}` : ""}</span>}
          </div>
        </div>
        <dl className="divide-y divide-slate-100 px-5 text-sm">
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Truck")}</dt><dd className="truncate font-mono font-semibold text-slate-900">{vehicle?.registration_number ?? "—"}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Service date")}</dt><dd className="font-medium text-slate-800">{value("scheduled_on") ? day(value("scheduled_on")) : "—"}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Expected")}</dt><dd className="font-medium text-slate-800">{expected ? money(expected) : "—"}</dd></div>
          <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">{t("Final cost")}</dt><dd className={cn("font-bold", variance !== null && variance > 0 ? "text-rose-600" : "text-slate-900")}>{final ? money(final) : "—"}</dd></div>
        </dl>
        {status === "completed" && final > 0 && <p className="mx-5 mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800">{t("Saving adds {amount} to Fuel & expenses for this truck.", { amount: money(final) })}</p>}
        {missing.length > 0 && <p className="mx-5 mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">{t("Still needed: {fields}", { fields: missing.join(", ") })}</p>}
        <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <button disabled={saving || missing.length > 0} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
        </div>
      </div>
    </aside>
  </form>;
}

function MaintenanceView({ row, item, onEdit, onChanged, onDelete }: { row: RecordRow; item: string; onEdit: () => void; onChanged: (next: RecordRow) => void; onDelete: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const text = (key: string) => String(row[key] ?? "");
  const status = (text("status") || "scheduled") as keyof typeof JOB_STATUS;
  const priority = (text("priority") || "normal") as keyof typeof JOB_PRIORITY;
  const st = JOB_STATUS[status] ?? JOB_STATUS.scheduled;
  const expected = Number(row.estimated_cost ?? 0);
  const final = row.actual_cost == null ? null : Number(row.actual_cost);
  const parts = Number(row.parts_cost ?? 0); const labour = Number(row.labor_cost ?? 0);
  const variance = final !== null && expected ? final - expected : null;
  const daysTo = (() => { const d = text("scheduled_on").slice(0, 10); if (!d) return null; const [y, m, dd] = d.split("-").map(Number); const [ty, tm, td] = isoToday().split("-").map(Number); return Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86_400_000); })();
  const overdue = status === "scheduled" && daysTo !== null && daysTo < 0;

  async function move(next: "in_progress" | "completed") {
    if (next === "completed" && !(await confirmToast(t("Mark {number} as completed?", { number: text("work_order_number") }), { description: final ? t("{amount} will be added to Fuel & expenses for this truck.", { amount: money(final) }) : t("Add the final cost later with Edit to count it in expenses."), confirmLabel: t("Yes, completed"), cancelLabel: t("No") }))) return;
    setBusy(true);
    try {
      const saved = await crmApi.update<RecordRow>("maintenance", row.id, next === "completed" ? { status: next, completed_on: text("completed_on") || isoToday() } : { status: next });
      toast.success(next === "completed" ? t("Job card completed") : t("Work started"), { description: text("work_order_number") });
      onChanged({ ...row, ...saved, registration_number: row.registration_number });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("Could not update the job card")); }
    finally { setBusy(false); }
  }

  const steps = [
    { key: "scheduled", title: "Scheduled", time: text("scheduled_on"), icon: CalendarClock },
    { key: "in_progress", title: "In progress", time: "", icon: Wrench },
    { key: "completed", title: "Completed", time: text("completed_on"), icon: CircleCheck },
  ];
  const reached = status === "completed" ? 2 : status === "in_progress" ? 1 : 0;

  return <div className="w-full space-y-5">
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
      <div className={cn("h-1", st.bar)} />
      <div className="flex flex-col gap-5 p-5 sm:p-7 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">{text("work_order_number")}</span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", st.pill)}><span className={cn("size-1.5 rounded-full", st.dot)} />{t(st.label)}</span>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", JOB_PRIORITY[priority].pill)}>{priority === "critical" && <AlertTriangle size={11} className="me-1 inline" />}{t(JOB_PRIORITY[priority].label)}</span>
            {text("category") && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">{t(JOB_CATEGORIES[text("category")] ?? text("category"))}</span>}
            {overdue && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">{t("{count} days overdue", { count: -(daysTo ?? 0) })}</span>}
          </div>
          <h3 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{text("title")}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
            <a href={`/fleet?view=${encodeURIComponent(text("vehicle_id"))}`} className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-700 hover:text-(--fp-tx-0f5448) hover:underline"><Truck size={14} className="text-slate-400" />{text("registration_number") || t("Truck")}</a>
            <span className="inline-flex items-center gap-1.5"><CalendarClock size={14} className="text-slate-400" />{day(row.scheduled_on)}{status === "scheduled" && daysTo !== null && daysTo >= 0 && <span className="text-slate-400">· {daysTo === 0 ? t("today") : t("in {count} days", { count: daysTo })}</span>}</span>
            {text("odometer_km") && <span className="inline-flex items-center gap-1.5"><Gauge size={14} className="text-slate-400" />{Number(row.odometer_km).toLocaleString("en-PK")} km</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onDelete} aria-label={t("Delete")} title={t("Delete")} className="grid size-10 place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
          <button type="button" onClick={onEdit} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />{t("Edit {item}", { item })}</button>
          {status === "scheduled" && <button type="button" disabled={busy} onClick={() => move("in_progress")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{busy ? <RefreshCw size={15} className="animate-spin" /> : <Wrench size={15} />}{t("Start work")}</button>}
          {status === "in_progress" && <button type="button" disabled={busy} onClick={() => move("completed")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-solid px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-solid-strong disabled:opacity-60">{busy ? <RefreshCw size={15} className="animate-spin" /> : <CircleCheck size={15} />}{t("Mark completed")}</button>}
        </div>
      </div>
      {status !== "cancelled" && <div className="border-t border-slate-100 px-5 py-4 sm:px-7">
        <div className="relative mx-5 h-1 rounded-full bg-slate-100"><div className={cn("absolute inset-y-0 start-0 rounded-full", st.bar)} style={{ width: `${reached * 50}%` }} /></div>
        <ol className="-mt-[22px] grid grid-cols-3">{steps.map((s, i) => { const done = i <= reached; return <li key={s.key} className={cn("flex flex-col items-center text-center", i === 0 && "items-start text-start", i === 2 && "items-end text-end")}>
          <span className={cn("grid size-10 place-items-center rounded-full border-4 border-surface", done ? cn(st.bar, "text-white") : "bg-slate-100 text-slate-400")}><s.icon size={16} /></span>
          <p className={cn("mt-1.5 text-xs font-semibold sm:text-sm", done ? "text-slate-900" : "text-slate-400")}>{t(s.title)}</p>
          <p className="text-[11px] text-slate-400">{done ? (s.time ? day(s.time) : t("Done")) : t("Not yet")}</p>
        </li>; })}</ol>
      </div>}
    </section>

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { icon: Banknote, tone: "bg-slate-100 text-slate-600", k: "Expected cost", v: expected ? money(expected) : "—" },
        { icon: WalletCards, tone: "bg-indigo-50 text-indigo-600", k: "Final cost", v: final !== null ? money(final) : t("Not yet") },
        { icon: Gauge, tone: variance !== null && variance > 0 ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600", k: "Against estimate", v: variance === null ? "—" : variance === 0 ? t("On target") : `${variance > 0 ? "+" : "−"}${money(Math.abs(variance))}` },
        { icon: Clock3, tone: "bg-amber-50 text-amber-600", k: "Km at service", v: text("odometer_km") ? `${Number(row.odometer_km).toLocaleString("en-PK")} km` : "—" },
      ].map((s) => <div key={s.k} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface p-4">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", s.tone)}><s.icon size={19} /></span>
        <div className="min-w-0"><p className="truncate text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(s.k)}</p><p className="truncate text-xl font-bold tracking-tight text-slate-900">{s.v}</p></div>
      </div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <h3 className="mb-4 text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Work details")}</h3>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
            {[["Workshop / garage", text("workshop")], ["Mechanic", text("mechanic")], ["Type of work", text("category") ? t(JOB_CATEGORIES[text("category")] ?? text("category")) : ""], ["Service date", day(row.scheduled_on)], ["Completed on", row.completed_on ? day(row.completed_on) : ""], ["Last updated", row.updated_at ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(String(row.updated_at))) : ""]].map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-500">{t(k)}</dt><dd className="mt-0.5 truncate text-sm font-semibold text-slate-900">{v || "—"}</dd></div>)}
          </dl>
        </section>
        {parseTyres(row.tyres).length > 0 && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5"><h3 className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Tyres")}</h3><span className="text-xs font-semibold text-slate-500">{t("{count} tyres", { count: parseTyres(row.tyres).length })}</span></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
            <thead><tr className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[.06em] text-slate-500"><th className="px-4 py-2.5 text-start">{t("Position")}</th><th className="px-4 py-2.5 text-start">{t("Work")}</th><th className="px-4 py-2.5 text-start">{t("Serial no.")}</th><th className="px-4 py-2.5 text-start">{t("Brand / size")}</th><th className="px-4 py-2.5 text-start">{t("Warranty")}</th><th className="px-4 py-2.5 text-end">{t("Price")}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{parseTyres(row.tyres).map((tyre, i) => { const w = tyreWarranty(tyre); return <tr key={i}>
              <td className="px-4 py-3 font-semibold text-slate-900">{t(tyre.position)}</td>
              <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t(TYRE_ACTIONS[tyre.action] ?? tyre.action)}</span></td>
              <td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-slate-900">{tyre.serial_no || "—"}</p>{tyre.old_serial_no && <p className="font-mono text-[11px] text-slate-400">{t("old")}: {tyre.old_serial_no}</p>}</td>
              <td className="px-4 py-3"><p className="text-slate-800">{tyre.brand || "—"}</p><p className="text-xs text-slate-500">{[tyre.size, tyre.tread_mm ? `${tyre.tread_mm} mm` : ""].filter(Boolean).join(" · ")}</p></td>
              <td className="px-4 py-3">{w ? <><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", w.tone)}>{w.days < 0 ? t("Expired") : t("{count} days left", { count: w.days })}</span><p className="mt-1 text-[11px] text-slate-500">{day(tyre.warranty_start)} → {day(tyre.warranty_end)}{tyre.warranty_km ? ` · ${Number(tyre.warranty_km).toLocaleString("en-PK")} km` : ""}</p></> : <span className="text-xs text-slate-400">{t("No warranty")}</span>}</td>
              <td className="px-4 py-3 text-end font-semibold tabular-nums text-slate-900">{tyre.price ? money(tyre.price) : "—"}</td>
            </tr>; })}</tbody>
          </table></div>
        </section>}
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Notes")}</h3>
          {text("notes") ? <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{text("notes")}</p> : <p className="text-sm text-slate-400">{t("No notes.")}</p>}
        </section>
      </div>
      <aside className="min-w-0 space-y-5 xl:self-start">
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <h3 className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Cost breakdown")}</h3>
          {parts + labour > 0 ? <>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100"><span className="h-full border-e-2 border-surface bg-indigo-500" style={{ width: `${(parts / (parts + labour)) * 100}%` }} /><span className="h-full bg-amber-500" style={{ width: `${(labour / (parts + labour)) * 100}%` }} /></div>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-indigo-500" /><span className="flex-1 text-slate-600">{t("Parts")}</span><b className="tabular-nums text-slate-900">{money(parts)}</b></li>
              <li className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-amber-500" /><span className="flex-1 text-slate-600">{t("Labour")}</span><b className="tabular-nums text-slate-900">{money(labour)}</b></li>
              <li className="flex items-center gap-2 border-t border-slate-100 pt-1.5"><span className="flex-1 font-semibold text-slate-700">{t("Parts + labour")}</span><b className="tabular-nums text-slate-900">{money(parts + labour)}</b></li>
            </ul>
          </> : <p className="mt-2 text-sm text-slate-400">{t("No parts / labour split entered.")}</p>}
          {status === "completed" && final !== null && final > 0 && <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"><CircleCheck size={14} />{t("Counted in Fuel & expenses for this truck.")}</p>}
        </section>
      </aside>
    </div>
  </div>;
}

const INVOICE_UI: Record<string, { label: string; pill: string; dot: string; bar: string }> = {
  draft: { label: "Draft", pill: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400", bar: "#94a3b8" },
  sent: { label: "Sent", pill: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500", bar: "#6366f1" },
  partial: { label: "Part paid", pill: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500", bar: "#f59e0b" },
  overdue: { label: "Overdue", pill: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500", bar: "#f43f5e" },
  paid: { label: "Paid", pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", bar: "#10b981" },
  void: { label: "Cancelled", pill: "bg-slate-100 text-slate-500 ring-slate-200", dot: "bg-slate-300", bar: "#cbd5e1" },
};
type InvoiceDetail = { items?: { shipment_id?: string; shipment_number: string; consignment_number: string; origin_city: string; destination_city: string; cargo_description: string; cargo_weight_tons: number; packages: number | null; delivered_at: string | null; created_at: string; registration_number: string | null; amount: number }[]; client_phone?: string | null; client_email?: string | null; client_contact?: string | null; client_code?: string };

/** One invoice: money, due date, bilties billed, payments and history. */
function InvoiceView({ row, activityVersion, onPrint, onEdit, onDelete, onStatus, onPaymentsChanged }: {
  row: RecordRow; activityVersion: number; onPrint: () => void; onEdit: () => void; onDelete: () => void;
  onStatus: (next: "sent" | "paid" | "void") => void; onPaymentsChanged: (summary: PaymentSummary) => void;
}) {
  const t = useT();
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [bilty, setBilty] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.get<InvoiceDetail>(`/api/print/invoice/${row.id}`).then((d) => { if (alive) setDetail(d); }).catch(() => { if (alive) setDetail({ items: [] }); });
    return () => { alive = false; };
  }, [row.id, row.amount_paid]);
  if (bilty) return <DocumentDialog kind="bilty" id={bilty} presentation="page" onClose={() => setBilty(null)} />;

  const text = (key: string) => String(row[key] ?? "");
  const status = text("status") || "draft";
  const ui = INVOICE_UI[status] ?? INVOICE_UI.draft;
  const total = Number(row.total_amount ?? 0); const subtotal = Number(row.subtotal ?? 0); const tax = Number(row.tax_amount ?? 0);
  const paid = Number(row.amount_paid ?? 0);
  const left = ["draft", "void"].includes(status) ? 0 : Math.max(0, Number(row.balance ?? total - paid));
  const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
  const taxRate = subtotal > 0 ? Math.round((tax / subtotal) * 1000) / 10 : 0;
  const dueDays = (() => { const d = text("due_on").slice(0, 10); if (!d) return null; const [y, m, dd] = d.split("-").map(Number); const [ty, tm, td] = isoToday().split("-").map(Number); return Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86_400_000); })();
  const open = ["sent", "overdue", "partial"].includes(status);
  const items = detail?.items ?? [];

  return <div className="w-full space-y-5">
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
      <div className="h-1" style={{ background: ui.bar }} />
      <div className="flex flex-col gap-5 p-5 sm:p-7 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">{text("invoice_number")}</span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", ui.pill)}><span className={cn("size-1.5 rounded-full", ui.dot)} />{t(ui.label)}</span>
            {open && dueDays !== null && dueDays < 0 && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">{t("{count} days late", { count: -dueDays })}</span>}
          </div>
          <a href={`/clients?view=${encodeURIComponent(text("client_id"))}`} className="mt-2 block truncate text-2xl font-bold tracking-tight text-slate-900 hover:text-(--fp-tx-0f5448) hover:underline sm:text-3xl">{text("client_name")}</a>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
            <span className="inline-flex items-center gap-1.5"><CalendarClock size={14} className="text-slate-400" />{t("Issued {date}", { date: day(row.issued_on) })}</span>
            <span className={cn("inline-flex items-center gap-1.5", open && dueDays !== null && dueDays < 0 && "font-semibold text-rose-600")}><Clock3 size={14} className="text-slate-400" />{t("Due {date}", { date: day(row.due_on) })}{open && dueDays !== null && dueDays >= 0 ? ` · ${dueDays === 0 ? t("today") : t("in {count} days", { count: dueDays })}` : ""}</span>
            <span className="inline-flex items-center gap-1.5"><ScrollText size={14} className="text-slate-400" />{Number(row.bilty_count) === 1 ? t("{count} bilty", { count: 1 }) : t("{count} bilties", { count: String(row.bilty_count ?? items.length) })}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {["draft", "void"].includes(status) && <button type="button" onClick={onDelete} aria-label={t("Delete")} title={t("Delete")} className="grid size-10 place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>}
          {status !== "void" && <button type="button" onClick={() => onStatus("void")} className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-rose-600 hover:bg-rose-50"><Ban size={15} />{t("Cancel invoice")}</button>}
          {status !== "void" && <button type="button" onClick={onEdit} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />{t("Edit")}</button>}
          <button type="button" onClick={onPrint} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Printer size={15} />{t("View / print")}</button>
          {status === "draft" && <button type="button" onClick={() => onStatus("sent")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm hover:bg-(--fp-bg-0b4239)"><Send size={15} />{t("Mark sent")}</button>}
          {open && <button type="button" onClick={() => onStatus("paid")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-solid px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-solid-strong"><CircleCheck size={15} />{t("Receive payment")}</button>}
        </div>
      </div>
      {/* money strip */}
      <div className="grid gap-px border-t border-slate-100 bg-slate-100 sm:grid-cols-3">
        {[
          { k: "Invoice total", v: money(total), tone: "text-slate-900" },
          { k: "Received", v: money(paid), tone: "text-emerald-700" },
          { k: "Left to pay", v: status === "void" ? "—" : left > 0 ? money(left) : t("Nothing"), tone: left > 0 ? "text-orange-600" : "text-emerald-700" },
        ].map((s) => <div key={s.k} className="bg-surface px-5 py-4 sm:px-7"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(s.k)}</p><p className={cn("mt-1 text-2xl font-bold tracking-tight", s.tone)}>{s.v}</p></div>)}
      </div>
      {status !== "void" && status !== "draft" && <div className="border-t border-slate-100 px-5 py-3 sm:px-7">
        <div className="flex h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
        <p className="mt-1 text-[11px] font-medium text-slate-500">{t("{pct}% received", { pct })}</p>
      </div>}
    </section>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5"><h3 className="text-[15px] font-semibold text-slate-900">{t("Bilties on this invoice")}</h3><span className="text-xs font-semibold text-slate-500">{items.length}</span></div>
          {!detail ? <p className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><RefreshCw size={14} className="animate-spin" />{t("Loading")}</p>
          : items.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
            <thead><tr className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[.06em] text-slate-500"><th className="px-5 py-2.5 text-start">{t("Bilty")}</th><th className="px-3 py-2.5 text-start">{t("Route")}</th><th className="px-3 py-2.5 text-start">{t("Goods")}</th><th className="px-3 py-2.5 text-start">{t("Delivered")}</th><th className="px-5 py-2.5 text-end">{t("Charges")}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{items.map((it) => <tr key={it.consignment_number} onClick={() => it.shipment_id && setBilty(it.shipment_id)} className={cn("transition", it.shipment_id && "cursor-pointer hover:bg-slate-50")}>
              <td className="px-5 py-3"><p className="font-mono text-xs font-semibold text-slate-900">{it.consignment_number}</p><p className="text-[11px] text-slate-400">{it.registration_number ?? it.shipment_number}</p></td>
              <td className="px-3 py-3 text-slate-700">{it.origin_city} → {it.destination_city}</td>
              <td className="px-3 py-3"><p className="truncate text-slate-700">{it.cargo_description || "—"}</p><p className="text-[11px] text-slate-400">{Number(it.cargo_weight_tons) > 0 ? `${Number(it.cargo_weight_tons)} t` : ""}{it.packages ? ` · ${it.packages} nag` : ""}</p></td>
              <td className="px-3 py-3 text-slate-600">{day(it.delivered_at ?? it.created_at)}</td>
              <td className="px-5 py-3 text-end font-semibold tabular-nums text-slate-900">{money(it.amount)}</td>
            </tr>)}</tbody>
          </table></div> : <p className="py-8 text-center text-sm text-slate-400">{t("No bilties found for this invoice.")}</p>}
        </section>
        {status !== "draft" && <InvoicePayments key={`${row.id}-${row.amount_paid}`} invoiceId={row.id} total={total} onChanged={onPaymentsChanged} />}
        <ActivityHistory key={`${row.id}-${activityVersion}`} entity="invoice" id={row.id} />
      </div>
      <aside className="min-w-0 space-y-5 xl:sticky xl:top-24 xl:self-start">
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <h3 className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Amount")}</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">{t("Amount before tax")}</dt><dd className="font-semibold text-slate-900">{money(subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">{t("Sales tax")} ({taxRate}%)</dt><dd className="font-semibold text-slate-900">{money(tax)}</dd></div>
            <div className="flex items-baseline justify-between border-t border-slate-100 pt-2"><dt className="font-semibold text-slate-900">{t("Total")}</dt><dd className="text-xl font-bold text-slate-900">{money(total)}</dd></div>
          </dl>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400" dir="ltr">{rupeesInWords(total)}</p>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <h3 className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Customer")}</h3>
          <a href={`/clients?view=${encodeURIComponent(text("client_id"))}`} className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-slate-300 hover:bg-slate-50">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{initialsOf(text("client_name"))}</span>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{text("client_name")}</span><span className="block truncate text-xs text-slate-500">{[detail?.client_contact, detail?.client_phone].filter(Boolean).join(" · ") || t("{count} credit days", { count: String(row.payment_terms_days ?? "") })}</span></span>
          </a>
        </section>
      </aside>
    </div>
  </div>;
}

type ClientSummary = { billed: number; received: number; entries: { date: string; kind: "invoice" | "payment"; number: string; debit: number; credit: number; invoice_id: string }[]; unpaid_invoices: { id: string; invoice_number: string; due_on: string; balance: number; days_late: number }[] };
const BILLED_COLOR = "#4f46e5"; const RECEIVED_COLOR = "#10b981";
const AGING = [
  { key: "current", label: "Not due yet", test: (d: number) => d <= 0, color: "#94a3b8" },
  { key: "d30", label: "1–30 days late", test: (d: number) => d > 0 && d <= 30, color: "#f59e0b" },
  { key: "d60", label: "31–60 days late", test: (d: number) => d > 30 && d <= 60, color: "#f97316" },
  { key: "d90", label: "61–90 days late", test: (d: number) => d > 60 && d <= 90, color: "#ef4444" },
  { key: "d90p", label: "90+ days late", test: (d: number) => d > 90, color: "#b91c1c" },
];

function ClientView({ row, item, onEdit, onStatement, onDelete }: { row: RecordRow; item: string; onEdit: () => void; onStatement: () => void; onDelete: () => void }) {
  const t = useT();
  const [summary, setSummary] = useState<ClientSummary | null>(null);
  const [doc, setDoc] = useState<{ id: string; receipt: boolean } | null>(null);
  const [activity, setActivity] = useState<"all" | "invoice" | "payment">("all");
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const year = new Date().getFullYear();
    const params = new URLSearchParams({ from: `${year}-01-01`, to: isoToday() });
    api.get<ClientSummary>(`/api/crm/clients/${row.id}/statement?${params}`).then((data) => { if (alive) setSummary(data); }).catch(() => { if (alive) setSummary({ billed: 0, received: 0, entries: [], unpaid_invoices: [] }); });
    return () => { alive = false; };
  }, [row.id]);
  if (doc) return <DocumentDialog kind="invoice" id={doc.id} initialView={doc.receipt ? "receipt" : "invoice"} presentation="page" onClose={() => setDoc(null)} />;

  const text = (key: string) => String(row[key] ?? "");
  const balance = Number(row.balance_due ?? row.outstanding ?? 0);
  const limit = Number(row.credit_limit ?? 0);
  const use = limit > 0 ? Math.min(100, Math.round((balance / limit) * 100)) : null;
  const active = row.active !== false;
  const unpaid = summary?.unpaid_invoices ?? [];
  const late = unpaid.filter((u) => u.days_late > 0);
  const entries = summary?.entries ?? [];
  const recent = [...entries].reverse().filter((e) => activity === "all" || e.kind === activity).slice(0, 10);
  const useTone = use === null ? "#0f5448" : use >= 100 ? "#e11d48" : use >= 80 ? "#d97706" : "#0f5448";

  // Billed vs received per month this year (only months so far).
  const monthNow = new Date().getMonth();
  const months = Array.from({ length: monthNow + 1 }, (_, m) => {
    const key = `${new Date().getFullYear()}-${String(m + 1).padStart(2, "0")}`;
    const rows = entries.filter((e) => e.date.startsWith(key));
    return { m, label: new Intl.DateTimeFormat("en-PK", { month: "short" }).format(new Date(2026, m, 1)), billed: rows.reduce((s, e) => s + e.debit, 0), received: rows.reduce((s, e) => s + e.credit, 0) };
  });
  const peak = Math.max(1, ...months.flatMap((m) => [m.billed, m.received]));
  // Unpaid money by how late it is.
  const aging = AGING.map((b) => ({ ...b, amount: unpaid.filter((u) => b.test(u.days_late)).reduce((s, u) => s + Number(u.balance), 0), count: unpaid.filter((u) => b.test(u.days_late)).length }));
  const unpaidTotal = aging.reduce((s, b) => s + b.amount, 0);
  const collectRate = summary && summary.billed > 0 ? Math.round((summary.received / summary.billed) * 100) : null;
  const copy = (value: string, label: string) => { void navigator.clipboard.writeText(value).then(() => toast.success(label, { description: value })); };

  return <div className="w-full space-y-5">
    {/* hero */}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
      <div className="relative bg-gradient-to-r from-slate-50 via-surface to-indigo-50/40 p-5 sm:p-7">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-indigo-solid text-xl font-bold text-white shadow-[0_8px_20px_-6px_rgba(79,70,229,.55)]">{initialsOf(text("name"))}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">{text("code")}</span><Badge tone={active ? "success" : "danger"}>{active ? t("Active") : t("Inactive")}</Badge>{late.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200"><AlertTriangle size={11} />{t("{count} late", { count: late.length })}</span>}</div>
              <h3 className="mt-1.5 truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{text("name")}</h3>
              <p className="mt-1 text-sm text-slate-500">{t("Customer since {date}", { date: day(row.created_at) })}</p>
            </div>
          </div>
          {/* credit ring */}
          <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-surface px-4 py-3">
            <div className="relative grid size-16 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${useTone} ${(use ?? 0) * 3.6}deg, #f1f5f9 0deg)` }}>
              <div className="grid size-12 place-items-center rounded-full bg-surface text-xs font-bold" style={{ color: useTone }}>{use === null ? "—" : `${use}%`}</div>
            </div>
            <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Balance due")}</p><p className={cn("text-xl font-bold tracking-tight", balance > 0 ? "text-orange-600" : "text-emerald-700")}>{money(balance)}</p><p className="text-[11px] text-slate-400">{limit ? t("of {amount} limit", { amount: money(limit) }) : t("No credit limit")}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onDelete} aria-label={t("Delete")} title={t("Delete")} className="grid size-10 place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
            <button type="button" onClick={onEdit} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />{t("Edit {item}", { item })}</button>
            <button type="button" onClick={onStatement} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm hover:bg-(--fp-bg-0b4239)"><BookOpenText size={15} />{t("Statement (khata)")}</button>
          </div>
        </div>
      </div>
      {/* contact strip */}
      <div className="grid divide-y divide-slate-100 border-t border-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
        {[
          { icon: UserRound, k: "Contact person", v: text("contact_name") },
          { icon: Phone, k: "Phone", v: text("phone"), href: text("phone") ? `tel:${text("phone").replace(/\s/g, "")}` : undefined, copy: true },
          { icon: Mail, k: "Email", v: text("email"), href: text("email") ? `mailto:${text("email")}` : undefined, copy: true },
          { icon: CalendarClock, k: "Credit terms", v: Number(text("payment_terms_days")) > 0 ? t("{count} days", { count: text("payment_terms_days") }) : t("Cash") },
        ].map((c) => <div key={c.k} className="group flex min-w-0 items-center gap-3 px-5 py-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><c.icon size={15} /></span>
          <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-slate-400">{t(c.k)}</p>{c.v ? (c.href ? <a href={c.href} className="block truncate text-sm font-semibold text-slate-900 hover:text-(--fp-tx-0f5448) hover:underline">{c.v}</a> : <p className="truncate text-sm font-semibold text-slate-900">{c.v}</p>) : <p className="text-sm text-slate-300">—</p>}</div>
          {c.copy && c.v && <button type="button" onClick={() => copy(c.v, t("Copied"))} aria-label={t("Copy")} title={t("Copy")} className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 opacity-0 transition hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100"><Copy size={13} /></button>}
        </div>)}
      </div>
    </section>

    {/* numbers */}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { icon: FileText, tone: "bg-indigo-50 text-indigo-600", k: "Billed this year", v: summary ? money(summary.billed) : "…", sub: t("{count} invoices", { count: entries.filter((e) => e.kind === "invoice").length }) },
        { icon: WalletCards, tone: "bg-emerald-50 text-emerald-600", k: "Received this year", v: summary ? money(summary.received) : "…", sub: t("{count} payments", { count: entries.filter((e) => e.kind === "payment").length }) },
        { icon: Gauge, tone: "bg-sky-50 text-sky-600", k: "Collection rate", v: collectRate === null ? "—" : `${collectRate}%`, sub: t("received ÷ billed this year") },
        { icon: AlertTriangle, tone: late.length ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-500", k: "Late money", v: money(late.reduce((s, u) => s + Number(u.balance), 0)), sub: t("{count} invoices late", { count: late.length }) },
      ].map((s) => <div key={s.k} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface p-4">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", s.tone)}><s.icon size={19} /></span>
        <div className="min-w-0"><p className="truncate text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(s.k)}</p><p className="truncate text-xl font-bold tracking-tight text-slate-900">{s.v}</p><p className="truncate text-[11px] text-slate-400">{s.sub}</p></div>
      </div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-5">
        {/* billed vs received by month */}
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="text-[15px] font-semibold text-slate-900">{t("Billed vs received")}</h3><p className="text-xs text-slate-500">{t("Each month this year")}</p></div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="size-2.5 rounded-sm" style={{ background: BILLED_COLOR }} />{t("Billed")} <b className="text-slate-900">{summary ? money(summary.billed) : "…"}</b></span>
              <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="size-2.5 rounded-sm" style={{ background: RECEIVED_COLOR }} />{t("Received")} <b className="text-slate-900">{summary ? money(summary.received) : "…"}</b></span>
            </div>
          </div>
          <div className="relative mt-5">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-40 border-b border-slate-200">{[0.25, 0.5, 0.75].map((f) => <div key={f} className="absolute inset-x-0 border-t border-dashed border-slate-100" style={{ top: `${(1 - f) * 100}%` }} />)}</div>
            <div className="relative flex h-40 items-end gap-2">
              {months.map((m) => <div key={m.m} onMouseEnter={() => setHoverMonth(m.m)} onMouseLeave={() => setHoverMonth(null)} className="relative flex h-full flex-1 items-end justify-center gap-[2px] rounded-md hover:bg-slate-50">
                <span className="w-full max-w-[18px] rounded-t-[4px]" style={{ height: `${(m.billed / peak) * 100}%`, background: BILLED_COLOR, minHeight: m.billed ? 2 : 0 }} />
                <span className="w-full max-w-[18px] rounded-t-[4px]" style={{ height: `${(m.received / peak) * 100}%`, background: RECEIVED_COLOR, minHeight: m.received ? 2 : 0 }} />
                {hoverMonth === m.m && <div className="pointer-events-none absolute bottom-full z-10 mb-2 w-40 rounded-xl border border-slate-200 bg-surface p-2.5 text-xs shadow-lg">
                  <p className="font-semibold text-slate-900">{m.label}</p>
                  <p className="mt-1 flex justify-between gap-2 text-slate-600"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: BILLED_COLOR }} />{t("Billed")}</span><b className="text-slate-900">{money(m.billed)}</b></p>
                  <p className="flex justify-between gap-2 text-slate-600"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: RECEIVED_COLOR }} />{t("Received")}</span><b className="text-slate-900">{money(m.received)}</b></p>
                </div>}
              </div>)}
            </div>
            <div className="mt-1.5 flex gap-2">{months.map((m) => <span key={m.m} className="flex-1 text-center text-[10px] font-medium text-slate-400">{m.label}</span>)}</div>
          </div>
        </section>

        {/* activity */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
            <h3 className="text-[15px] font-semibold text-slate-900">{t("Recent activity")}</h3>
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">{([["all", "All"], ["invoice", "Invoices"], ["payment", "Payments"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setActivity(k)} className={cn("rounded-md px-2.5 py-1", activity === k ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>{t(l)}</button>)}</div>
              <button type="button" onClick={onStatement} className="text-xs font-semibold text-(--fp-tx-0f5448) hover:underline">{t("Full statement")}</button>
            </div>
          </div>
          {!summary ? <p className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><RefreshCw size={14} className="animate-spin" />{t("Loading")}</p>
          : recent.length ? <ol className="relative px-5 py-4">
            {recent.map((e, i) => <li key={`${e.kind}-${e.number}`} className="relative flex gap-4 pb-4 last:pb-0">
              {i < recent.length - 1 && <span className="absolute start-[17px] top-9 bottom-0 w-px bg-slate-200" />}
              <span className={cn("relative z-10 grid size-9 shrink-0 place-items-center rounded-full ring-4 ring-surface", e.kind === "invoice" ? "bg-indigo-50 text-indigo-600" : "bg-emerald-50 text-emerald-600")}>{e.kind === "invoice" ? <FileText size={15} /> : <WalletCards size={15} />}</span>
              <button type="button" onClick={() => setDoc({ id: e.invoice_id, receipt: e.kind === "payment" })} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-start transition hover:border-slate-300 hover:bg-slate-50">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{e.kind === "invoice" ? t("Invoice {number}", { number: e.number }) : t("Payment {number}", { number: e.number })}</span><span className="block text-xs text-slate-500">{day(e.date)}</span></span>
                <span className={cn("shrink-0 text-sm font-bold tabular-nums", e.kind === "invoice" ? "text-slate-900" : "text-emerald-700")}>{e.kind === "invoice" ? money(e.debit) : `− ${money(e.credit)}`}</span>
                <Eye size={14} className="shrink-0 text-slate-300" />
              </button>
            </li>)}
          </ol> : <p className="py-10 text-center text-sm text-slate-400">{t("No invoices or payments this year.")}</p>}
        </section>
      </div>

      <aside className="min-w-0 space-y-5 xl:sticky xl:top-24 xl:self-start">
        {/* aging */}
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <div className="flex items-baseline justify-between gap-3"><h3 className="text-[15px] font-semibold text-slate-900">{t("Unpaid by age")}</h3><p className="text-sm font-bold text-slate-900">{money(unpaidTotal)}</p></div>
          {unpaidTotal > 0 ? <>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">{aging.filter((b) => b.amount > 0).map((b) => <span key={b.key} title={`${t(b.label)}: ${money(b.amount)}`} className="h-full border-e-2 border-surface last:border-e-0" style={{ width: `${(b.amount / unpaidTotal) * 100}%`, background: b.color }} />)}</div>
            <ul className="mt-3 space-y-1.5 text-xs">{aging.map((b) => <li key={b.key} className={cn("flex items-center gap-2", !b.amount && "opacity-40")}><span className="size-2.5 shrink-0 rounded-sm" style={{ background: b.color }} /><span className="flex-1 text-slate-600">{t(b.label)}{b.count ? <span className="text-slate-400"> · {b.count}</span> : null}</span><b className="tabular-nums text-slate-900">{money(b.amount)}</b></li>)}</ul>
          </> : <p className="mt-3 flex items-center gap-2 text-sm text-emerald-700"><CircleCheck size={15} />{t("Nothing unpaid")}</p>}
        </section>

        {/* unpaid list */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3"><h3 className="text-[15px] font-semibold text-slate-900">{t("Unpaid invoices")}</h3><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{unpaid.length}</span></div>
          {!summary ? <p className="py-8 text-center text-sm text-slate-400">…</p>
          : unpaid.length ? <ul className="scrollbar-thin max-h-[420px] divide-y divide-slate-100 overflow-y-auto">{[...unpaid].sort((a, b) => b.days_late - a.days_late).map((u) => <li key={u.id}>
            <button type="button" onClick={() => setDoc({ id: u.id, receipt: false })} className="flex w-full items-center gap-3 px-5 py-3 text-start transition hover:bg-slate-50">
              <span className={cn("h-9 w-1 shrink-0 rounded-full", u.days_late > 90 ? "bg-red-solid-strong" : u.days_late > 60 ? "bg-red-500" : u.days_late > 30 ? "bg-orange-500" : u.days_late > 0 ? "bg-amber-500" : "bg-slate-300")} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{u.invoice_number}</span><span className="block text-xs text-slate-500">{t("due {date}", { date: day(u.due_on) })}{u.days_late > 0 && <span className="ms-1 font-semibold text-rose-600">· {t("{count} days late", { count: u.days_late })}</span>}</span></span>
              <span className="shrink-0 text-sm font-bold tabular-nums text-slate-900">{money(u.balance)}</span>
            </button>
          </li>)}</ul> : <p className="flex items-center justify-center gap-2 py-8 text-sm text-emerald-700"><CircleCheck size={15} />{t("Nothing unpaid")}</p>}
        </section>
      </aside>
    </div>
  </div>;
}

function DriverForm({ fields, form, setForm, editing, saving, item, onSubmit, onCancel, photo, onPhoto }: {
  fields: Field[]; form: Record<string, string | number>; setForm: (next: Record<string, string | number>) => void;
  editing: boolean; saving: boolean; item: string; onSubmit: (event: React.FormEvent) => void; onCancel: () => void;
  photo: string | null; onPhoto: (change: PhotoChange) => void;
}) {
  const t = useT();
  const [photoPreview, setPhotoPreview] = useState<string | null>(photo);
  const value = (key: string) => String(form[key] ?? "");
  const set = (key: string, next: string) => setForm({ ...form, [key]: next });
  const field = (key: string) => fields.find((f) => f.key === key)!;
  const input = (key: string, extra?: Partial<React.ComponentProps<typeof FloatingInput>>) => {
    const f = field(key);
    return <FloatingInput required={f.required} type={f.type ?? "text"} label={t(f.label)} placeholder={f.example && t(f.example)} value={value(key)} onChange={(e) => set(key, e.target.value)} {...extra} />;
  };
  const required = fields.filter((f) => f.required);
  const filled = required.filter((f) => value(f.key).trim() !== "").length;
  const progress = Math.round((filled / Math.max(required.length, 1)) * 100);
  const status = value("status"); const statusField = field("status");
  const chip = (on: boolean) => cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold transition", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white" : "border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2) hover:text-(--fp-tx-0f5448)");
  const preview: DriverCardData = {
    employee_code: value("employee_code") || "DRV-000000", name: value("name") || t("Driver name"), phone: value("phone") || "—", cnic: value("cnic"),
    license_number: value("license_number") || "—", license_type: value("license_type"), license_expires_on: value("license_expires_on") || null, company_name: t("Your company"),
    photo_url: photoPreview,
  };

  return <form onSubmit={onSubmit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
    <div className="grid content-start gap-5 2xl:grid-cols-2">
      <FormSection icon={UserRound} step={1} title={t("Personal details")} hint={t("Name and contact as on the CNIC.")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><DriverPhotoField current={photo} name={value("name")} disabled={saving} onChange={(change, preview) => { onPhoto(change); setPhotoPreview(preview); }} /></div>
          {editing && <div className="sm:col-span-2"><FloatingInput readOnly tabIndex={-1} label={t("Staff code")} hint={t("Made automatically")} value={value("employee_code")} className="cursor-default bg-(--fp-bg-f4f8f6) font-mono text-(--fp-tx-54736b)" /></div>}
          <div className="sm:col-span-2">{input("name", { leftIcon: <UserRound size={16} /> })}</div>
          {input("phone", { type: "tel", inputMode: "tel", leftIcon: <Phone size={16} /> })}
          {input("cnic", { inputMode: "numeric", onChange: (e) => set("cnic", maskCnic(e.target.value)), leftIcon: <IdCard size={16} />, className: "font-mono tracking-[.04em]" })}
        </div>
      </FormSection>

      <FormSection icon={IdCard} step={2} title={t("Driving licence")} hint={t("You get a reminder before the licence expires.")} aside={<DueChip iso={value("license_expires_on")} t={t} />}>
        <div className="grid gap-4 sm:grid-cols-2">
          {input("license_number", { onChange: (e) => set("license_number", e.target.value.toUpperCase()), className: "uppercase font-mono tracking-[.04em]" })}
          {input("license_expires_on")}
          <div className="sm:col-span-2">
            {input("license_type", { onChange: (e) => set("license_type", e.target.value.toUpperCase()) })}
            <div className="mt-2 flex flex-wrap gap-1.5">{LICENSE_TYPES.map((type) => <button key={type} type="button" onClick={() => set("license_type", type.toUpperCase())} className={chip(value("license_type") === type.toUpperCase())}>{t(type)}</button>)}</div>
          </div>
        </div>
      </FormSection>

      <FormSection icon={CircleCheck} step={3} title={t("Duty status")} hint={t("Who is free shows up when you plan trips.")} className="2xl:col-span-2">
        <div role="radiogroup" aria-label={t("Status")} className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {(statusField.options ?? []).map((option) => {
            const tone = DRIVER_STATUS_TONE[option] ?? DRIVER_STATUS_TONE.available; const on = status === option;
            return <button key={option} type="button" role="radio" aria-checked={on} onClick={() => set("status", on ? "" : option)} className={cn("flex h-11 items-center gap-2 rounded-xl border-[1.5px] px-3 text-sm font-semibold transition", on ? tone.on : "border-(--fp-ln-d3e2dc) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2)")}>
              <span className={cn("size-2 rounded-full", tone.dot, !on && "opacity-60")} />{t(codeText(statusField.labelKind, option))}{on && <Check size={14} className="ms-auto" />}
            </button>;
          })}
        </div>
        {!status && !editing && <p className="mt-2 text-[11px] text-(--fp-tx-91a49f)">{t("Leave empty to start as Available.")}</p>}
      </FormSection>
    </div>

    <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
      <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-gradient-to-b from-(--fp-bg-eef6f3) to-surface p-5">
        <p className="mb-4 text-[10px] font-semibold uppercase tracking-[.14em] text-(--fp-tx-789088)">{t("ID card preview")}</p>
        <DriverIdCard data={preview} scale={1.05} />
      </div>
      <div className="space-y-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5">
        <div>
          <div className="mb-1.5 flex justify-between text-xs font-semibold"><span className="text-(--fp-tx-45665d)">{t("Required fields")}</span><span className="text-(--fp-tx-0f5448)">{filled}/{required.length}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><motion.div className="h-full rounded-full bg-(--fp-bg-0f5448)" animate={{ width: `${progress}%` }} transition={{ type: "spring", stiffness: 140, damping: 20 }} /></div>
        </div>
        {!editing && <p className="text-[11px] text-(--fp-tx-91a49f)">{t("The staff code is made automatically when you save.")}</p>}
        <div className="grid gap-2 border-t border-(--fp-ln-edf2ef) pt-4">
          <button disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
        </div>
      </div>
    </aside>
  </form>;
}

function DriverView({ row, item, onEdit, onDelete }: { row: RecordRow; item: string; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  const [card, setCard] = useState<DriverCardData | null>(null);
  const [cardError, setCardError] = useState("");
  const [photoVersion, setPhotoVersion] = useState<unknown>(row.photo_version);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoUrl = driverPhotoUrl(String(row.id), photoVersion);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const cancelCrop = useCallback(() => setCropFile(null), []);
  function changePhoto(file: File | undefined) {
    if (!file) return;
    const problem = photoProblem(file);
    if (problem) return void toast.error(t(problem));
    setCropFile(file);
  }
  async function uploadPhoto(blob: Blob) {
    setCropFile(null); setPhotoBusy(true);
    try {
      const saved = await api.putFile<{ photo_version: string }>(`/api/crm/drivers/${row.id}/photo`, blob);
      setPhotoVersion(saved.photo_version);
      toast.success(t("Photo updated"));
    } catch (error) { toast.error(error instanceof Error ? t(error.message) : t("Photo upload failed")); }
    finally { setPhotoBusy(false); }
  }
  useEffect(() => {
    let alive = true;
    api.get<DriverCardData & { created_at?: string }>(`/api/print/driver-card/${row.id}`)
      .then((data) => { if (alive) setCard({ ...data, issued_on: data.created_at ?? null }); })
      .catch((error) => { if (alive) setCardError(error instanceof Error ? error.message : t("Could not load the card")); });
    return () => { alive = false; };
  }, [row.id, t]);

  const text = (key: string) => String(row[key] ?? "");
  const safety = Math.max(0, Math.min(100, Math.round(Number(row.safety_score ?? 0))));
  const safetyTone = safety < 60 ? "#e11d48" : safety < 80 ? "#d97706" : "#0f5448";
  const hours = Number(row.current_hours ?? 0); const HOURS_LIMIT = 11;
  const licenceDays = daysUntil(text("license_expires_on"));
  const name = text("name");

  return <div className="w-full space-y-5">
    {card && <DriverCardPrintSheet data={{ ...card, photo_url: photoUrl }} />}
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-(--fp-bg-0f5448) via-(--fp-bg-0d4a40) to-(--fp-bg-0a352e) p-5 text-white shadow-[0_10px_40px_rgba(15,84,72,.25)] sm:p-7">
      <UserRound size={220} strokeWidth={0.8} className="pointer-events-none absolute -bottom-12 -end-6 text-white/[.06]" />
      <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-5">
          <button type="button" disabled={photoBusy} onClick={() => photoInput.current?.click()} title={t("Change photo")} aria-label={t("Change photo")}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); changePhoto(e.dataTransfer.files?.[0]); }}
            className="group relative grid h-20 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/15 text-2xl font-black ring-1 ring-white/25">
            {/* eslint-disable-next-line @next/next/no-img-element -- auth-protected API image */}
            {photoUrl ? <img src={photoUrl} alt={name} className="size-full object-cover" /> : name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("")}
            <span className={cn("absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition group-hover:opacity-100", photoBusy && "opacity-100")}>{photoBusy ? <RefreshCw size={18} className="animate-spin" /> : <Camera size={18} />}</span>
          </button>
          <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { changePhoto(e.target.files?.[0]); e.target.value = ""; }} />
          {cropFile && <PhotoCropDialog file={cropFile} onDone={(blob) => void uploadPhoto(blob)} onCancel={cancelCrop} />}
          <div className="min-w-0">
            <p className="font-mono text-xs font-bold tracking-[.14em] text-(--fp-tx-ffb08f)">{text("employee_code")}</p>
            <h3 className="mt-1 truncate text-2xl font-bold tracking-[-.02em]">{name}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              {statusBadge(row.status, "driver", t)}
              {text("license_type") && <span className="max-w-[160px] truncate rounded-full bg-white/10 px-2.5 py-1 font-semibold text-white/80">{text("license_type")}</span>}
              {licenceDays !== null && licenceDays <= 30 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 font-semibold text-fixed-amber-200"><AlertTriangle size={12} />{licenceDays < 0 ? t("Licence expired") : t("Licence expires soon")}</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {text("phone") && <a href={`tel:${text("phone").replace(/\s/g, "")}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/20"><Phone size={15} />{t("Call")}</a>}
          <button type="button" onClick={onDelete} aria-label={t("Delete")} title={t("Delete")} className="grid size-11 place-items-center rounded-xl bg-white/10 text-white/80 ring-1 ring-white/15 transition hover:bg-rose-500/80 hover:text-white"><Trash2 size={16} /></button>
          <button type="button" onClick={onEdit} className="inline-flex h-11 items-center gap-2 rounded-xl bg-surface px-5 text-sm font-bold text-(--fp-tx-0f5448) transition hover:bg-(--fp-bg-e8f5f1)"><Pencil size={15} />{t("Edit {item}", { item })}</button>
        </div>
      </div>
    </section>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,500px)]">
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center gap-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5">
            <div className="grid size-16 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${safetyTone} ${safety * 3.6}deg, #edf3f1 0deg)` }}>
              <div className="grid size-12 place-items-center rounded-full bg-surface text-sm font-black" style={{ color: safetyTone }}>{safety}</div>
            </div>
            <div><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Safety score")}</p><p className="mt-1 text-lg font-bold text-(--fp-tx-102d27)">{safety >= 80 ? t("Good") : safety >= 60 ? t("Needs care") : t("At risk")}</p><p className="text-xs text-(--fp-tx-91a49f)">{t("out of 100")}</p></div>
          </div>
          <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5">
            <div className="flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Clock3 size={20} /></span>
              <div><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Hours today")}</p><p className="mt-1 text-lg font-bold text-(--fp-tx-102d27)">{hours}h <span className="text-xs font-semibold text-(--fp-tx-91a49f)">/ {HOURS_LIMIT}h</span></p></div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", hours >= HOURS_LIMIT ? "bg-rose-500" : hours >= HOURS_LIMIT - 2 ? "bg-amber-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${Math.min(100, (hours / HOURS_LIMIT) * 100)}%` }} /></div>
          </div>
        </div>

        <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><IdCard size={18} /></span>
            <div><h3 className="text-[15px] font-bold text-(--fp-tx-102d27)">{t("Details")}</h3><p className="text-xs text-(--fp-tx-789088)">{t("Contact, CNIC and licence.")}</p></div>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
            {[
              { k: "Phone", v: text("phone") || "—", icon: Phone },
              { k: "CNIC", v: text("cnic") || "—", icon: IdCard },
              { k: "License number", v: text("license_number") || "—", icon: BadgeCheck },
              { k: "License type", v: text("license_type") || "—", icon: Truck },
            ].map((d) => <div key={d.k} className="flex items-center gap-3 rounded-xl border border-(--fp-ln-e6eeeb) bg-(--fp-bg-f8fbfa) p-3.5">
              <d.icon size={16} className="shrink-0 text-(--fp-tx-0f5448)" />
              <div className="min-w-0"><dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(d.k)}</dt><dd className="truncate text-sm font-bold text-(--fp-tx-31584f)">{d.v}</dd></div>
            </div>)}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-(--fp-ln-e6eeeb) bg-(--fp-bg-f8fbfa) p-3.5 sm:col-span-2 2xl:col-span-4">
              <div className="flex items-center gap-3"><CalendarClock size={16} className="text-(--fp-tx-0f5448)" /><div><dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("License expiry")}</dt><dd className={cn("text-sm font-bold", licenceDays !== null && licenceDays < 0 ? "text-rose-600" : "text-(--fp-tx-31584f)")}>{day(row.license_expires_on)}</dd></div></div>
              <DueChip iso={text("license_expires_on")} t={t} />
            </div>
          </dl>
        </section>
      </div>

      <section className="min-w-0 rounded-2xl border border-(--fp-ln-dce8e3) bg-gradient-to-b from-(--fp-bg-eef6f3) to-surface p-4 sm:p-6 xl:sticky xl:top-24 xl:self-start">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-[15px] font-bold text-(--fp-tx-102d27)">{t("Driver ID card")}</h3><p className="text-xs text-(--fp-tx-789088)">{t("Prints front and back at real card size.")}</p></div>
          <button type="button" disabled={!card} onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50"><Printer size={15} />{t("Print card")}</button>
        </div>
        <div className="flex min-h-[240px] items-center justify-center">
          {card ? <DriverIdCard data={{ ...card, photo_url: photoUrl }} scale={1.35} />
            : cardError ? <p className="text-sm font-semibold text-rose-600">{cardError}</p>
            : <RefreshCw size={20} className="animate-spin text-(--fp-tx-8aa098)" />}
        </div>
      </section>
    </div>
  </div>;
}

function VehicleView({ row, item, onEdit, onDelete }: { row: RecordRow; item: string; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  const text = (key: string) => String(row[key] ?? "");
  const title = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
  const fuel = Math.max(0, Math.min(100, Math.round(Number(row.fuel_level ?? 0))));
  const fuelTone = fuel < 25 ? "#e11d48" : fuel < 50 ? "#d97706" : "#0f5448";
  const papers = [
    { key: "next_service_on", label: "Next service", icon: Wrench },
    { key: "insurance_expires_on", label: "Insurance", icon: ShieldCheck },
    { key: "fitness_expires_on", label: "Fitness certificate", icon: BadgeCheck },
  ];
  const attention = papers.filter((p) => { const d = daysUntil(text(p.key)); return d !== null && d <= 30; }).length;
  const stats = [
    { icon: Gauge, label: "Capacity", value: `${Number(row.capacity_tons ?? 0)} t`, sub: text("vehicle_type") || "—" },
    { icon: MapPin, label: "Location", value: text("current_location") || t("Not reported"), sub: row.latitude && row.longitude ? `${Number(row.latitude).toFixed(4)}, ${Number(row.longitude).toFixed(4)}` : t("No GPS fix yet") },
    { icon: Route, label: "Odometer", value: `${new Intl.NumberFormat("en-PK").format(Number(row.odometer_km ?? 0))} km`, sub: t("Total distance") },
  ];

  return <div className="w-full space-y-5">
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-(--fp-bg-0f5448) via-(--fp-bg-0d4a40) to-(--fp-bg-0a352e) p-5 text-white shadow-[0_10px_40px_rgba(15,84,72,.25)] sm:p-7">
      <Truck size={220} strokeWidth={0.8} className="pointer-events-none absolute -bottom-10 -end-6 text-white/[.06]" />
      <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-5">
          <span className="hidden size-16 shrink-0 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15 sm:grid"><Truck size={30} /></span>
          <div className="min-w-0">
            <div className="inline-flex max-w-full truncate rounded-lg border-2 border-(--fp-ln-102d27) bg-surface px-3 py-1 font-mono text-lg font-black sm:text-xl tracking-[.14em] text-(--fp-tx-102d27) shadow">{text("registration_number")}</div>
            <h3 className="mt-3 truncate text-2xl font-bold tracking-[-.02em]">{title(`${text("make")} ${text("model")}`)}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/75">
              {statusBadge(row.status, "vehicle", t)}
              {text("vehicle_type") && <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold">{text("vehicle_type")}</span>}
              {attention > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 font-semibold text-fixed-amber-200"><AlertTriangle size={12} />{t("{count} need attention", { count: String(attention) })}</span>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onDelete} aria-label={t("Delete")} title={t("Delete")} className="grid size-11 place-items-center rounded-xl bg-white/10 text-white/80 ring-1 ring-white/15 transition hover:bg-rose-500/80 hover:text-white"><Trash2 size={16} /></button>
          <button type="button" onClick={onEdit} className="inline-flex h-11 items-center gap-2 rounded-xl bg-surface px-5 text-sm font-bold text-(--fp-tx-0f5448) transition hover:bg-(--fp-bg-e8f5f1)"><Pencil size={15} />{t("Edit {item}", { item })}</button>
        </div>
      </div>
    </section>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="flex items-center gap-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5">
        <div className="relative grid size-16 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${fuelTone} ${fuel * 3.6}deg, #edf3f1 0deg)` }}>
          <div className="grid size-12 place-items-center rounded-full bg-surface"><Fuel size={18} style={{ color: fuelTone }} /></div>
        </div>
        <div><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Fuel")}</p><p className="mt-1 text-2xl font-bold text-(--fp-tx-102d27)">{fuel}%</p><p className="text-xs text-(--fp-tx-91a49f)">{fuel < 25 ? t("Refuel soon") : t("Tank level")}</p></div>
      </div>
      {stats.map((s) => <div key={s.label} className="flex items-center gap-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><s.icon size={20} /></span>
        <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(s.label)}</p><p className="mt-1 truncate text-lg font-bold text-(--fp-tx-102d27)">{s.value}</p><p className="truncate text-xs text-(--fp-tx-91a49f)">{s.sub}</p></div>
      </div>)}
    </div>

    <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><CalendarClock size={18} /></span>
        <div><h3 className="text-[15px] font-bold text-(--fp-tx-102d27)">{t("Service & papers")}</h3><p className="text-xs text-(--fp-tx-789088)">{t("Due dates for service, insurance and fitness.")}</p></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {papers.map((p) => {
          const days = daysUntil(text(p.key));
          const bar = days === null ? "bg-(--fp-bg-d3e2dc)" : days < 0 ? "bg-rose-500" : days <= 30 ? "bg-amber-500" : "bg-emerald-500";
          const pct = days === null ? 0 : days < 0 ? 100 : Math.max(6, 100 - Math.min(days, 365) / 3.65);
          return <div key={p.key} className="rounded-xl border border-(--fp-ln-e6eeeb) bg-(--fp-bg-f8fbfa) p-4">
            <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-xs font-bold text-(--fp-tx-31584f)"><p.icon size={15} className="text-(--fp-tx-0f5448)" />{t(p.label)}</span><DueChip iso={text(p.key)} t={t} /></div>
            <p className="mt-3 text-lg font-bold text-(--fp-tx-102d27)">{day(row[p.key])}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--fp-bg-e6eeeb)"><div className={cn("h-full rounded-full", bar)} style={{ width: `${pct}%` }} /></div>
          </div>;
        })}
      </div>
    </section>

    <div className="[&>section]:mt-0 [&>section]:bg-surface [&>section]:sm:p-6">
      <GpsDevicePanel vehicleId={row.id} registration={text("registration_number")} />
    </div>

    {(row.created_at || row.updated_at) && <p className="text-center text-xs text-(--fp-tx-91a49f)">
      {row.created_at ? t("Added {date}", { date: day(row.created_at) }) : ""}{row.created_at && row.updated_at ? " · " : ""}{row.updated_at ? t("Last updated {date}", { date: day(row.updated_at) }) : ""}
    </p>}
  </div>;
}

/**
 * Vehicles grid: fixed columns so rows line up, click a row to see the truck, edit / delete icons on the right,
 * and cards on phones.
 */
function VehicleGrid({ rows, loading, loadingMore, item, onOpen, onEdit, onDelete }: {
  rows: RecordRow[]; loading: boolean; loadingMore: boolean; item: string;
  onOpen: (row: RecordRow) => void; onEdit: (row: RecordRow) => void; onDelete: (row: RecordRow) => void;
}) {
  const t = useT();
  const today = isoToday();
  const iconButton = "grid size-9 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface transition";
  const open = (row: RecordRow) => ({
    tabIndex: 0,
    title: t("View details"),
    onClick: () => onOpen(row),
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(row); } },
  });
  const actions = (row: RecordRow) => (
    <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex w-max items-center gap-1.5">
      <button type="button" onClick={() => onEdit(row)} aria-label={t("Edit")} title={t("Edit")} className={cn(iconButton, "text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-0f5448)")}><Pencil size={15} /></button>
      <button type="button" onClick={() => onDelete(row)} aria-label={t("Delete")} title={t("Delete")} className={cn(iconButton, "text-(--fp-tx-9aa9a5) hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600")}><Trash2 size={15} /></button>
    </div>
  );
  const fuel = (row: RecordRow, bar = "w-full") => {
    const level = Math.max(0, Math.min(100, Math.round(Number(row.fuel_level ?? 0))));
    return <div className="flex items-center gap-2">
      <div className={cn("h-2 min-w-0 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)", bar)}><div className={cn("h-full rounded-full", level < 25 ? "bg-rose-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${level}%` }} /></div>
      <span className={cn("w-9 shrink-0 text-end text-xs font-semibold tabular-nums", level < 25 ? "text-rose-600" : "text-(--fp-tx-54736b)")}>{level}%</span>
    </div>;
  };
  const service = (row: RecordRow) => {
    const late = Boolean(row.next_service_on) && String(row.next_service_on).slice(0, 10) < today;
    return <span className={cn("whitespace-nowrap", late && "font-semibold text-rose-600")} title={late ? t("Service is overdue") : undefined}>{day(row.next_service_on)}</span>;
  };
  const capacity = (row: RecordRow) => `${Number(row.capacity_tons ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
  const empty = !loading && rows.length === 0;

  return <>
    {/* Compact screens: one card per truck */}
    <ul className="divide-y divide-(--fp-ln-edf2ef) 2xl:hidden">
      {rows.map((row) => <li key={row.id} {...open(row)} className="cursor-pointer space-y-3 px-4 py-4 outline-none transition hover:bg-(--fp-bg-f8fbfa) focus-visible:bg-(--fp-bg-f2f7f5)">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-(--fp-tx-153d34)">{String(row.registration_number ?? "—")}</p>
            <p className="mt-0.5 truncate text-xs text-(--fp-tx-89a099)">{[row.make, row.model].filter(Boolean).join(" ")} · {String(row.vehicle_type ?? "")}</p>
          </div>
          {statusBadge(row.status, "vehicle", t)}
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-(--fp-tx-54736b)">
          <span><span className="text-(--fp-tx-89a099)">{t("Capacity")}: </span><strong className="text-(--fp-tx-153d34)">{capacity(row)}</strong></span>
          <span className="text-end"><span className="text-(--fp-tx-89a099)">{t("Next service")}: </span>{service(row)}</span>
          <span className="col-span-2 truncate"><span className="text-(--fp-tx-89a099)">{t("Location")}: </span>{String(row.current_location ?? "—")}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">{fuel(row)}</div>
          {actions(row)}
        </div>
      </li>)}
      {empty && <li className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-(--fp-tx-a8bab5)" /><p className="mt-3 font-bold text-(--fp-tx-54736b)">{t("Nothing found")}</p><p className="mt-1 text-sm text-(--fp-tx-91a49f)">{t("Add a new {item} or change your search.", { item })}</p></li>}
      {loading && rows.length === 0 && <li className="py-12 text-center text-sm font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading")}</span></li>}
      {loadingMore && <li className="py-3 text-center text-xs font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></li>}
    </ul>

    {/* Wide screens: fixed columns so every row lines up */}
    <table className="hidden w-full table-fixed text-start 2xl:table">
      <colgroup>
        <col className="w-[15%]" />
        <col className="w-[16%]" />
        <col className="w-[9%]" />
        <col className="w-[14%]" />
        <col className="w-[18%]" />
        <col className="w-[12%]" />
        <col className="w-[8%]" />
        <col className="w-[8%]" />
      </colgroup>
      <thead className="sticky top-0 z-10">
        <tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">
          <th className="px-4 py-3.5 text-start align-middle lg:px-5">{t("Vehicle no.")}</th>
          <th className="px-3 py-3.5 text-start align-middle">{t("Brand / model")}</th>
          <th className="px-3 py-3.5 text-start align-middle">{t("Capacity")}</th>
          <th className="px-3 py-3.5 text-start align-middle">{t("Fuel")}</th>
          <th className="px-3 py-3.5 text-start align-middle">{t("Location")}</th>
          <th className="px-3 py-3.5 text-start align-middle">{t("Next service")}</th>
          <th className="px-3 py-3.5 text-start align-middle">{t("Status")}</th>
          <th className="px-4 py-3.5 text-start align-middle lg:px-5">{t("Actions")}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-(--fp-ln-edf2ef)">
        {rows.map((row) => <tr key={row.id} {...open(row)} className="group cursor-pointer outline-none transition hover:bg-(--fp-bg-f4f9f7) focus-visible:bg-(--fp-bg-eef6f3)">
          <td className="px-4 py-3.5 align-middle lg:px-5">
            <p className="truncate text-sm font-semibold text-(--fp-tx-153d34) group-hover:text-(--fp-tx-0f5448) group-hover:underline" title={String(row.registration_number ?? "")}>{String(row.registration_number ?? "—")}</p>
            <p className="mt-1 truncate text-xs text-(--fp-tx-89a099)" title={String(row.vehicle_type ?? "")}>{String(row.vehicle_type ?? "—")}</p>
          </td>
          <td className="px-3 py-3.5 align-middle">
            <p className="truncate text-[13px] font-bold text-(--fp-tx-46675e)">{String(row.make ?? "—")}</p>
            <p className="mt-1 truncate text-xs text-(--fp-tx-849b94)">{String(row.model ?? "")}</p>
          </td>
          <td className="whitespace-nowrap px-3 py-3.5 align-middle text-sm font-semibold text-(--fp-tx-153d34) tabular-nums">{capacity(row)}</td>
          <td className="px-3 py-3.5 align-middle">{fuel(row)}</td>
          <td className="px-3 py-3.5 align-middle"><p className="truncate text-[13px] font-semibold text-(--fp-tx-46675e)" title={String(row.current_location ?? "")}>{String(row.current_location ?? "—")}</p></td>
          <td className="px-3 py-3.5 align-middle text-[13px] font-semibold text-(--fp-tx-46675e)">{service(row)}</td>
          <td className="px-3 py-3.5 align-middle">{statusBadge(row.status, "vehicle", t)}</td>
          <td className="px-4 py-3.5 align-middle lg:px-5">{actions(row)}</td>
        </tr>)}
        {loading && rows.length === 0 && <tr><td colSpan={8} className="py-12 text-center text-sm font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading")}</span></td></tr>}
        {empty && <tr><td colSpan={8} className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-(--fp-tx-a8bab5)" /><p className="mt-3 font-bold text-(--fp-tx-54736b)">{t("Nothing found")}</p><p className="mt-1 text-sm text-(--fp-tx-91a49f)">{t("Add a new {item} or change your search.", { item })}</p></td></tr>}
        {loadingMore && <tr><td colSpan={8} className="py-3 text-center text-xs font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></td></tr>}
      </tbody>
    </table>
  </>;
}

/** The viewed invoice with the new paid amount / status after a payment was removed. */
function withPayment(row: RecordRow, summary: PaymentSummary): RecordRow {
  const total = Number(summary.total_amount), paid = Number(summary.amount_paid);
  const pastDue = Boolean(row.due_on) && String(row.due_on).slice(0, 10) < isoToday();
  const status = summary.status === "sent" ? (pastDue ? "overdue" : paid > 0 ? "partial" : "sent") : summary.status;
  return { ...row, status, amount_paid: paid, balance: Math.max(0, round2(total - paid)), paid_at: summary.paid_at };
}

/** Records money received on an invoice: the full amount or part of it (instalments), how it was paid, and optional proof. */
function InvoicePaymentForm({ invoice, onSaved, onCancel }: { invoice: RecordRow; onSaved: () => void; onCancel: () => void }) {
  const t = useT();
  const total = Number(invoice.total_amount ?? 0);
  const received = Number(invoice.amount_paid ?? 0);
  const owed = Math.max(0, round2(total - received));
  const [paidOn, setPaidOn] = useState(isoToday());
  const [amount, setAmount] = useState(String(owed));
  const [method, setMethod] = useState("bank");
  const [notes, setNotes] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [iban, setIban] = useState("");
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!paidOn) return void toast.error(t("Enter the payment date"));
    const value = Number(amount);
    if (!(value > 0)) return void toast.error(t("Enter the amount received"));
    if (value > owed) return void toast.error(t("Only {amount} is left to receive on this invoice", { amount: money(owed) }));
    const form = new FormData();
    form.set("paid_at", new Date(`${paidOn}T12:00:00`).toISOString());
    form.set("amount", String(value));
    form.set("method", method);
    form.set("notes", notes);
    form.set("payment_bank_name", bankName);
    form.set("payer_account_number", accountNumber);
    form.set("payer_iban", iban);
    form.set("payment_reference", reference);
    if (receipt) form.set("receipt", receipt);
    setSaving(true);
    try {
      await api.postForm(`/api/crm/invoices/${encodeURIComponent(invoice.id)}/payment`, form);
      toast.success(value >= owed ? t("Invoice fully paid") : t("Part payment saved"), { description: t("{amount} received · {left} left", { amount: money(value), left: money(round2(owed - value)) }) });
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not record payment"));
    } finally {
      setSaving(false);
    }
  }

  const value = Number(amount) || 0;
  const leftAfter = Math.max(0, round2(owed - value));
  const paidPct = total > 0 ? Math.min(100, ((received + Math.min(value, owed)) / total) * 100) : 0;
  const prevPct = total > 0 ? Math.min(100, (received / total) * 100) : 0;
  const methods = [["cash", Banknote], ["bank", Building2], ["cheque", FileText], ["online", Smartphone]] as const;
  const quick = [["Full", owed], ["Half", round2(owed / 2)]] as const;

  return <form onSubmit={submit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
    <div className="min-w-0 space-y-5">
      <InvoiceBlock n={1} icon={WalletCards} title={t("Amount & date")} hint={t("How much {customer} paid now.", { customer: String(invoice.client_name ?? t("the customer")) })}>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <FloatingInput required type="number" min={1} max={owed} step="0.01" label={t("Amount received (PKR)")} value={amount} onChange={(e) => setAmount(e.target.value)} leftIcon={<span className="text-xs font-bold">Rs</span>} className="text-base font-bold" />
          <FloatingInput required type="date" max={isoToday()} label={t("Payment date")} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {quick.map(([k, v]) => { const on = value === v; return <button key={k} type="button" onClick={() => setAmount(String(v))} className={cn("inline-flex h-7 items-center rounded-full border px-3 text-[11px] font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>{t(k)} · {money(v)}</button>; })}
          <span className={cn("ms-1 text-[11px] font-medium", value > owed ? "text-rose-600" : "text-slate-500")}>{value > owed ? t("Only {amount} is left to receive", { amount: money(owed) }) : value > 0 && value < owed ? t("Part payment: {left} will still be left", { left: money(leftAfter) }) : value >= owed && owed > 0 ? t("Full payment") : ""}</span>
        </div>
      </InvoiceBlock>

      <InvoiceBlock n={2} icon={Banknote} title={t("How it was paid")} hint={t("Bank details print on the payment receipt.")}>
        <div role="radiogroup" aria-label={t("How was it paid?")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {methods.map(([code, Icon]) => { const on = method === code; return <button key={code} type="button" role="radio" aria-checked={on} onClick={() => setMethod(code)} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-700 hover:border-slate-300")}><Icon size={15} />{t(label("payMethod", code))}</button>; })}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FloatingInput label={method === "cheque" ? t("Cheque number") : t("Reference / transaction ID")} placeholder={method === "online" ? t("e.g. JazzCash TID") : undefined} value={reference} onChange={(e) => setReference(e.target.value)} />
          {method !== "cash" && <FloatingInput label={t("Payer bank")} placeholder={t("e.g. HBL")} value={bankName} onChange={(e) => setBankName(e.target.value)} />}
          {method !== "cash" && <FloatingInput label={t("Payer account number")} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />}
          {method !== "cash" && <FloatingInput label={t("Payer IBAN")} placeholder={t("e.g. PK00BANK0000000000000000")} value={iban} onChange={(e) => setIban(e.target.value.toUpperCase())} className="font-mono" />}
          <FloatingInput label={t("Note (optional)")} placeholder={t("e.g. 2nd instalment, balance next week")} containerClassName={method === "cash" ? undefined : "sm:col-span-2"} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </InvoiceBlock>

      <InvoiceBlock n={3} icon={UploadCloud} title={t("Payment proof")} hint={t("Optional. A photo of the cheque, deposit slip or transfer screenshot.")}>
        <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-4 py-4 transition", receipt ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 hover:border-slate-400")}>
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-lg", receipt ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500")}>{receipt ? <Check size={18} /> : <UploadCloud size={18} />}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{receipt ? receipt.name : t("Click to upload proof")}</span><span className="block text-[11px] text-slate-500">{receipt ? `${Math.max(1, Math.round(receipt.size / 1024))} KB` : t("PDF, JPG or PNG up to 5 MB")}</span></span>
          {receipt && <button type="button" onClick={(e) => { e.preventDefault(); setReceipt(null); if (receiptInputRef.current) receiptInputRef.current.value = ""; }} aria-label={t("Remove file")} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-surface hover:text-rose-600"><X size={15} /></button>}
          <input ref={receiptInputRef} type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (file && (file.size > 5 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png"].includes(file.type))) { toast.error(t("Upload a PDF, JPG or PNG receipt up to 5 MB")); event.currentTarget.value = ""; setReceipt(null); return; }
              setReceipt(file);
            }} />
        </label>
      </InvoiceBlock>
    </div>

    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
        <div className="border-b border-slate-100 px-5 py-4">
          <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Payment for")}</p>
          <p className="mt-1 truncate text-lg font-bold text-slate-900">{String(invoice.client_name ?? "")}</p>
          <p className="font-mono text-xs text-slate-500">{String(invoice.invoice_number ?? "")}</p>
        </div>
        <div className="px-5 py-4">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
            <span className="h-full bg-emerald-solid" style={{ width: `${prevPct}%` }} />
            <span className="h-full bg-emerald-300" style={{ width: `${Math.max(0, paidPct - prevPct)}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">{t("{pct}% received after this payment", { pct: Math.round(paidPct) })}</p>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">{t("Invoice total")}</dt><dd className="font-semibold text-slate-900">{money(total)}</dd></div>
            <div className="flex justify-between"><dt className="flex items-center gap-1.5 text-slate-500"><span className="size-2 rounded-sm bg-emerald-solid" />{t("Already received")}</dt><dd className="font-semibold text-emerald-700">{money(received)}</dd></div>
            <div className="flex justify-between"><dt className="flex items-center gap-1.5 text-slate-500"><span className="size-2 rounded-sm bg-emerald-300" />{t("This payment")}</dt><dd className="font-bold text-slate-900">{money(value)}</dd></div>
            <div className="flex items-baseline justify-between border-t border-slate-100 pt-2"><dt className="font-semibold text-slate-700">{t("Left after this")}</dt><dd className={cn("text-xl font-bold", leftAfter > 0 ? "text-orange-600" : "text-emerald-700")}>{leftAfter > 0 ? money(leftAfter) : t("Fully paid")}</dd></div>
          </dl>
          {value > 0 && <p className="mt-2 text-[11px] leading-relaxed text-slate-400" dir="ltr">{rupeesInWords(value)}</p>}
        </div>
        <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <button disabled={saving || !(value > 0) || value > owed} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Record payment")}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
          <p className="text-center text-[11px] text-slate-400">{t("A payment receipt is made automatically.")}</p>
        </div>
      </div>
    </aside>
  </form>;
}

/** Invoice form: one customer, many delivered bilties, editable sales tax %. */
export function InvoiceForm({ editing, defaults, onSaved, onCancel, initialClientId, initialShipmentId }: { editing: RecordRow | null; defaults: { invoice_number: string; issued_on: string }; onSaved: (invoiceId?: string) => void; onCancel: () => void; initialClientId?: string; initialShipmentId?: string }) {
  const t = useT();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientId, setClientId] = useState(String(editing?.client_id ?? initialClientId ?? ""));
  const [shipments, setShipments] = useState<BillableShipment[]>([]);
  const [loadingShipments, setLoadingShipments] = useState(Boolean(editing || initialClientId));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [taxRate, setTaxRate] = useState(() => (editing ? (Number(editing.subtotal) > 0 ? String(round2((Number(editing.tax_amount) / Number(editing.subtotal)) * 100)) : "0") : String(DEFAULT_TAX_RATE)));
  const [issuedOn, setIssuedOn] = useState(editing ? String(editing.issued_on ?? "").slice(0, 10) : defaults.issued_on);
  const [dueOn, setDueOn] = useState(editing ? String(editing.due_on ?? "").slice(0, 10) : "");
  const [status, setStatus] = useState(editing ? (editing.status === "overdue" ? "sent" : String(editing.status ?? "draft")) : "draft");
  const [saving, setSaving] = useState(false);
  const latestClient = useRef(clientId);
  const [receiveNow, setReceiveNow] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [paymentDate, setPaymentDate] = useState(isoToday());
  const [paymentMethod, setPaymentMethod] = useState("bank");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentBank, setPaymentBank] = useState("");
  const [paymentAccount, setPaymentAccount] = useState("");
  const [paymentIban, setPaymentIban] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentProof, setPaymentProof] = useState<File | null>(null);
  const [billSearch, setBillSearch] = useState("");

  useEffect(() => {
    let alive = true;
    api.get<ClientOption[]>("/api/crm/invoices/customers").then((rows) => {
      if (!alive) return;
      setClients(rows);
      if (initialClientId && !editing && defaults.issued_on) {
        setDueOn(addDays(defaults.issued_on, rows.find((row) => row.id === initialClientId)?.payment_terms_days ?? 30));
      }
    }).catch((error) => toast.error(error instanceof Error ? error.message : t("Could not load customers")));
    return () => { alive = false; };
  }, [t, initialClientId, editing, defaults.issued_on]);
  // When editing, load the customer's open bilties plus this invoice's own (already ticked).
  useEffect(() => {
    const sourceClientId = editing?.client_id ?? initialClientId;
    if (!sourceClientId) return;
    let alive = true;
    const params = new URLSearchParams({ client_id: String(sourceClientId) });
    if (editing) params.set("invoice_id", editing.id);
    api.get<BillableShipment[]>(`/api/crm/invoices/billable?${params}`)
      .then((rows) => { if (!alive) return; setShipments(rows); setSelected(new Set(rows.filter((r) => r.selected || r.id === initialShipmentId).map((r) => r.id))); })
      .catch((error) => toast.error(error instanceof Error ? error.message : t("Could not load bilties")))
      .finally(() => { if (alive) setLoadingShipments(false); });
    return () => { alive = false; };
  }, [editing, initialClientId, initialShipmentId, t]);

  const customer = clients.find((c) => c.id === clientId);
  const termsOf = (id: string) => clients.find((c) => c.id === id)?.payment_terms_days ?? 30;
  async function pickClient(id: string) {
    setClientId(id); latestClient.current = id;
    setSelected(new Set()); setShipments([]);
    if (issuedOn) setDueOn(addDays(issuedOn, termsOf(id)));
    if (!id) return;
    setLoadingShipments(true);
    try {
      const params = new URLSearchParams({ client_id: id });
      if (editing && String(editing.client_id) === id) params.set("invoice_id", editing.id);
      const rows = await api.get<BillableShipment[]>(`/api/crm/invoices/billable?${params}`);
      if (latestClient.current !== id) return;
      setShipments(rows); setSelected(new Set(rows.filter((r) => r.selected).map((r) => r.id)));
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load bilties")); }
    finally { if (latestClient.current === id) setLoadingShipments(false); }
  }
  function changeIssued(value: string) {
    setIssuedOn(value);
    if (value && clientId) setDueOn(addDays(value, termsOf(clientId)));
  }
  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  }
  const allSelected = shipments.length > 0 && shipments.every((s) => selected.has(s.id));
  const subtotal = round2(shipments.filter((s) => selected.has(s.id)).reduce((sum, s) => sum + Number(s.freight_amount), 0));
  const rate = Number(taxRate);
  const rateOk = taxRate.trim() !== "" && Number.isFinite(rate) && rate >= 0 && rate <= 100;
  const tax = rateOk ? round2((subtotal * rate) / 100) : 0;
  const invoiceTotal = round2(subtotal + tax);
  const displayedPaymentAmount = amountTouched ? paymentAmount : invoiceTotal > 0 ? String(invoiceTotal) : "";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!clientId) return void toast.error(t("Select the customer"));
    if (!selected.size) return void toast.error(t("Tick at least one bilty"));
    if (!rateOk) return void toast.error(t("Sales tax % must be between 0 and 100"));
    if (!issuedOn || !dueOn) return void toast.error(t("Enter the invoice date and due date"));
    const received = Number(displayedPaymentAmount);
    if (receiveNow && (!(received > 0) || received > invoiceTotal)) return void toast.error(t("Enter an amount up to the invoice total"));
    if (receiveNow && (!paymentDate || paymentDate > isoToday())) return void toast.error(t("Enter a valid payment date"));
    setSaving(true);
    const payload = { client_id: clientId, shipment_ids: shipments.filter((s) => selected.has(s.id)).map((s) => s.id), tax_rate: rate, issued_on: issuedOn, due_on: dueOn, status };
    try {
      let saved: { id: string };
      if (!editing && receiveNow) {
        const form = new FormData();
        form.set("invoice", JSON.stringify({ ...payload, invoice_number: defaults.invoice_number || undefined }));
        form.set("payment", JSON.stringify({
          paid_at: new Date(`${paymentDate}T12:00:00`).toISOString(), amount: received, method: paymentMethod,
          payment_reference: paymentReference, payment_bank_name: paymentBank,
          payer_account_number: paymentAccount, payer_iban: paymentIban, notes: paymentNote,
        }));
        if (paymentProof) form.set("receipt", paymentProof);
        saved = await api.postForm<{ id: string }>("/api/crm/invoices/quick", form);
      } else {
        saved = editing
          ? await crmApi.update<{ id: string }>("invoices", editing.id, payload)
          : await crmApi.create<{ id: string }>("invoices", { ...payload, invoice_number: defaults.invoice_number || undefined });
      }
      toast.success(editing ? t("Invoice updated") : receiveNow ? t("Invoice and payment saved") : t("Invoice created"));
      onSaved(saved.id);
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Save failed")); }
    finally { setSaving(false); }
  }

  const customerOptions = clients.filter((c) => c.active !== false || c.id === clientId).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));
  if (editing && clientId && !customerOptions.some((o) => o.value === clientId)) customerOptions.unshift({ value: clientId, label: editing.client_name == null ? t("Current customer") : String(editing.client_name) });
  const statusCodes = editing?.status === "paid" ? ["paid"] : ["draft", "sent"];
  const statusOptions = statusCodes.map((code) => ({ value: code, label: t(label("invoice", code)) }));

  const received = Number(displayedPaymentAmount) || 0;
  const balance = round2(Math.max(0, invoiceTotal - (receiveNow ? received : 0)));
  const filtered = shipments.filter((s) => !billSearch.trim() || [s.consignment_number, s.shipment_number, s.origin_city, s.destination_city, s.cargo_description].some((v) => String(v ?? "").toLowerCase().includes(billSearch.trim().toLowerCase())));
  const methods = [["cash", Banknote], ["bank", Building2], ["cheque", FileText], ["online", Smartphone]] as const;

  return <form onSubmit={save} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
    <div className="min-w-0 space-y-5">
      {/* 1. customer & dates */}
      <InvoiceBlock n={1} icon={Building2} title={t("Customer & dates")} hint={t("Who is billed and when payment is due.")}
        aside={<span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">{editing ? String(editing.invoice_number ?? "") : defaults.invoice_number || t("No. made on save")}</span>}>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2"><CustomSelect required label={t("Customer")} placeholder={t("Select the customer to bill")} value={clientId} onValueChange={pickClient} options={customerOptions} /></div>
          <FloatingInput required type="date" label={t("Invoice date")} value={issuedOn} onChange={(e) => changeIssued(e.target.value)} />
          <FloatingInput required type="date" label={t("Due date")} value={dueOn} onChange={(e) => setDueOn(e.target.value)} hint={customer ? t("Invoice date + {days} credit days", { days: customer.payment_terms_days }) : undefined} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">{t("Status")}</span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            {statusOptions.map((o) => <button key={o.value} type="button" onClick={() => setStatus(o.value)} className={cn("rounded-lg px-3 py-1.5 transition", status === o.value ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>{o.label}</button>)}
          </div>
          <span className="text-[11px] text-slate-400">{status === "draft" ? t("Not given to the customer yet.") : status === "sent" ? t("Given or sent to the customer.") : ""}</span>
        </div>
      </InvoiceBlock>

      {/* 2. bilties */}
      <InvoiceBlock n={2} icon={ScrollText} title={t("Bilties to bill")} hint={t("Delivered bilties of this customer that are not on an invoice yet.")}
        aside={shipments.length > 0 ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{t("{selected} of {total}", { selected: selected.size, total: shipments.length })}</span> : undefined}>
        {!clientId ? <div className="grid place-items-center rounded-xl border border-dashed border-slate-300 py-10 text-center"><Building2 size={22} className="text-slate-300" /><p className="mt-2 text-sm text-slate-500">{t("Select a customer first.")}</p></div>
        : loadingShipments ? <p className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><RefreshCw size={15} className="animate-spin" />{t("Loading bilties")}</p>
        : !shipments.length ? <div className="grid place-items-center rounded-xl border border-dashed border-slate-300 py-10 text-center"><ScrollText size={22} className="text-slate-300" /><p className="mt-2 max-w-sm text-sm text-slate-500">{t("No delivered bilties are waiting for an invoice for {customer}.", { customer: customer?.name ?? t("this customer") })}</p></div>
        : <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {shipments.length > 4 && <label className="relative min-w-[200px] flex-1"><Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={billSearch} onChange={(e) => setBillSearch(e.target.value)} placeholder={t("Find bilty or city…")} className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 ps-9 pe-3 text-sm outline-none focus:border-slate-400 focus:bg-surface" /></label>}
            <button type="button" onClick={() => setSelected(allSelected ? new Set() : new Set(shipments.map((s) => s.id)))} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <span className={cn("grid size-4 place-items-center rounded border-[1.5px]", allSelected ? "border-slate-900 bg-ink-900 text-white" : "border-slate-300")}>{allSelected && <Check size={11} strokeWidth={3} />}</span>{allSelected ? t("Clear all") : t("Select all")}
            </button>
          </div>
          <div className="max-h-[420px] space-y-2 overflow-y-auto pe-1">
            {filtered.map((s) => { const on = selected.has(s.id); return <label key={s.id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition", on ? "border-slate-900 bg-slate-50" : "border-slate-200 hover:border-slate-300")}>
              <input type="checkbox" checked={on} onChange={() => toggle(s.id)} className="peer sr-only" aria-label={t("Bill {number}", { number: s.consignment_number })} />
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] transition peer-focus-visible:ring-4 peer-focus-visible:ring-slate-200", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-300 bg-surface")}>{on && <Check size={13} strokeWidth={3} />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2"><span className="font-mono text-sm font-semibold text-slate-900">{s.consignment_number}</span><span className="text-xs text-slate-400">{s.shipment_number}</span></span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500"><span dir="ltr" className="keep-ltr">{s.origin_city} → {s.destination_city}</span>{s.cargo_description && <span className="truncate">{s.cargo_description}</span>}<span>{day(s.delivered_at ?? s.created_at)}</span></span>
              </span>
              {Number(s.freight_amount) > 0 ? <span className="shrink-0 text-sm font-bold text-slate-900">{money(s.freight_amount)}</span> : <span className="shrink-0 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">{t("Rs 0 · not set")}</span>}
            </label>; })}
            {!filtered.length && <p className="py-6 text-center text-sm text-slate-500">{t("No matches")}</p>}
          </div>
        </>}
      </InvoiceBlock>

      {/* 3. payment now */}
      {!editing && <InvoiceBlock n={3} icon={WalletCards} title={t("Payment received now")} hint={t("Optional. Record money the customer already paid; a receipt is made with the invoice.")}
        aside={<button type="button" role="switch" aria-checked={receiveNow} aria-label={t("Payment received now")} onClick={() => setReceiveNow((v) => !v)} className={cn("relative h-6 w-11 rounded-full transition", receiveNow ? "bg-(--fp-bg-0f5448)" : "bg-slate-300")}><span className={cn("absolute top-0.5 size-5 rounded-full bg-surface shadow transition-all", receiveNow ? "start-[22px]" : "start-0.5")} /></button>}>
        {!receiveNow ? <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">{t("Turn on if the customer paid when the invoice is made. You can also record payments later from the invoice.")}</p>
        : <div className="space-y-4">
          {/* amount + date: same floating style and height so they line up */}
          <div className="grid items-start gap-4 md:grid-cols-2">
            <FloatingInput required type="number" min={0.01} max={invoiceTotal} step="0.01" label={t("Amount received (PKR)")} value={displayedPaymentAmount}
              onChange={(e) => { setAmountTouched(true); setPaymentAmount(e.target.value); }}
              leftIcon={<span className="text-xs font-bold">Rs</span>} className="text-base font-bold" />
            <FloatingInput required type="date" max={isoToday()} label={t("Payment date")} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
          </div>
          <div className="-mt-1 flex flex-wrap items-center gap-1.5">
            {[["Full", 1], ["Half", 0.5]].map(([k, f]) => { const value = String(round2(invoiceTotal * (f as number))); const on = displayedPaymentAmount === value; return <button key={k as string} type="button" onClick={() => { setAmountTouched(true); setPaymentAmount(value); }} className={cn("inline-flex h-7 items-center rounded-full border px-3 text-[11px] font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>{t(k as string)}</button>; })}
            <span className="ms-1 text-[11px] font-medium text-slate-500">{receivedAmountHint(invoiceTotal, displayedPaymentAmount, t)}</span>
          </div>
          <div>
            <p className="mb-2 text-[11px] font-semibold text-slate-600">{t("How was it paid?")}</p>
            <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {methods.map(([code, Icon]) => { const on = paymentMethod === code; return <button key={code} type="button" role="radio" aria-checked={on} onClick={() => setPaymentMethod(code)} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-700 hover:border-slate-300")}><Icon size={15} />{t(label("payMethod", code))}</button>; })}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FloatingInput label={paymentMethod === "cheque" ? t("Cheque number") : t("Reference / transaction ID")} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
            {paymentMethod !== "cash" && <FloatingInput label={t("Payer bank")} value={paymentBank} onChange={(e) => setPaymentBank(e.target.value)} />}
            {paymentMethod !== "cash" && <FloatingInput label={t("Payer account number")} value={paymentAccount} onChange={(e) => setPaymentAccount(e.target.value)} />}
            {paymentMethod !== "cash" && <FloatingInput label={t("Payer IBAN")} value={paymentIban} onChange={(e) => setPaymentIban(e.target.value)} />}
            <FloatingInput label={t("Note (optional)")} containerClassName={paymentMethod === "cash" ? undefined : "sm:col-span-2"} value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} />
          </div>
          <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition", paymentProof ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 hover:border-slate-400")}>
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", paymentProof ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500")}>{paymentProof ? <Check size={18} /> : <UploadCloud size={18} />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{paymentProof ? paymentProof.name : t("Upload payment proof (optional)")}</span><span className="block text-[11px] text-slate-500">{paymentProof ? `${Math.max(1, Math.round(paymentProof.size / 1024))} KB` : t("PDF, JPG or PNG up to 5 MB")}</span></span>
            {paymentProof && <button type="button" onClick={(e) => { e.preventDefault(); setPaymentProof(null); }} aria-label={t("Remove")} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-surface hover:text-rose-600"><X size={15} /></button>}
            <input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && (file.size > 5 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png"].includes(file.type))) {
                  toast.error(t("Upload a PDF, JPG or PNG receipt up to 5 MB")); event.currentTarget.value = ""; setPaymentProof(null); return;
                }
                setPaymentProof(file);
              }} />
          </label>
        </div>}
      </InvoiceBlock>}
    </div>

    {/* summary */}
    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
        <div className="border-b border-slate-100 px-5 py-4">
          <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{editing ? t("Invoice") : t("New invoice")}</p>
          <p className="mt-1 truncate text-lg font-bold text-slate-900">{customer?.name ?? (editing?.client_name ? String(editing.client_name) : <span className="text-slate-300">{t("Customer")}</span>)}</p>
          <p className="text-xs text-slate-500">{t("{count} bilties", { count: selected.size })}{dueOn ? ` · ${t("due {date}", { date: day(dueOn) })}` : ""}</p>
        </div>
        <dl className="space-y-2.5 px-5 py-4 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-slate-500">{t("Amount before tax")}</dt><dd className="font-semibold text-slate-900">{money(subtotal)}</dd></div>
          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-slate-500">{t("Sales tax")}
              <span className="relative"><input type="number" min={0} max={100} step="0.01" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} aria-label={t("Sales tax %")} className={cn("h-8 w-16 rounded-lg border bg-surface pe-5 ps-2 text-xs font-semibold outline-none focus:border-slate-500", rateOk ? "border-slate-200" : "border-rose-400")} /><span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">%</span></span>
            </dt>
            <dd className="font-semibold text-slate-900">{money(tax)}</dd>
          </div>
          <div className="flex gap-1">{[0, 16, 18].map((r) => <button key={r} type="button" onClick={() => setTaxRate(String(r))} className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", Number(taxRate) === r ? "bg-ink-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>{r}%</button>)}</div>
          <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-3"><dt className="font-semibold text-slate-900">{t("Total")}</dt><dd className="text-2xl font-bold tracking-tight text-slate-900">{money(invoiceTotal)}</dd></div>
          {receiveNow && !editing && <>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">{t("Received now")}</dt><dd className="font-semibold text-emerald-700">− {money(received)}</dd></div>
            <div className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2"><dt className="font-semibold text-slate-700">{t("Left to pay")}</dt><dd className={cn("font-bold", balance > 0 ? "text-orange-600" : "text-emerald-700")}>{balance > 0 ? money(balance) : t("Fully paid")}</dd></div>
          </>}
          {invoiceTotal > 0 && <p className="text-[11px] leading-relaxed text-slate-400" dir="ltr">{rupeesInWords(invoiceTotal)}</p>}
        </dl>
        {!rateOk && <p className="mx-5 mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{t("Sales tax % must be between 0 and 100")}</p>}
        <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <button disabled={saving || !clientId || !selected.size} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{editing ? t("Save changes") : t(receiveNow ? "Save invoice & payment" : "Save invoice")}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
          {(!clientId || !selected.size) && <p className="text-center text-[11px] text-slate-400">{!clientId ? t("Select the customer") : t("Tick at least one bilty")}</p>}
        </div>
      </div>
    </aside>
  </form>;
}

/** Numbered section of the invoice form. */
function InvoiceBlock({ n, icon: Icon, title, hint, aside, children }: { n: number; icon: typeof Truck; title: string; hint: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
      <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon size={17} /><span className="absolute -end-1 -top-1 grid size-4 place-items-center rounded-full bg-ink-900 text-[9px] font-bold text-white ring-2 ring-surface">{n}</span></span>
      <div className="min-w-0 flex-1"><h3 className="text-[15px] font-semibold text-slate-900">{title}</h3><p className="text-xs text-slate-500">{hint}</p></div>
      {aside}
    </div>
    <div className="p-5">{children}</div>
  </section>;
}
