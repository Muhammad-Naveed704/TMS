"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { Ban, Building2, Check, CircleCheck, Database, Pencil, Plus, Printer, RefreshCw, Search, Send, Trash2, Truck, UserRound, WalletCards, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirm-toast";
import { api, crmApi, type CRMResource } from "@/lib/api-client";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { Pagination, type Paged } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { DocumentDialog } from "@/components/print/document-dialog";
import { PageLoader } from "@/components/ui/app-loader";
import { label, type LabelKind } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";
import type { Vars } from "@/lib/i18n";

type Translate = (text: string, vars?: Vars) => string;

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
  /** optional printable document for a row (opens in a dialog on this page) */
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
    columns: [{ key: "code", label: "Code" }, { key: "name", label: "Company" }, { key: "contact_name", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "payment_terms_days", label: "Credit days", format: (r, t) => t("{count} days", { count: String(r.payment_terms_days) }) }, { key: "credit_limit", label: "Credit limit", format: (r) => money(r.credit_limit) }, { key: "balance_due", label: "Balance due", format: (r, t) => <span className="font-black text-[#ef6c3b]" title={t("Opening balance + unpaid invoices")}>{money(r.balance_due ?? r.outstanding)}</span> }, { key: "active", label: "Status", format: (r, t) => <Badge tone={r.active === false ? "danger" : "success"}>{r.active === false ? t("Inactive") : t("Active")}</Badge> }],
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
    columns: [{ key: "employee_code", label: "ID" }, { key: "name", label: "Driver" }, { key: "phone", label: "Phone" }, { key: "license_number", label: "License" }, { key: "license_expires_on", label: "Licence expiry", format: (r) => <span className={cn(r.license_expires_on && String(r.license_expires_on) < isoToday() && "font-black text-rose-600")}>{day(r.license_expires_on)}</span> }, { key: "safety_score", label: "Safety", format: (r) => <strong className="text-emerald-700">{r.safety_score}/100</strong> }, { key: "current_hours", label: "Hours today", format: (r) => `${r.current_hours}h` }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "driver", t) }],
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
    statusFilter: { label: "All statuses", options: ["draft", "sent", "overdue", "paid", "void"] }, statusKind: "invoice",
    fields: [], // invoices use their own form (InvoiceForm) with many bilties
    columns: [{ key: "invoice_number", label: "Invoice" }, { key: "bilty_numbers", label: "Bilties", format: (r, t) => <span title={String(r.bilty_numbers ?? "")}>{Number(r.bilty_count) > 1 ? `${t("{count} bilties", { count: String(r.bilty_count) })} · ` : ""}{String(r.bilty_numbers ?? r.shipment_number ?? "—")}</span> }, { key: "client_name", label: "Client" }, { key: "total_amount", label: "Total", format: (r) => <strong>{money(r.total_amount)}</strong> }, { key: "issued_on", label: "Date", format: (r) => day(r.issued_on) }, { key: "due_on", label: "Due", format: (r) => day(r.due_on) }, { key: "status", label: "Status", format: (r, t) => statusBadge(r.status, "invoice", t) }],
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
  const item = t(config.singular);
  const [rows, setRows] = useState<RecordRow[]>([]); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(initialQuery); const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false); const [open, setOpen] = useState(false); const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [invoiceDefaults, setInvoiceDefaults] = useState({ invoice_number: "", issued_on: "" });
  const [printId, setPrintId] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (query) params.set("q", query);
      if (status) params.set("status", status);
      const result = await api.get<Paged<RecordRow>>(`/api/crm/${resource}?${params}`);
      setRows(result.rows); setTotal(result.total);
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load data")); }
    finally { setLoading(false); setReady(true); }
  }, [query, status, page, pageSize, resource, t]);
  useEffect(() => { const timer = setTimeout(load, 220); return () => clearTimeout(timer); }, [load]);

  async function loadReferences() {
    try {
      if (config.fields.some((f) => f.type === "vehicle")) setVehicles(await crmApi.list<VehicleOption>("vehicles"));
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load options")); }
  }

  function showCreate() {
    setEditing(null);
    const blank: Record<string, string | number> = Object.fromEntries(config.fields.map((field) => [field.key, field.type === "boolean" ? "true" : ""]));
    const stamp = `${Date.now()}`.slice(-5);
    if (isInvoices) setInvoiceDefaults({ invoice_number: `INV-${new Date().getFullYear()}-${stamp}`, issued_on: isoToday() });
    if (resource === "maintenance") Object.assign(blank, { work_order_number: `WO-${stamp}` });
    setForm(blank); setOpen(true); loadReferences();
  }
  function showEdit(row: RecordRow) {
    setEditing(row);
    setForm(Object.fromEntries(config.fields.map((field) => { const value = row[field.key]; return [field.key, typeof value === "boolean" ? String(value) : field.type === "date" && value ? String(value).slice(0, 10) : value ?? ""]; })));
    setOpen(true); loadReferences();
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
      if (editing) await crmApi.update(resource, editing.id, payload); else await crmApi.create(resource, payload);
      toast.success(editing ? t("{item} updated", { item }) : t("{item} created", { item })); setOpen(false); load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Save failed")); }
    finally { setSaving(false); }
  }
  async function remove(row: RecordRow) {
    if (!(await confirmToast(t("Delete this {item}?", { item }), { description: t("This action cannot be undone."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return;
    try { await crmApi.remove(resource, row.id); toast.success(t("{item} deleted", { item })); load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); }
  }
  /** One-click invoice actions: Mark sent, Mark paid, Cancel invoice. */
  async function setInvoiceStatus(row: RecordRow, next: "sent" | "paid" | "void") {
    const number = String(row.invoice_number);
    const question = next === "sent" ? t("Mark invoice {number} as sent?", { number }) : next === "paid" ? t("Mark invoice {number} as paid?", { number }) : t("Cancel invoice {number}?", { number });
    const description = next === "sent" ? t("Do this after you give or send the invoice to the customer.")
      : next === "paid" ? t("{amount} received from {customer}.", { amount: money(row.total_amount), customer: row.client_name == null ? t("the customer") : String(row.client_name) })
      : t("The invoice stays in the list as Cancelled and its bilties can be billed again. This cannot be undone.");
    const ok = await confirmToast(question, { description, confirmLabel: next === "void" ? t("Cancel invoice") : t("Yes"), cancelLabel: next === "void" ? t("Keep it") : t("No") });
    if (!ok) return;
    try {
      await crmApi.update("invoices", row.id, { status: next });
      toast.success(next === "sent" ? t("Invoice marked as sent") : next === "paid" ? t("Invoice marked as paid") : t("Invoice cancelled"));
      load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not update the invoice")); }
  }

  const actionButton = "grid size-8 place-items-center rounded-lg text-[#5f7e75] hover:bg-[#e9f5f1] hover:text-[#0f5448]";
  const textButton = "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#dce8e3] px-2 text-[11px] font-extrabold text-[#0f5448] hover:bg-[#e9f5f1]";
  function rowActions(row: RecordRow) {
    const invoiceStatus = String(row.status ?? "");
    const canEdit = !isInvoices || invoiceStatus !== "void";
    // Sent / paid invoices are never deleted: cancel them instead.
    const canDelete = !isInvoices || ["draft", "void"].includes(invoiceStatus);
    return <div className="flex items-center justify-end gap-1">
      {isInvoices && invoiceStatus === "draft" && <button type="button" onClick={() => setInvoiceStatus(row, "sent")} className={textButton} title={t("Mark as sent to customer")}><Send size={13} />{t("Mark sent")}</button>}
      {isInvoices && ["sent", "overdue"].includes(invoiceStatus) && <button type="button" onClick={() => setInvoiceStatus(row, "paid")} className={cn(textButton, "border-emerald-200 text-emerald-700 hover:bg-emerald-50")} title={t("Money received")}><CircleCheck size={13} />{t("Mark paid")}</button>}
      {config.printKind && <button type="button" onClick={() => setPrintId(row.id)} aria-label={t("View / print")} title={t("View / print / save as PDF")} className={actionButton}><Printer size={15} /></button>}
      {canEdit && <button type="button" aria-label={t("Edit")} title={t("Edit")} onClick={() => showEdit(row)} className={actionButton}><Pencil size={15} /></button>}
      {isInvoices && invoiceStatus !== "void" && <button type="button" aria-label={t("Cancel invoice")} title={t("Cancel invoice")} onClick={() => setInvoiceStatus(row, "void")} className="grid size-8 place-items-center rounded-lg text-[#9aa9a5] hover:bg-rose-50 hover:text-rose-600"><Ban size={15} /></button>}
      {canDelete && <button type="button" aria-label={t("Delete")} title={t("Delete")} onClick={() => remove(row)} className="grid size-8 place-items-center rounded-lg text-[#9aa9a5] hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>}
    </div>;
  }

  if (!ready) return <PageLoader message={t("Loading")} />;
  return <div>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-[#e8f5f1] text-[#0f5448]"><Icon size={21} /></span><div><h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{t(config.title)}</h2><p className="mt-1 text-sm text-[#789088]">{t(config.description)}</p></div></div>
      <button onClick={showCreate} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-lg shadow-orange-950/10 hover:bg-[#db5729]"><Plus size={17} />{t("Add {item}", { item })}</button>
    </div>
    <Card className="overflow-hidden border-[#dce8e3]">
      <div className="flex flex-col gap-3 border-b border-[#edf2ef] p-4 lg:flex-row">
        <label className="relative flex-1"><Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={t(config.search)} className="h-11 w-full rounded-xl border border-[#dce8e3] bg-[#f6faf8] ps-10 pe-3 text-sm outline-none placeholder:text-[#a9bbb5] focus:border-[#66a595] focus:bg-white focus:ring-4 focus:ring-emerald-50" /></label>
        {config.statusFilter && <CustomSelect variant="compact" aria-label={t("Status filter")} value={status} onValueChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: t(config.statusFilter.label) }, ...config.statusFilter.options.map((option) => ({ value: option, label: resource === "clients" ? (option === "active" ? t("Active") : t("Inactive")) : t(codeText(config.statusKind, option)) }))]} className="h-11 min-w-[160px] text-sm capitalize" />}
        <button onClick={load} className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-sm font-bold text-[#54736b]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} />{t("Refresh")}</button>
        <span className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#eef7f4] px-3 text-xs font-bold text-[#0f5448]"><Database size={15} />{t("{count} entries", { count: total.toLocaleString() })}</span>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-start">
        <thead><tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">{config.columns.map((column) => <th key={column.key} className="px-4 py-3.5 first:ps-5">{t(column.label)}</th>)}<th className="px-5 py-3.5 text-end">{t("Actions")}</th></tr></thead>
        <tbody className="divide-y divide-[#edf2ef]">
          {rows.map((row, index) => <motion.tr initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .02, .2) }} key={row.id} className="hover:bg-[#f8fbfa]">
            {config.columns.map((column) => <td key={column.key} className="max-w-[240px] truncate px-4 py-4 text-[13px] font-semibold text-[#46675e] first:ps-5">{column.format ? column.format(row, t) : String(row[column.key] ?? "—")}</td>)}
            <td className="px-5 py-4">{rowActions(row)}</td>
          </motion.tr>)}
          {!loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-[#a8bab5]" /><p className="mt-3 font-bold text-[#54736b]">{t("Nothing found")}</p><p className="mt-1 text-sm text-[#91a49f]">{t("Add a new {item} or change your search.", { item })}</p></td></tr>}
        </tbody>
      </table></div>
      <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} />
    </Card>

    <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
      <Dialog.Content className={cn("fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[25px] bg-white shadow-2xl outline-none", isInvoices ? "max-w-3xl" : "max-w-2xl")}>
        <div className="flex items-center justify-between bg-[#0f5448] px-6 py-5 text-white"><div><Dialog.Title className="text-lg font-black capitalize">{editing ? t("Edit {item}", { item }) : t("Add {item}", { item })}</Dialog.Title><Dialog.Description className="mt-1 text-xs text-emerald-100/65">{isInvoices ? t("Pick the customer, then tick the bilties to bill.") : t("Fields marked required must be filled.")}</Dialog.Description></div><Dialog.Close aria-label={t("Close")} className="grid size-9 place-items-center rounded-xl bg-white/10"><X size={18} /></Dialog.Close></div>
        {isInvoices ? (open && <InvoiceForm key={editing?.id ?? `new-${invoiceDefaults.invoice_number}`} editing={editing} defaults={invoiceDefaults} onSaved={() => { setOpen(false); load(); }} />)
        : <form onSubmit={save} className="grid gap-4 p-6 sm:grid-cols-2">
          {config.fields.filter((field) => !field.hidden && !(field.auto && !editing)).map((field) => <div key={field.key} className={cn(field.wide && "sm:col-span-2")}>
            {field.type === "select" ? <CustomSelect required={field.required} label={t(field.label)} placeholder={field.example && t(field.example)} value={String(form[field.key] ?? "")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={(field.options ?? []).map((option) => ({ value: option, label: t(codeText(field.labelKind, option)) }))} />
            : field.type === "boolean" ? <CustomSelect label={t(field.label)} value={String(form[field.key] ?? "true")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={[{ value: "true", label: t("Active") }, { value: "false", label: t("Inactive") }]} />
            : field.type === "vehicle" ? <CustomSelect required={field.required} label={t(field.label)} placeholder={field.example && t(field.example)} value={String(form[field.key] ?? "")} onValueChange={pickVehicle} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model}` }))} />
            : field.auto || field.readOnly ? <FloatingInput readOnly tabIndex={-1} label={t(field.label)} hint={t("Made automatically")} value={form[field.key] ?? ""} className="cursor-default bg-[#f4f8f6] text-[#54736b]" />
            : <FloatingInput required={field.required} type={field.type ?? "text"} label={t(field.label)} placeholder={field.example && t(field.example)} value={form[field.key] ?? ""} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} />}
          </div>)}
          {!editing && config.fields.some((field) => field.auto) && <p className="text-xs text-[#789088] sm:col-span-2">{t("The {field} is made automatically when you save.", { field: t(config.fields.find((field) => field.auto)?.label ?? "").toLowerCase() })}</p>}
          <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2"><Dialog.Close asChild><Button type="button" variant="secondary">{t("Cancel")}</Button></Dialog.Close><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-extrabold text-white transition hover:bg-[#0b4239] disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save {item}", { item })}</button></div>
        </form>}
      </Dialog.Content>
    </Dialog.Portal></Dialog.Root>
    {printId && config.printKind && <DocumentDialog kind={config.printKind} id={printId} onClose={() => setPrintId(null)} />}
  </div>;
}

/** Invoice form: one customer, many delivered bilties, editable sales tax %. */
function InvoiceForm({ editing, defaults, onSaved }: { editing: RecordRow | null; defaults: { invoice_number: string; issued_on: string }; onSaved: () => void }) {
  const t = useT();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientId, setClientId] = useState(String(editing?.client_id ?? ""));
  const [shipments, setShipments] = useState<BillableShipment[]>([]);
  const [loadingShipments, setLoadingShipments] = useState(Boolean(editing));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [taxRate, setTaxRate] = useState(() => (editing ? (Number(editing.subtotal) > 0 ? String(round2((Number(editing.tax_amount) / Number(editing.subtotal)) * 100)) : "0") : String(DEFAULT_TAX_RATE)));
  const [issuedOn, setIssuedOn] = useState(editing ? String(editing.issued_on ?? "").slice(0, 10) : defaults.issued_on);
  const [dueOn, setDueOn] = useState(editing ? String(editing.due_on ?? "").slice(0, 10) : "");
  const [status, setStatus] = useState(editing ? (editing.status === "overdue" ? "sent" : String(editing.status ?? "draft")) : "draft");
  const [saving, setSaving] = useState(false);
  const latestClient = useRef(clientId);

  useEffect(() => {
    let alive = true;
    crmApi.list<ClientOption>("clients").then((rows) => { if (alive) setClients(rows); }).catch((error) => toast.error(error instanceof Error ? error.message : t("Could not load customers")));
    return () => { alive = false; };
  }, [t]);
  // When editing, load the customer's open bilties plus this invoice's own (already ticked).
  useEffect(() => {
    if (!editing?.client_id) return;
    let alive = true;
    api.get<BillableShipment[]>(`/api/crm/invoices/billable?client_id=${encodeURIComponent(String(editing.client_id))}&invoice_id=${encodeURIComponent(editing.id)}`)
      .then((rows) => { if (!alive) return; setShipments(rows); setSelected(new Set(rows.filter((r) => r.selected).map((r) => r.id))); })
      .catch((error) => toast.error(error instanceof Error ? error.message : t("Could not load bilties")))
      .finally(() => { if (alive) setLoadingShipments(false); });
    return () => { alive = false; };
  }, [editing, t]);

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

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!clientId) return void toast.error(t("Select the customer"));
    if (!selected.size) return void toast.error(t("Tick at least one bilty"));
    if (!rateOk) return void toast.error(t("Sales tax % must be between 0 and 100"));
    if (!issuedOn || !dueOn) return void toast.error(t("Enter the invoice date and due date"));
    setSaving(true);
    const payload = { client_id: clientId, shipment_ids: shipments.filter((s) => selected.has(s.id)).map((s) => s.id), tax_rate: rate, issued_on: issuedOn, due_on: dueOn, status };
    try {
      if (editing) await crmApi.update("invoices", editing.id, payload);
      else await crmApi.create("invoices", { ...payload, invoice_number: defaults.invoice_number || undefined });
      toast.success(editing ? t("Invoice updated") : t("Invoice created"));
      onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Save failed")); }
    finally { setSaving(false); }
  }

  const customerOptions = clients.filter((c) => c.active !== false || c.id === clientId).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));
  if (editing && clientId && !customerOptions.some((o) => o.value === clientId)) customerOptions.unshift({ value: clientId, label: editing.client_name == null ? t("Current customer") : String(editing.client_name) });
  const statusOptions = ["draft", "sent", "paid"].map((code) => ({ value: code, label: t(label("invoice", code)) }));

  return <form onSubmit={save} className="grid gap-4 p-6 sm:grid-cols-2">
    <FloatingInput readOnly tabIndex={-1} label={t("Invoice number")} hint={t("Made automatically")} value={editing ? String(editing.invoice_number ?? "") : defaults.invoice_number || t("Made when you save")} className="cursor-default bg-[#f4f8f6] text-[#54736b]" />
    <CustomSelect required label={t("Customer")} placeholder={t("Select the customer to bill")} value={clientId} onValueChange={pickClient} options={customerOptions} />

    <div className="sm:col-span-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-black text-[#102d27]">{t("Delivered bilties not billed yet")}</p>
        {shipments.length > 0 && <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#0f5448]"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(shipments.map((s) => s.id)))} className="size-4 accent-[#0f5448]" />{t("Select all")}</label>}
      </div>
      <div className="max-h-72 overflow-y-auto rounded-xl border border-[#dce8e3]">
        {!clientId ? <p className="px-4 py-8 text-center text-sm text-[#91a49f]">{t("Select a customer first.")}</p>
        : loadingShipments ? <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-[#91a49f]"><RefreshCw size={15} className="animate-spin" />{t("Loading bilties")}</p>
        : !shipments.length ? <p className="px-4 py-8 text-center text-sm text-[#91a49f]">{t("No delivered bilties are waiting for an invoice for {customer}.", { customer: customer?.name ?? t("this customer") })}</p>
        : <table className="w-full text-start text-[13px]">
          <thead className="sticky top-0 bg-[#f7faf9] text-[10px] font-black uppercase tracking-[.08em] text-[#89a099]"><tr><th className="w-10 px-3 py-2.5" /><th className="px-2 py-2.5">{t("Bilty no.")}</th><th className="px-2 py-2.5">{t("Route")}</th><th className="px-2 py-2.5">{t("Date")}</th><th className="px-3 py-2.5 text-end">{t("Charges")}</th></tr></thead>
          <tbody className="divide-y divide-[#edf2ef]">{shipments.map((s) => <tr key={s.id} onClick={() => toggle(s.id)} className={cn("cursor-pointer font-semibold text-[#46675e] hover:bg-[#f8fbfa]", selected.has(s.id) && "bg-[#eef7f4]")}>
            <td className="px-3 py-2.5"><input type="checkbox" aria-label={t("Bill {number}", { number: s.consignment_number })} checked={selected.has(s.id)} onChange={() => toggle(s.id)} onClick={(e) => e.stopPropagation()} className="size-4 accent-[#0f5448]" /></td>
            <td className="px-2 py-2.5"><p className="font-black text-[#102d27]">{s.consignment_number}</p><p className="text-[11px] text-[#91a49f]">{t("Order {number}", { number: s.shipment_number })}</p></td>
            <td className="px-2 py-2.5"><span dir="ltr" className="keep-ltr">{s.origin_city} → {s.destination_city}</span></td>
            <td className="whitespace-nowrap px-2 py-2.5">{day(s.delivered_at ?? s.created_at)}</td>
            <td className="px-3 py-2.5 text-end font-black text-[#102d27]">{money(s.freight_amount)}</td>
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
      <div className="mt-1 flex justify-between border-t border-[#dce8e3] pt-2 font-black text-[#0f5448]"><span>{t("Total")}</span><span className="text-base">{money(subtotal + tax)}</span></div>
    </div>

    <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2"><Dialog.Close asChild><Button type="button" variant="secondary">{t("Cancel")}</Button></Dialog.Close><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-extrabold text-white transition hover:bg-[#0b4239] disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Save invoice")}</button></div>
  </form>;
}
