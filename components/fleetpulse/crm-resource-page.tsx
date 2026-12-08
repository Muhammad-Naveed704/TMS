"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, Ban, BookOpenText, Building2, Check, CircleCheck, Database, Pencil, Plus, Printer, RefreshCw, Search, Send, Trash2, Truck, UserRound, WalletCards, Wrench } from "lucide-react";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirm-toast";
import { archivedToast } from "@/lib/archive-toast";
import { api, crmApi, type CRMResource } from "@/lib/api-client";
import { Badge, Card } from "@/components/ui/primitives";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import type { Paged } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { DocumentDialog } from "@/components/print/document-dialog";
import { PageSkeleton } from "@/components/ui/app-loader";
import { label, type LabelKind } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";
import type { Vars } from "@/lib/i18n";
import { ClientStatement } from "./client-statement";
import { InvoicePayments, type PaymentSummary } from "./invoice-payments";
import { ActivityHistory } from "./activity-history";
import { GpsDevicePanel } from "./gps-device-panel";
import type { TrackerCatalog, TrackerModel } from "@/lib/gps/catalog";

type Translate = (text: string, vars?: Vars) => string;
const receivedAmountHint = (total: number, amount: string, t: Translate) => {
  const left = round2(total - Number(amount));
  return Number(amount) > 0 && left > 0 ? t("Part payment: {left} will still be left", { left: money(left) }) : t("Full payment");
};

type RecordRow = Record<string, string | number | boolean | null> & { id: string };
type Field = {
  key: string; label: string; example?: string;
  type?: "text" | "number" | "date" | "email" | "select" | "vehicle" | "boolean";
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
  columns: { key: string; label: string; format?: (row: RecordRow, t: Translate) => React.ReactNode }[];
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
    columns: [{ key: "code", label: "Code" }, { key: "name", label: "Company" }, { key: "contact_name", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "payment_terms_days", label: "Credit days", format: (r, t) => t("{count} days", { count: String(r.payment_terms_days) }) }, { key: "credit_limit", label: "Credit limit", format: (r) => money(r.credit_limit) }, { key: "balance_due", label: "Balance due", format: (r, t) => <span title={t("Opening balance + unpaid invoices")}>{money(r.balance_due ?? r.outstanding)}</span> }, { key: "active", label: "Status", format: (r, t) => <Badge tone={r.active === false ? "danger" : "success"}>{r.active === false ? t("Inactive") : t("Active")}</Badge> }],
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
    columns: [{ key: "employee_code", label: "ID" }, { key: "name", label: "Driver" }, { key: "phone", label: "Phone" }, { key: "license_number", label: "License" }, { key: "license_expires_on", label: "Licence expiry", format: (r) => <span className={cn(r.license_expires_on && String(r.license_expires_on) < isoToday() && "font-semibold text-rose-600")}>{day(r.license_expires_on)}</span> }, { key: "safety_score", label: "Safety", format: (r) => <strong className="text-emerald-700">{r.safety_score}/100</strong> }, { key: "current_hours", label: "Hours today", format: (r) => `${r.current_hours}h` }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "driver", t) }],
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
    columns: [{ key: "registration_number", label: "Vehicle no." }, { key: "make", label: "Brand / model", format: (r) => <div><strong>{r.make}</strong> <span className="text-[#8aa098]">{r.model}</span></div> }, { key: "vehicle_type", label: "Type" }, { key: "capacity_tons", label: "Capacity", format: (r) => `${r.capacity_tons} t` }, { key: "fuel_level", label: "Fuel", format: (r) => <div className="flex items-center gap-2"><div className="h-1.5 w-14 rounded-full bg-[#edf3f1]"><div className={cn("h-full rounded-full", Number(r.fuel_level) < 25 ? "bg-rose-500" : "bg-[#0f5448]")} style={{ width: `${r.fuel_level}%` }} /></div>{Math.round(Number(r.fuel_level))}%</div> }, { key: "current_location", label: "Location" }, { key: "next_service_on", label: "Next service", format: (r) => day(r.next_service_on) }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "vehicle", t) }],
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
    ],
    columns: [{ key: "work_order_number", label: "Job card" }, { key: "registration_number", label: "Vehicle" }, { key: "title", label: "Service" }, { key: "priority", label: "Priority", format: (r, t) => statusBadge(r.priority, "priority", t) }, { key: "scheduled_on", label: "Service date", format: (r) => day(r.scheduled_on) }, { key: "estimated_cost", label: "Expected", format: (r) => money(r.estimated_cost) }, { key: "actual_cost", label: "Final", format: (r) => (r.actual_cost == null ? "—" : money(r.actual_cost)) }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "maintenance", t) }],
  },
};

/** Reads ?q= / ?status= so links from search and notifications open pre-filtered. */
export function CRMResourcePage({ resource }: { resource: CRMResource }) {
  return <Suspense fallback={null}><FromUrl resource={resource} /></Suspense>;
}
function FromUrl({ resource }: { resource: CRMResource }) {
  const params = useSearchParams();
  return <CRMResourceView key={params.toString()} resource={resource} initialQuery={params.get("q") ?? ""} initialStatus={params.get("status") ?? ""} />;
}

function CRMResourceView({ resource, initialQuery, initialStatus }: { resource: CRMResource; initialQuery: string; initialStatus: string }) {
  const t = useT();
  const config = configs[resource]; const Icon = config.icon;
  const isInvoices = resource === "invoices";
  const isVehicles = resource === "vehicles";
  const item = t(config.singular);
  const [rows, setRows] = useState<RecordRow[]>([]); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(initialQuery); const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(true); const [loadingMore, setLoadingMore] = useState(false); const [ready, setReady] = useState(false); const [saving, setSaving] = useState(false);
  const loadingMoreRef = useRef(false); const requestRef = useRef(0);
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [viewing, setViewing] = useState<RecordRow | null>(null); const [creating, setCreating] = useState(false); const [paying, setPaying] = useState<RecordRow | null>(null);
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [invoiceDefaults, setInvoiceDefaults] = useState({ invoice_number: "", issued_on: "" });
  const [printId, setPrintId] = useState<string | null>(null);
  const [activityVersion, setActivityVersion] = useState(0);
  const [statementFor, setStatementFor] = useState<RecordRow | null>(null);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [gpsBrand, setGpsBrand] = useState(""); const [gpsModel, setGpsModel] = useState(""); const [gpsImei, setGpsImei] = useState("");
  const [trackerModels, setTrackerModels] = useState<TrackerModel[]>([]);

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
    setEditing(row);
    setViewing(null);
    setCreating(false);
    setForm(Object.fromEntries(config.fields.map((field) => { const value = row[field.key]; return [field.key, typeof value === "boolean" ? String(value) : field.type === "date" && value ? String(value).slice(0, 10) : value ?? ""]; })));
    loadReferences();
  }
  function showView(row: RecordRow) {
    setEditing(null);
    setCreating(false);
    setViewing(row);
  }
  function closePage() {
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
    const entries: [string, string | number | boolean | null][] = [];
    for (const field of config.fields) {
      const raw = form[field.key];
      if (field.auto && !editing) continue; // the server makes the code
      if (raw === "" || raw === undefined) { if (editing && !field.required && !field.auto) entries.push([field.key, null]); continue; }
      entries.push([field.key, field.type === "number" ? Number(raw) : field.type === "boolean" ? raw === "true" : raw]);
    }
    const payload = Object.fromEntries(entries);
    try {
      if (isVehicles && !editing && (gpsBrand || gpsModel || gpsImei) && (!gpsBrand || !gpsModel || !/^[A-Za-z0-9_-]{8,32}$/.test(gpsImei))) throw new Error("Complete tracker brand, model and device identifier, or leave all three blank");
      if (editing) await crmApi.update(resource, editing.id, payload);
      else {
        const saved = await crmApi.create<RecordRow>(resource, payload);
        if (isVehicles && gpsBrand && gpsModel && gpsImei) {
          try { await api.post("/api/gps/devices", { vehicle_id: saved.id, brand: gpsBrand, model: gpsModel, imei: gpsImei }); }
          catch (gpsError) { setViewing(saved); setCreating(false); toast.error(`Vehicle saved, but GPS registration failed: ${gpsError instanceof Error ? gpsError.message : "unknown error"}. Retry below.`); load(); return; }
        }
      }
      toast.success(editing ? t("{item} updated", { item }) : t("{item} created", { item })); closePage(); load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Save failed")); }
    finally { setSaving(false); }
  }
  async function remove(row: RecordRow) {
    if (!(await confirmToast(t("Delete this {item}?", { item }), { danger: true, description: t("It moves to the archive. You can restore it for 30 days."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return;
    try { const result = await crmApi.remove(resource, row.id); archivedToast(t("{item} deleted", { item }), result?.archive_id, load); load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); }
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

  const actionButton = "grid size-8 place-items-center rounded-lg text-[#5f7e75] hover:bg-[#e9f5f1] hover:text-[#0f5448]";
  const textButton = "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#dce8e3] px-2 text-[11px] font-semibold text-[#0f5448] hover:bg-[#e9f5f1]";
  function rowActions(row: RecordRow) {
    const invoiceStatus = String(row.status ?? "");
    const canEdit = !isInvoices || invoiceStatus !== "void";
    // Sent / paid invoices are never deleted: cancel them instead.
    const canDelete = !isInvoices || ["draft", "void"].includes(invoiceStatus);
    return <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex flex-wrap items-center justify-end gap-1">
      {isInvoices && invoiceStatus === "draft" && <button type="button" onClick={() => setInvoiceStatus(row, "sent")} className={textButton} title={t("Mark as sent to customer")}><Send size={13} />{t("Mark sent")}</button>}
      {isInvoices && ["sent", "overdue", "partial"].includes(invoiceStatus) && <button type="button" onClick={() => setInvoiceStatus(row, "paid")} className={cn(textButton, "border-emerald-200 text-emerald-700 hover:bg-emerald-50")} title={t("Record money received (full or part)")}><CircleCheck size={13} />{t("Receive payment")}</button>}
      {resource === "clients" && <button type="button" onClick={() => setStatementFor(row)} aria-label={t("Statement (khata)")} title={t("Statement (khata)")} className={actionButton}><BookOpenText size={15} /></button>}
      {config.printKind && <button type="button" onClick={() => setPrintId(row.id)} aria-label={t("View / print")} title={t("View / print / save as PDF")} className={actionButton}><Printer size={15} /></button>}
      {canEdit && <button type="button" aria-label={t("Edit")} title={t("Edit")} onClick={() => showEdit(row)} className={actionButton}><Pencil size={15} /></button>}
      {isInvoices && invoiceStatus !== "void" && <button type="button" aria-label={t("Cancel invoice")} title={t("Cancel invoice")} onClick={() => setInvoiceStatus(row, "void")} className="grid size-8 place-items-center rounded-lg text-[#9aa9a5] hover:bg-rose-50 hover:text-rose-600"><Ban size={15} /></button>}
      {canDelete && <button type="button" aria-label={t("Delete")} title={t("Delete")} onClick={() => remove(row)} className="grid size-8 place-items-center rounded-lg text-[#9aa9a5] hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>}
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
        <button type="button" onClick={() => setPaying(null)} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]">
          <ArrowLeft size={17} className="rtl:rotate-180" />
        </button>
        <div>
          <h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{t("Receive payment")}</h2>
          <p className="mt-1 text-sm text-[#789088]">{t("{invoice} · {amount}", { invoice: String(paying.invoice_number), amount: money(paying.total_amount) })}</p>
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
        <button type="button" onClick={closePage} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]">
          <ArrowLeft size={17} className="rtl:rotate-180" />
        </button>
        <div>
          <h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{pageTitle}</h2>
          <p className="mt-1 text-sm text-[#789088]">{pageDescription || t(config.description)}</p>
        </div>
      </header>
      <Card className="mx-auto w-full max-w-5xl overflow-hidden border-[#dce8e3]">
        {viewing ? <div className="p-5 sm:p-7">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {config.columns.map((column) => (
              <div key={column.key} className="min-w-0 rounded-xl border border-[#e6eeeb] bg-[#f8fbfa] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-[#89a099]">{t(column.label)}</p>
                <div className="mt-2 break-words text-sm font-bold text-[#31584f]">{column.format ? column.format(viewing, t) : String(viewing[column.key] ?? "—")}</div>
              </div>
            ))}
          </div>
          {isVehicles && <GpsDevicePanel vehicleId={viewing.id} registration={String(viewing.registration_number)} />}
          {isInvoices && String(viewing.status) !== "draft" && <InvoicePayments key={viewing.id} invoiceId={viewing.id} total={Number(viewing.total_amount)} onChanged={(summary) => { setViewing(withPayment(viewing, summary)); setActivityVersion((value) => value + 1); load(); }} />}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[#edf2ef] pt-5">
            {resource === "clients" && <button type="button" onClick={() => setStatementFor(viewing)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d] hover:bg-[#f2f7f5]"><BookOpenText size={15} />{t("Statement (khata)")}</button>}
            {isInvoices && ["sent", "overdue", "partial"].includes(String(viewing.status)) && <button type="button" onClick={() => setInvoiceStatus(viewing, "paid")} className="inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"><CircleCheck size={15} />{t("Receive payment")}</button>}
            {config.printKind && <button type="button" onClick={() => setPrintId(viewing.id)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d] hover:bg-[#f2f7f5]"><Printer size={15} />{t("View / print")}</button>}
            {(!isInvoices || String(viewing.status) !== "void") && <button type="button" onClick={() => showEdit(viewing)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white hover:bg-[#0b4239]"><Pencil size={15} />{t("Edit {item}", { item })}</button>}
          </div>
          {isInvoices && <div className="mt-5"><ActivityHistory key={`${viewing.id}-${activityVersion}`} entity="invoice" id={viewing.id} /></div>}
        </div>
        : isInvoices ? <InvoiceForm
          key={editing?.id ?? `new-${invoiceDefaults.invoice_number}`}
          editing={editing}
          defaults={invoiceDefaults}
          onCancel={closePage}
          onSaved={() => { closePage(); load(); }}
        />
        : <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7">
          {config.fields.filter((field) => !field.hidden && !(field.auto && !editing)).map((field) => <div key={field.key} className={cn(field.wide && "sm:col-span-2")}>
            {field.type === "select" ? <CustomSelect required={field.required} label={t(field.label)} placeholder={field.example && t(field.example)} value={String(form[field.key] ?? "")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={(field.options ?? []).map((option) => ({ value: option, label: t(codeText(field.labelKind, option)) }))} />
            : field.type === "boolean" ? <CustomSelect label={t(field.label)} value={String(form[field.key] ?? "true")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={[{ value: "true", label: t("Active") }, { value: "false", label: t("Inactive") }]} />
            : field.type === "vehicle" ? <CustomSelect required={field.required} label={t(field.label)} placeholder={field.example && t(field.example)} value={String(form[field.key] ?? "")} onValueChange={pickVehicle} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model}` }))} />
            : field.auto || field.readOnly ? <FloatingInput readOnly tabIndex={-1} label={t(field.label)} hint={t("Made automatically")} value={form[field.key] ?? ""} className="cursor-default bg-[#f4f8f6] text-[#54736b]" />
            : <FloatingInput required={field.required} type={field.type ?? "text"} label={t(field.label)} placeholder={field.example && t(field.example)} value={form[field.key] ?? ""} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} />}
          </div>)}
          {isVehicles && !editing && <details onToggle={(event) => { if (event.currentTarget.open && !trackerModels.length) api.get<TrackerCatalog>("/api/gps/catalog").then((result) => setTrackerModels(result.models)).catch((error) => toast.error(error instanceof Error ? error.message : "Could not load GPS models")); }} className="rounded-2xl border border-[#dce8e3] bg-[#f7fbf9] p-4 sm:col-span-2">
            <summary className="cursor-pointer text-sm font-bold text-[#153d34]">GPS tracker · connect later if unavailable</summary>
            <p className="mb-4 mt-2 text-xs text-[#54736b]">No device yet? Leave this section empty. The vehicle and portal work normally, and you can connect a tracker from vehicle details later.</p>
            <div className="grid gap-3 md:grid-cols-3">
              <CustomSelect label="Tracker brand" value={gpsBrand} onValueChange={(value) => { setGpsBrand(value); setGpsModel(""); }} options={[...new Set(trackerModels.map((entry) => entry.brand))].map((value) => ({ value, label: value }))} />
              <CustomSelect label="Tracker model" value={gpsModel} onValueChange={setGpsModel} options={trackerModels.filter((entry) => entry.brand === gpsBrand).map((entry) => ({ value: entry.model, label: entry.model }))} />
              <FloatingInput label="IMEI / device identifier" value={gpsImei} onChange={(event) => setGpsImei(event.target.value.trim())} />
            </div>
          </details>}
          {!editing && config.fields.some((field) => field.auto) && <p className="text-xs text-[#789088] sm:col-span-2">{t("The {field} is made automatically when you save.", { field: t(config.fields.find((field) => field.auto)?.label ?? "").toLowerCase() })}</p>}
          <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2">
            <button type="button" onClick={closePage} className="inline-flex h-11 items-center rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d] hover:bg-[#f2f7f5]">{t("Cancel")}</button>
            <button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button>
          </div>
        </form>}
      </Card>
    </div>;
  }

  return <div>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-[#e8f5f1] text-[#0f5448]"><Icon size={21} /></span><div><h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{t(config.title)}</h2><p className="mt-1 text-sm text-[#789088]">{t(config.description)}</p></div></div>
      <button onClick={showCreate} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white hover:bg-[#0b4239]"><Plus size={17} />{t("Add {item}", { item })}</button>
    </div>
    <Card className="overflow-hidden border-[#dce8e3]">
      <div className="flex flex-col gap-2 border-b border-[#edf2ef] p-3 sm:gap-3 sm:p-4 lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          {loading ? <RefreshCw size={17} className="absolute start-3 top-1/2 -translate-y-1/2 animate-spin text-[#0f5448]" /> : <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" />}
          <input value={query} onChange={(e) => { setQuery(e.target.value); markFiltersLoading(); }} placeholder={t(config.search)} className="h-11 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-10 pe-3 text-sm outline-none transition placeholder:text-[#a9bbb5] focus:border-[#66a595] focus:bg-white focus:ring-4 focus:ring-emerald-50" />
        </label>
        <div className="flex items-center gap-2 sm:gap-3">
          {config.statusFilter && <CustomSelect variant="compact" aria-label={t("Status filter")} value={status} onValueChange={(v) => { setStatus(v); markFiltersLoading(); }} options={[{ value: "", label: t(config.statusFilter.label) }, ...config.statusFilter.options.map((option) => ({ value: option, label: resource === "clients" ? (option === "active" ? t("Active") : t("Inactive")) : t(codeText(config.statusKind, option)) }))]} containerClassName="min-w-0 flex-1 lg:w-auto lg:flex-none" className="h-11 w-full text-sm lg:min-w-[170px]" />}
          <button type="button" onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] transition hover:bg-[#f2f7f5]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
          <span className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-[#eef7f4] px-3 text-sm font-bold text-[#0f5448]"><Database size={15} />{t("{count} entries", { count: total.toLocaleString() })}</span>
        </div>
      </div>
      <div className="max-h-[65vh] overflow-y-auto overflow-x-hidden" onScroll={(event) => {
        const element = event.currentTarget;
        if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) void loadMore();
      }}>{isVehicles ? <VehicleGrid rows={rows} loading={loading} loadingMore={loadingMore} item={item} onOpen={showView} onEdit={showEdit} onDelete={remove} /> : <>
        <div className="space-y-2 p-3 2xl:hidden">{rows.map((row) => <article key={row.id} tabIndex={0} onClick={() => showView(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showView(row); } }} className="cursor-pointer rounded-xl border border-[#e4ede8] bg-white p-4 outline-none hover:bg-[#f7faf9] focus-visible:ring-2 focus-visible:ring-[#0f5448]">
          <div className="grid grid-cols-2 gap-3">{config.columns.filter((column, index) => index < 4 || column.key === "status").map((column) => <div key={column.key} className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-[#89a099]">{t(column.label)}</p><div className="mt-1 break-words text-xs font-semibold text-[#31584f]">{column.format ? column.format(row, t) : String(row[column.key] ?? "—")}</div></div>)}</div>
          <div className="mt-3 border-t border-[#edf2ef] pt-3">{rowActions(row)}</div>
        </article>)}
          {!loading && !rows.length && <p className="py-12 text-center text-sm text-[#789088]">{t("Nothing found")}</p>}
          {(loading || loadingMore) && <p className="py-3 text-center text-xs text-[#789088]">{t("Loading")}</p>}
        </div>
        <table className="hidden w-full table-fixed text-start 2xl:table">
        <thead className="sticky top-0 z-10"><tr className="bg-[#f7faf9] text-[11px] font-semibold uppercase tracking-[.08em] text-[#89a099]">{config.columns.map((column) => <th key={column.key} className="bg-[#f7faf9] px-4 py-3.5 text-start first:ps-5">{t(column.label)}</th>)}<th className="bg-[#f7faf9] px-5 py-3.5 text-end">{t("Actions")}</th></tr></thead>
        <tbody className="divide-y divide-[#edf2ef]">
          {rows.map((row, index) => <motion.tr initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .02, .2) }} key={row.id} tabIndex={0} title={t("View details")} onClick={() => showView(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); showView(row); } }} className="cursor-pointer outline-none transition-colors hover:bg-[#f4f9f7] focus-visible:bg-[#eef6f3]">
            {config.columns.map((column) => <td key={column.key} className="overflow-hidden text-ellipsis px-3 py-4 text-[13px] font-semibold text-[#46675e] first:ps-5">{column.format ? column.format(row, t) : String(row[column.key] ?? "—")}</td>)}
            <td className="px-5 py-4">{rowActions(row)}</td>
          </motion.tr>)}
          {loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="py-12 text-center text-sm font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading")}</span></td></tr>}
          {loading && rows.length > 0 && <tr><td colSpan={config.columns.length + 1} className="py-3 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Updating results")}</span></td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-[#a8bab5]" /><p className="mt-3 font-bold text-[#54736b]">{t("Nothing found")}</p><p className="mt-1 text-sm text-[#91a49f]">{t("Add a new {item} or change your search.", { item })}</p></td></tr>}
          {loadingMore && <tr><td colSpan={config.columns.length + 1} className="py-3 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></td></tr>}
        </tbody>
      </table></>}</div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf2ef] px-4 py-3 text-xs text-[#789088]">
        <span>{t("Showing {shown} of {total}", { shown: rows.length.toLocaleString(), total: total.toLocaleString() })}</span>
        {loading || loadingMore ? <span className="inline-flex items-center gap-2 font-semibold"><RefreshCw size={13} className="animate-spin" />{loadingMore ? t("Loading more") : t("Loading")}</span> : rows.length < total ? <span>{t("Scroll to load more")}</span> : <span>{t("All entries loaded")}</span>}
      </div>
    </Card>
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
  const iconButton = "grid size-9 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white transition";
  const open = (row: RecordRow) => ({
    tabIndex: 0,
    title: t("View details"),
    onClick: () => onOpen(row),
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(row); } },
  });
  const actions = (row: RecordRow) => (
    <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex w-max items-center gap-1.5">
      <button type="button" onClick={() => onEdit(row)} aria-label={t("Edit")} title={t("Edit")} className={cn(iconButton, "text-[#45665d] hover:bg-[#f2f7f5] hover:text-[#0f5448]")}><Pencil size={15} /></button>
      <button type="button" onClick={() => onDelete(row)} aria-label={t("Delete")} title={t("Delete")} className={cn(iconButton, "text-[#9aa9a5] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600")}><Trash2 size={15} /></button>
    </div>
  );
  const fuel = (row: RecordRow, bar = "w-full") => {
    const level = Math.max(0, Math.min(100, Math.round(Number(row.fuel_level ?? 0))));
    return <div className="flex items-center gap-2">
      <div className={cn("h-2 min-w-0 overflow-hidden rounded-full bg-[#edf3f1]", bar)}><div className={cn("h-full rounded-full", level < 25 ? "bg-rose-500" : "bg-[#0f5448]")} style={{ width: `${level}%` }} /></div>
      <span className={cn("w-9 shrink-0 text-end text-xs font-semibold tabular-nums", level < 25 ? "text-rose-600" : "text-[#54736b]")}>{level}%</span>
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
    <ul className="divide-y divide-[#edf2ef] 2xl:hidden">
      {rows.map((row) => <li key={row.id} {...open(row)} className="cursor-pointer space-y-3 px-4 py-4 outline-none transition hover:bg-[#f8fbfa] focus-visible:bg-[#f2f7f5]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#153d34]">{String(row.registration_number ?? "—")}</p>
            <p className="mt-0.5 truncate text-xs text-[#89a099]">{[row.make, row.model].filter(Boolean).join(" ")} · {String(row.vehicle_type ?? "")}</p>
          </div>
          {statusBadge(row.status, "vehicle", t)}
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#54736b]">
          <span><span className="text-[#89a099]">{t("Capacity")}: </span><strong className="text-[#153d34]">{capacity(row)}</strong></span>
          <span className="text-end"><span className="text-[#89a099]">{t("Next service")}: </span>{service(row)}</span>
          <span className="col-span-2 truncate"><span className="text-[#89a099]">{t("Location")}: </span>{String(row.current_location ?? "—")}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">{fuel(row)}</div>
          {actions(row)}
        </div>
      </li>)}
      {empty && <li className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-[#a8bab5]" /><p className="mt-3 font-bold text-[#54736b]">{t("Nothing found")}</p><p className="mt-1 text-sm text-[#91a49f]">{t("Add a new {item} or change your search.", { item })}</p></li>}
      {loading && rows.length === 0 && <li className="py-12 text-center text-sm font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading")}</span></li>}
      {loadingMore && <li className="py-3 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></li>}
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
        <tr className="bg-[#f7faf9] text-[11px] font-semibold uppercase tracking-[.08em] text-[#89a099]">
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
      <tbody className="divide-y divide-[#edf2ef]">
        {rows.map((row) => <tr key={row.id} {...open(row)} className="group cursor-pointer outline-none transition hover:bg-[#f4f9f7] focus-visible:bg-[#eef6f3]">
          <td className="px-4 py-3.5 align-middle lg:px-5">
            <p className="truncate text-sm font-semibold text-[#153d34] group-hover:text-[#0f5448] group-hover:underline" title={String(row.registration_number ?? "")}>{String(row.registration_number ?? "—")}</p>
            <p className="mt-1 truncate text-xs text-[#89a099]" title={String(row.vehicle_type ?? "")}>{String(row.vehicle_type ?? "—")}</p>
          </td>
          <td className="px-3 py-3.5 align-middle">
            <p className="truncate text-[13px] font-bold text-[#46675e]">{String(row.make ?? "—")}</p>
            <p className="mt-1 truncate text-xs text-[#849b94]">{String(row.model ?? "")}</p>
          </td>
          <td className="whitespace-nowrap px-3 py-3.5 align-middle text-sm font-semibold text-[#153d34] tabular-nums">{capacity(row)}</td>
          <td className="px-3 py-3.5 align-middle">{fuel(row)}</td>
          <td className="px-3 py-3.5 align-middle"><p className="truncate text-[13px] font-semibold text-[#46675e]" title={String(row.current_location ?? "")}>{String(row.current_location ?? "—")}</p></td>
          <td className="px-3 py-3.5 align-middle text-[13px] font-semibold text-[#46675e]">{service(row)}</td>
          <td className="px-3 py-3.5 align-middle">{statusBadge(row.status, "vehicle", t)}</td>
          <td className="px-4 py-3.5 align-middle lg:px-5">{actions(row)}</td>
        </tr>)}
        {loading && rows.length === 0 && <tr><td colSpan={8} className="py-12 text-center text-sm font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading")}</span></td></tr>}
        {empty && <tr><td colSpan={8} className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-[#a8bab5]" /><p className="mt-3 font-bold text-[#54736b]">{t("Nothing found")}</p><p className="mt-1 text-sm text-[#91a49f]">{t("Add a new {item} or change your search.", { item })}</p></td></tr>}
        {loadingMore && <tr><td colSpan={8} className="py-3 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></td></tr>}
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

  return <Card className="mx-auto w-full max-w-5xl overflow-hidden border-[#dce8e3]">
    <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7">
      <div className="grid gap-3 rounded-xl bg-[#f7faf9] p-4 sm:col-span-2 sm:grid-cols-3">
        <p className="text-xs font-bold text-[#789088] sm:col-span-3">{t("Payment from {customer}", { customer: String(invoice.client_name ?? t("the customer")) })}</p>
        <div><p className="text-[11px] font-bold text-[#89a099]">{t("Invoice total")}</p><p className="text-lg font-semibold text-[#153d34] tabular-nums">{money(total)}</p></div>
        <div><p className="text-[11px] font-bold text-[#89a099]">{t("Already received")}</p><p className="text-lg font-semibold text-emerald-700 tabular-nums">{money(received)}</p></div>
        <div><p className="text-[11px] font-bold text-[#89a099]">{t("Left to pay")}</p><p className="text-lg font-semibold text-[#df5d2d] tabular-nums">{money(owed)}</p></div>
      </div>
      <div>
        <FloatingInput required type="number" min={1} max={owed} step="0.01" label={t("Amount received now (PKR)")} value={amount} onChange={(event) => setAmount(event.target.value)}
          hint={Number(amount) > 0 && Number(amount) < owed ? t("Part payment: {left} will still be left", { left: money(round2(owed - Number(amount))) }) : t("Full payment")} />
        {received === 0 && Number(amount) !== owed && <button type="button" onClick={() => setAmount(String(owed))} className="mt-1 text-xs font-bold text-[#0f5448] hover:underline">{t("Receive the full amount")}</button>}
      </div>
      <FloatingInput required type="date" label={t("Payment date")} value={paidOn} max={isoToday()} onChange={(event) => setPaidOn(event.target.value)} />
      <CustomSelect label={t("How was it paid?")} value={method} onValueChange={setMethod} options={["cash", "bank", "cheque", "online"].map((code) => ({ value: code, label: t(label("payMethod", code)) }))} />
      <FloatingInput label={method === "cheque" ? t("Cheque number") : t("Payment reference / transaction ID")} value={reference} onChange={(event) => setReference(event.target.value)} />
      {method !== "cash" && <>
        <FloatingInput label={t("Payer bank")} placeholder={t("e.g. HBL")} value={bankName} onChange={(event) => setBankName(event.target.value)} />
        <FloatingInput label={t("Payer account number")} value={accountNumber} onChange={(event) => setAccountNumber(event.target.value)} />
        <FloatingInput label={t("Payer IBAN")} placeholder={t("e.g. PK00BANK0000000000000000")} containerClassName="sm:col-span-2" value={iban} onChange={(event) => setIban(event.target.value)} />
      </>}
      <FloatingInput label={t("Note (optional)")} placeholder={t("e.g. 2nd instalment, balance next week")} containerClassName="sm:col-span-2" value={notes} onChange={(event) => setNotes(event.target.value)} />
      <label className="rounded-xl border border-dashed border-[#cbdcd5] bg-[#f8fbfa] p-4 sm:col-span-2">
        <span className="block text-sm font-bold text-[#31584f]">{t("Upload payment proof (optional)")}</span>
        <span className="mt-1 block text-xs text-[#789088]">{t("PDF, JPG or PNG · up to 5 MB")}</span>
        <input
          ref={receiptInputRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
          className="mt-3 block w-full text-sm text-[#54736b] file:me-3 file:rounded-lg file:border-0 file:bg-[#e8f5f1] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#0f5448]"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            if (file && file.size > 5 * 1024 * 1024) {
              toast.error(t("Receipt files may be up to 5 MB"));
              event.currentTarget.value = "";
              setReceipt(null);
              return;
            }
            setReceipt(file);
          }}
        />
        {receipt && <span className="mt-2 flex items-center justify-between gap-3 text-xs font-semibold text-[#54736b]">
          <span className="truncate">{receipt.name}</span>
          <button type="button" onClick={() => { setReceipt(null); if (receiptInputRef.current) receiptInputRef.current.value = ""; }} className="shrink-0 rounded px-2 py-1 text-[#a14437] hover:bg-rose-50">{t("Remove file")}</button>
        </span>}
      </label>
      <p className="text-xs text-[#789088] sm:col-span-2">{t("After saving, you can print a payment receipt and download the uploaded proof from the invoice.")}</p>
      <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2">
        <button type="button" onClick={onCancel} className="inline-flex h-11 items-center rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d] hover:bg-[#f2f7f5]">{t("Cancel")}</button>
        <button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-60">
          {saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Record payment")}
        </button>
      </div>
    </form>
  </Card>;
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

  return <form onSubmit={save} className="grid gap-4 p-6 sm:grid-cols-2">
    <FloatingInput readOnly tabIndex={-1} label={t("Invoice number")} hint={t("Made automatically")} value={editing ? String(editing.invoice_number ?? "") : defaults.invoice_number || t("Made when you save")} className="cursor-default bg-[#f4f8f6] text-[#54736b]" />
    <CustomSelect required label={t("Customer")} placeholder={t("Select the customer to bill")} value={clientId} onValueChange={pickClient} options={customerOptions} />

    <div className="sm:col-span-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[#102d27]">{t("Delivered bilties not billed yet")}</p>
        {shipments.length > 0 && <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#0f5448]"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(shipments.map((s) => s.id)))} className="size-4 accent-[#0f5448]" />{t("Select all")}</label>}
      </div>
      <div className="max-h-72 overflow-y-auto rounded-xl border border-[#dce8e3]">
        {!clientId ? <p className="px-4 py-8 text-center text-sm text-[#91a49f]">{t("Select a customer first.")}</p>
        : loadingShipments ? <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-[#91a49f]"><RefreshCw size={15} className="animate-spin" />{t("Loading bilties")}</p>
        : !shipments.length ? <p className="px-4 py-8 text-center text-sm text-[#91a49f]">{t("No delivered bilties are waiting for an invoice for {customer}.", { customer: customer?.name ?? t("this customer") })}</p>
        : <table className="w-full text-start text-[13px]">
          <thead className="sticky top-0 bg-[#f7faf9] text-[10px] font-semibold uppercase tracking-[.08em] text-[#89a099]"><tr><th className="w-10 px-3 py-2.5" /><th className="px-2 py-2.5">{t("Bilty no.")}</th><th className="px-2 py-2.5">{t("Route")}</th><th className="px-2 py-2.5">{t("Date")}</th><th className="px-3 py-2.5 text-end">{t("Charges")}</th></tr></thead>
          <tbody className="divide-y divide-[#edf2ef]">{shipments.map((s) => <tr key={s.id} onClick={() => toggle(s.id)} className={cn("cursor-pointer font-semibold text-[#46675e] hover:bg-[#f8fbfa]", selected.has(s.id) && "bg-[#eef7f4]")}>
            <td className="px-3 py-2.5"><input type="checkbox" aria-label={t("Bill {number}", { number: s.consignment_number })} checked={selected.has(s.id)} onChange={() => toggle(s.id)} onClick={(e) => e.stopPropagation()} className="size-4 accent-[#0f5448]" /></td>
            <td className="px-2 py-2.5"><p className="font-semibold text-[#102d27]">{s.consignment_number}</p><p className="text-[11px] text-[#91a49f]">{t("Order {number}", { number: s.shipment_number })}</p></td>
            <td className="px-2 py-2.5"><span dir="ltr" className="keep-ltr">{s.origin_city} → {s.destination_city}</span></td>
            <td className="whitespace-nowrap px-2 py-2.5">{day(s.delivered_at ?? s.created_at)}</td>
            <td className="px-3 py-2.5 text-end font-semibold text-[#102d27]">{money(s.freight_amount)}</td>
          </tr>)}</tbody>
        </table>}
      </div>
      <p className="mt-1.5 text-xs text-[#789088]">{t("{selected} of {total} bilties ticked", { selected: selected.size, total: shipments.length })}</p>
    </div>

    <FloatingInput required type="date" label={t("Invoice date")} value={issuedOn} onChange={(e) => changeIssued(e.target.value)} />
    <FloatingInput required type="date" label={t("Due date")} value={dueOn} onChange={(e) => setDueOn(e.target.value)} hint={customer ? t("Invoice date + {days} credit days", { days: customer.payment_terms_days }) : undefined} />
    <FloatingInput type="number" min={0} max={100} step="0.01" label={t("Sales tax %")} placeholder={t("e.g. 16")} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} error={rateOk ? undefined : t("Enter 0 to 100")} />
    <CustomSelect label={t("Status")} value={status} onValueChange={setStatus} options={statusOptions} />

    <div className="rounded-xl bg-[#f7faf9] p-4 text-sm sm:col-span-2">
      <div className="flex justify-between py-0.5 text-[#54736b]"><span>{t("Amount before tax")}</span><strong className="text-[#102d27]">{money(subtotal)}</strong></div>
      <div className="flex justify-between py-0.5 text-[#54736b]"><span>{t("Sales tax")}{rateOk ? ` (${rate}%)` : ""}</span><strong className="text-[#102d27]">{money(tax)}</strong></div>
      <div className="mt-1 flex justify-between border-t border-[#dce8e3] pt-2 font-semibold text-[#0f5448]"><span>{t("Total")}</span><span className="text-base">{money(subtotal + tax)}</span></div>
    </div>

    {!editing && <section className="rounded-xl border border-[#dce8e3] bg-[#f8fbfa] p-4 sm:col-span-2">
      <div className="flex items-center justify-between gap-3 text-sm font-bold text-[#153d34]">
        <span>{t("Payment received now")}</span>
        <button type="button" role="switch" aria-checked={receiveNow} aria-label={t("Payment received now")}
          onClick={() => setReceiveNow((value) => !value)}
          className={cn("relative h-7 w-12 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-100", receiveNow ? "bg-[#0f5448]" : "bg-[#cbdcd5]")}>
          <span className={cn("absolute start-1 top-1 size-5 rounded-full bg-white shadow-sm transition-transform", receiveNow && "translate-x-5 rtl:-translate-x-5")} />
        </button>
      </div>
      {receiveNow && <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <FloatingInput required type="number" min={0.01} max={invoiceTotal} step="0.01" label={t("Amount received now (PKR)")}
          value={displayedPaymentAmount} onChange={(event) => { setAmountTouched(true); setPaymentAmount(event.target.value); }}
          hint={receivedAmountHint(invoiceTotal, displayedPaymentAmount, t)} />
        <FloatingInput required type="date" max={isoToday()} label={t("Payment date")} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
        <CustomSelect label={t("How was it paid?")} value={paymentMethod} onValueChange={setPaymentMethod}
          options={["cash", "bank", "cheque", "online"].map((code) => ({ value: code, label: t(label("payMethod", code)) }))} />
        <FloatingInput label={paymentMethod === "cheque" ? t("Cheque number") : t("Payment reference / transaction ID")}
          value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} />
        {paymentMethod !== "cash" && <>
          <FloatingInput label={t("Payer bank")} value={paymentBank} onChange={(event) => setPaymentBank(event.target.value)} />
          <FloatingInput label={t("Payer account number")} value={paymentAccount} onChange={(event) => setPaymentAccount(event.target.value)} />
          <FloatingInput label={t("Payer IBAN")} containerClassName="sm:col-span-2" value={paymentIban} onChange={(event) => setPaymentIban(event.target.value)} />
        </>}
        <FloatingInput label={t("Note (optional)")} containerClassName="sm:col-span-2" value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} />
        <label className="rounded-xl border border-dashed border-[#cbdcd5] bg-white p-3 text-sm font-semibold text-[#31584f] sm:col-span-2">
          {t("Upload payment proof (optional)")}
          <input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" className="mt-2 block w-full text-xs"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (file && (file.size > 5 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png"].includes(file.type))) {
                toast.error(t("Upload a PDF, JPG or PNG receipt up to 5 MB")); event.currentTarget.value = ""; setPaymentProof(null); return;
              }
              setPaymentProof(file);
            }} />
        </label>
        <p className="text-xs text-[#789088] sm:col-span-2">{t("Invoice and payment save together. A receipt is created automatically.")}</p>
      </div>}
    </section>}

    <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2"><button type="button" onClick={onCancel} className="inline-flex h-11 items-center rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d] hover:bg-[#f2f7f5]">{t("Cancel")}</button><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t(receiveNow ? "Save invoice & payment" : "Save invoice")}</button></div>
  </form>;
}
