"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { Building2, Check, Database, Pencil, Plus, Printer, RefreshCw, Search, Trash2, Truck, UserRound, WalletCards, Wrench, X } from "lucide-react";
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

type RecordRow = Record<string, string | number | boolean | null> & { id: string };
type Field = {
  key: string; label: string; example?: string;
  type?: "text" | "number" | "date" | "email" | "select" | "vehicle" | "shipment";
  required?: boolean; options?: string[]; hidden?: boolean; wide?: boolean;
};
type ResourceConfig = {
  title: string; description: string; singular: string; icon: typeof Truck; search: string;
  statusFilter?: { label: string; options: string[] };
  /** optional printable document for a row (opens in a dialog on this page) */
  printKind?: "invoice";
  fields: Field[];
  columns: { key: string; label: string; format?: (row: RecordRow) => React.ReactNode }[];
};
type VehicleOption = { id: string; registration_number: string; make: string; model: string; odometer_km: number };
type ShipmentOption = { id: string; shipment_number: string; client_name: string; client_id: string; freight_amount: number; origin_city: string; destination_city: string };

const statusBadge = (value: unknown) => {
  const text = String(value ?? "");
  const tone = ["available", "paid", "completed", "active", "true"].includes(text) ? "success"
    : ["maintenance", "overdue", "high", "pending", "off_duty"].includes(text) ? "warning"
    : ["critical", "suspended", "void", "cancelled", "offline", "false"].includes(text) ? "danger" : "info";
  return <Badge tone={tone}>{text.replaceAll("_", " ")}</Badge>;
};
const money = (value: unknown) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const day = (value: unknown) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(value).slice(0, 10) + "T00:00:00")) : "—");
const isoToday = (offsetDays = 0) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

const configs: Record<CRMResource, ResourceConfig> = {
  clients: {
    title: "Customer CRM", description: "Manage shippers, contacts, terms, credit and outstanding balances.", singular: "client", icon: Building2, search: "Search company, contact, email or code...",
    statusFilter: { label: "All clients", options: ["active", "inactive"] },
    fields: [
      { key: "code", label: "Client code", required: true, example: "e.g. CL-017" }, { key: "name", label: "Company name", required: true, example: "e.g. Indus Valley Textiles", wide: true },
      { key: "contact_name", label: "Contact person", example: "e.g. Ahmed Raza" }, { key: "email", label: "Email", type: "email", example: "e.g. logistics@company.pk" },
      { key: "phone", label: "Phone", example: "e.g. +92 21 3512 4488" }, { key: "credit_limit", label: "Credit limit (PKR)", type: "number", example: "e.g. 5000000" },
      { key: "outstanding", label: "Opening outstanding (PKR)", type: "number", example: "e.g. 0" }, { key: "payment_terms_days", label: "Payment terms (days)", type: "number", example: "e.g. 30" },
    ],
    columns: [{ key: "code", label: "Code" }, { key: "name", label: "Company" }, { key: "contact_name", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "payment_terms_days", label: "Terms", format: (r) => `${r.payment_terms_days} days` }, { key: "credit_limit", label: "Credit limit", format: (r) => money(r.credit_limit) }, { key: "outstanding", label: "Outstanding", format: (r) => <span className="font-black text-[#ef6c3b]">{money(r.outstanding)}</span> }],
  },
  drivers: {
    title: "Driver workforce", description: "HTV licensing, availability, safety score and hours-of-service.", singular: "driver", icon: UserRound, search: "Search driver, employee code, phone or license...",
    statusFilter: { label: "All statuses", options: ["available", "driving", "off_duty", "suspended"] },
    fields: [
      { key: "employee_code", label: "Employee code", required: true, example: "e.g. DRV-023" }, { key: "name", label: "Full name", required: true, example: "e.g. Muhammad Tariq", wide: true },
      { key: "phone", label: "Phone", required: true, example: "e.g. +92 300 451 7822" }, { key: "cnic", label: "CNIC", example: "e.g. 42101-1234567-1" },
      { key: "license_number", label: "License number", required: true, example: "e.g. HTV-778812" }, { key: "license_type", label: "License type", example: "e.g. HTV" },
      { key: "license_expires_on", label: "License expiry", type: "date" }, { key: "safety_score", label: "Safety score (0-100)", type: "number", example: "e.g. 95" },
      { key: "status", label: "Status", type: "select", options: ["available", "driving", "off_duty", "suspended"], example: "Select current availability" }, { key: "current_hours", label: "Hours driven today", type: "number", example: "e.g. 4.5" },
    ],
    columns: [{ key: "employee_code", label: "ID" }, { key: "name", label: "Driver" }, { key: "phone", label: "Phone" }, { key: "license_number", label: "License" }, { key: "license_expires_on", label: "Licence expiry", format: (r) => <span className={cn(r.license_expires_on && String(r.license_expires_on) < isoToday() && "font-black text-rose-600")}>{day(r.license_expires_on)}</span> }, { key: "safety_score", label: "Safety", format: (r) => <strong className="text-emerald-700">{r.safety_score}/100</strong> }, { key: "current_hours", label: "Hours today", format: (r) => `${r.current_hours}h` }, { key: "status", label: "Status", format: (r) => statusBadge(r.status) }],
  },
  vehicles: {
    title: "Vehicles", description: "Vehicle registry, capacity, telemetry and maintenance readiness.", singular: "vehicle", icon: Truck, search: "Search registration, make, model or location...",
    statusFilter: { label: "All statuses", options: ["available", "on_route", "maintenance", "offline"] },
    fields: [
      { key: "registration_number", label: "Registration number", required: true, example: "e.g. LES-4419" }, { key: "make", label: "Make", required: true, example: "e.g. Hino" },
      { key: "model", label: "Model", required: true, example: "e.g. 500 FM" }, { key: "vehicle_type", label: "Vehicle type", required: true, example: "e.g. 40ft Container" },
      { key: "capacity_tons", label: "Capacity (tons)", type: "number", required: true, example: "e.g. 28" }, { key: "status", label: "Status", type: "select", options: ["available", "on_route", "maintenance", "offline"], example: "Select current status" },
      { key: "odometer_km", label: "Odometer (km)", type: "number", example: "e.g. 184420" }, { key: "fuel_level", label: "Fuel level (%)", type: "number", example: "e.g. 75" },
      { key: "current_location", label: "Current location", example: "e.g. Karachi yard" }, { key: "next_service_on", label: "Next service", type: "date" },
      { key: "insurance_expires_on", label: "Insurance expiry", type: "date" }, { key: "fitness_expires_on", label: "Fitness expiry", type: "date" },
    ],
    columns: [{ key: "registration_number", label: "Registration" }, { key: "make", label: "Make / model", format: (r) => <div><strong>{r.make}</strong> <span className="text-[#8aa098]">{r.model}</span></div> }, { key: "vehicle_type", label: "Type" }, { key: "capacity_tons", label: "Capacity", format: (r) => `${r.capacity_tons} t` }, { key: "fuel_level", label: "Fuel", format: (r) => <div className="flex items-center gap-2"><div className="h-1.5 w-14 rounded-full bg-[#edf3f1]"><div className={cn("h-full rounded-full", Number(r.fuel_level) < 25 ? "bg-rose-500" : "bg-[#0f5448]")} style={{ width: `${r.fuel_level}%` }} /></div>{Math.round(Number(r.fuel_level))}%</div> }, { key: "current_location", label: "Location" }, { key: "next_service_on", label: "Next service", format: (r) => day(r.next_service_on) }, { key: "status", label: "Status", format: (r) => statusBadge(r.status) }],
  },
  invoices: {
    title: "Accounts & billing", description: "Invoice lifecycle, receivables and payment reconciliation.", singular: "invoice", icon: WalletCards, search: "Search invoice, shipment or client...",
    printKind: "invoice",
    statusFilter: { label: "All statuses", options: ["draft", "sent", "paid", "overdue", "void"] },
    fields: [
      { key: "invoice_number", label: "Invoice number", required: true, example: "e.g. INV-2026-00125" }, { key: "shipment_id", label: "Delivered shipment", type: "shipment", required: true, example: "Select a delivered shipment to bill", wide: true },
      { key: "client_id", label: "Client", required: true, hidden: true }, { key: "subtotal", label: "Subtotal (PKR)", type: "number", required: true, example: "e.g. 185000" },
      { key: "tax_amount", label: "Sales tax (PKR)", type: "number", example: "e.g. 29600" }, { key: "status", label: "Status", type: "select", options: ["draft", "sent", "paid", "overdue", "void"], example: "Select invoice status" },
      { key: "issued_on", label: "Issue date", type: "date", required: true }, { key: "due_on", label: "Due date", type: "date", required: true },
    ],
    columns: [{ key: "invoice_number", label: "Invoice" }, { key: "shipment_number", label: "Shipment" }, { key: "client_name", label: "Client" }, { key: "total_amount", label: "Total", format: (r) => <strong>{money(r.total_amount)}</strong> }, { key: "issued_on", label: "Issued", format: (r) => day(r.issued_on) }, { key: "due_on", label: "Due", format: (r) => day(r.due_on) }, { key: "status", label: "Status", format: (r) => statusBadge(r.status) }],
  },
  maintenance: {
    title: "Maintenance center", description: "Work orders, schedules, cost controls and workshop execution.", singular: "work order", icon: Wrench, search: "Search work order, title, priority or vehicle...",
    statusFilter: { label: "All statuses", options: ["scheduled", "in_progress", "completed", "cancelled"] },
    fields: [
      { key: "vehicle_id", label: "Vehicle", type: "vehicle", required: true, example: "Select the truck to service" }, { key: "work_order_number", label: "Work order number", required: true, example: "e.g. WO-00160" },
      { key: "title", label: "Work description", required: true, example: "e.g. Brake pads replacement", wide: true }, { key: "priority", label: "Priority", type: "select", options: ["normal", "high", "critical"], example: "Select urgency" },
      { key: "status", label: "Status", type: "select", options: ["scheduled", "in_progress", "completed", "cancelled"], example: "Select work order status" }, { key: "scheduled_on", label: "Scheduled date", type: "date", required: true },
      { key: "completed_on", label: "Completed date", type: "date" }, { key: "estimated_cost", label: "Estimated cost (PKR)", type: "number", example: "e.g. 45000" },
      { key: "actual_cost", label: "Actual cost (PKR)", type: "number", example: "e.g. 47250" }, { key: "odometer_km", label: "Odometer at service (km)", type: "number", example: "e.g. 184000" },
      { key: "notes", label: "Notes", example: "e.g. Replace front pads, check rotors", wide: true },
    ],
    columns: [{ key: "work_order_number", label: "Work order" }, { key: "registration_number", label: "Vehicle" }, { key: "title", label: "Service" }, { key: "priority", label: "Priority", format: (r) => statusBadge(r.priority) }, { key: "scheduled_on", label: "Scheduled", format: (r) => day(r.scheduled_on) }, { key: "estimated_cost", label: "Estimate", format: (r) => money(r.estimated_cost) }, { key: "actual_cost", label: "Actual", format: (r) => (r.actual_cost == null ? "—" : money(r.actual_cost)) }, { key: "status", label: "Status", format: (r) => statusBadge(r.status) }],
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
  const config = configs[resource]; const Icon = config.icon;
  const [rows, setRows] = useState<RecordRow[]>([]); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(initialQuery); const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false); const [open, setOpen] = useState(false); const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [printId, setPrintId] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]); const [shipments, setShipments] = useState<ShipmentOption[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (query) params.set("q", query);
      if (status) params.set("status", status);
      const result = await api.get<Paged<RecordRow>>(`/api/crm/${resource}?${params}`);
      setRows(result.rows); setTotal(result.total);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Database request failed"); }
    finally { setLoading(false); setReady(true); }
  }, [query, status, page, pageSize, resource]);
  useEffect(() => { const timer = setTimeout(load, 220); return () => clearTimeout(timer); }, [load]);

  async function loadReferences(current?: RecordRow | null) {
    try {
      if (config.fields.some((f) => f.type === "vehicle")) setVehicles(await crmApi.list<VehicleOption>("vehicles"));
      if (config.fields.some((f) => f.type === "shipment")) {
        const open = await api.get<ShipmentOption[]>("/api/shipments?uninvoiced=1");
        // When editing, keep the invoice's own shipment selectable.
        if (current?.shipment_id && !open.some((s) => s.id === current.shipment_id)) open.unshift({ id: String(current.shipment_id), shipment_number: String(current.shipment_number ?? "Current shipment"), client_name: String(current.client_name ?? ""), client_id: String(current.client_id), freight_amount: Number(current.subtotal), origin_city: "", destination_city: "" });
        setShipments(open);
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load options"); }
  }

  function showCreate() {
    setEditing(null);
    const blank: Record<string, string | number> = Object.fromEntries(config.fields.map((field) => [field.key, ""]));
    const stamp = `${Date.now()}`.slice(-5);
    if (resource === "invoices") Object.assign(blank, { invoice_number: `INV-${new Date().getFullYear()}-${stamp}`, issued_on: isoToday() });
    if (resource === "maintenance") Object.assign(blank, { work_order_number: `WO-${stamp}` });
    setForm(blank); setOpen(true); loadReferences(null);
  }
  function showEdit(row: RecordRow) {
    setEditing(row);
    setForm(Object.fromEntries(config.fields.map((field) => { const value = row[field.key]; return [field.key, typeof value === "boolean" ? String(value) : field.type === "date" && value ? String(value).slice(0, 10) : value ?? ""]; })));
    setOpen(true); loadReferences(row);
  }
  function pickShipment(id: string) {
    const shipment = shipments.find((s) => s.id === id);
    if (!shipment) return setForm({ ...form, shipment_id: id });
    const subtotal = Math.round(Number(shipment.freight_amount));
    setForm({ ...form, shipment_id: id, client_id: shipment.client_id, subtotal, tax_amount: Math.round(subtotal * 0.16), due_on: form.due_on || isoToday(30), status: form.status || "draft" });
  }
  function pickVehicle(id: string) {
    const vehicle = vehicles.find((v) => v.id === id);
    setForm({ ...form, vehicle_id: id, odometer_km: form.odometer_km || (vehicle ? vehicle.odometer_km : "") });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault(); setSaving(true);
    // Empty fields are left out on create so the server's defaults apply; on edit they clear optional values.
    const entries: [string, string | number | null][] = [];
    for (const field of config.fields) {
      const raw = form[field.key];
      if (raw === "" || raw === undefined) { if (editing && !field.required) entries.push([field.key, null]); continue; }
      entries.push([field.key, field.type === "number" ? Number(raw) : raw]);
    }
    const payload = Object.fromEntries(entries);
    try {
      if (editing) await crmApi.update(resource, editing.id, payload); else await crmApi.create(resource, payload);
      toast.success(`${config.singular} ${editing ? "updated" : "created"}`); setOpen(false); load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Save failed"); }
    finally { setSaving(false); }
  }
  async function remove(row: RecordRow) {
    if (!(await confirmToast(`Delete this ${config.singular}?`, { description: "This action cannot be undone." }))) return;
    try { await crmApi.remove(resource, row.id); toast.success(`${config.singular} deleted`); load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Delete failed"); }
  }

  if (!ready) return <PageLoader message="Loading records" />;
  return <div>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-[#e8f5f1] text-[#0f5448]"><Icon size={21} /></span><div><h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{config.title}</h2><p className="mt-1 text-sm text-[#789088]">{config.description}</p></div></div>
      <button onClick={showCreate} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-lg shadow-orange-950/10 hover:bg-[#db5729]"><Plus size={17} />Add {config.singular}</button>
    </div>
    <Card className="overflow-hidden border-[#dce8e3]">
      <div className="flex flex-col gap-3 border-b border-[#edf2ef] p-4 lg:flex-row">
        <label className="relative flex-1"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8ba099]" /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={config.search} className="h-11 w-full rounded-xl border border-[#dce8e3] bg-[#f6faf8] pl-10 pr-3 text-sm outline-none placeholder:text-[#a9bbb5] focus:border-[#66a595] focus:bg-white focus:ring-4 focus:ring-emerald-50" /></label>
        {config.statusFilter && <CustomSelect variant="compact" aria-label="Status filter" value={status} onValueChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: config.statusFilter.label }, ...config.statusFilter.options.map((option) => ({ value: option, label: option.replaceAll("_", " ") }))]} className="h-11 min-w-[160px] text-sm capitalize" />}
        <button onClick={load} className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-sm font-bold text-[#54736b]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} />Refresh</button>
        <span className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#eef7f4] px-3 text-xs font-bold text-[#0f5448]"><Database size={15} />{total.toLocaleString()} records</span>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left">
        <thead><tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">{config.columns.map((column) => <th key={column.key} className="px-4 py-3.5 first:pl-5">{column.label}</th>)}<th className="px-5 py-3.5 text-right">Actions</th></tr></thead>
        <tbody className="divide-y divide-[#edf2ef]">
          {rows.map((row, index) => <motion.tr initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .02, .2) }} key={row.id} className="hover:bg-[#f8fbfa]">
            {config.columns.map((column) => <td key={column.key} className="max-w-[240px] truncate px-4 py-4 text-[13px] font-semibold text-[#46675e] first:pl-5">{column.format ? column.format(row) : String(row[column.key] ?? "—")}</td>)}
            <td className="px-5 py-4"><div className="flex justify-end gap-1">{config.printKind && <button type="button" onClick={() => setPrintId(row.id)} aria-label="View / print" title="View / print / save as PDF" className="grid size-8 place-items-center rounded-lg text-[#5f7e75] hover:bg-[#e9f5f1] hover:text-[#0f5448]"><Printer size={15} /></button>}<button aria-label="Edit" onClick={() => showEdit(row)} className="grid size-8 place-items-center rounded-lg text-[#5f7e75] hover:bg-[#e9f5f1] hover:text-[#0f5448]"><Pencil size={15} /></button><button aria-label="Delete" onClick={() => remove(row)} className="grid size-8 place-items-center rounded-lg text-[#9aa9a5] hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button></div></td>
          </motion.tr>)}
          {!loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="px-5 py-16 text-center"><Database size={28} className="mx-auto text-[#a8bab5]" /><p className="mt-3 font-bold text-[#54736b]">No records found</p><p className="mt-1 text-sm text-[#91a49f]">Add the first {config.singular} or adjust your search and filters.</p></td></tr>}
        </tbody>
      </table></div>
      <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} />
    </Card>

    <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[25px] bg-white shadow-2xl outline-none">
        <div className="flex items-center justify-between bg-[#0f5448] px-6 py-5 text-white"><div><Dialog.Title className="text-lg font-black capitalize">{editing ? "Edit" : "Add"} {config.singular}</Dialog.Title><Dialog.Description className="mt-1 text-xs text-emerald-100/65">Fields marked required must be filled. Changes are saved to PostgreSQL.</Dialog.Description></div><Dialog.Close className="grid size-9 place-items-center rounded-xl bg-white/10"><X size={18} /></Dialog.Close></div>
        <form onSubmit={save} className="grid gap-4 p-6 sm:grid-cols-2">
          {config.fields.filter((field) => !field.hidden).map((field) => <div key={field.key} className={cn(field.wide && "sm:col-span-2")}>
            {field.type === "select" ? <CustomSelect required={field.required} label={field.label} placeholder={field.example} value={String(form[field.key] ?? "")} onValueChange={(value) => setForm({ ...form, [field.key]: value })} options={(field.options ?? []).map((option) => ({ value: option, label: option.replaceAll("_", " ") }))} />
            : field.type === "vehicle" ? <CustomSelect required={field.required} label={field.label} placeholder={field.example} value={String(form[field.key] ?? "")} onValueChange={pickVehicle} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model}` }))} />
            : field.type === "shipment" ? <CustomSelect required={field.required} label={field.label} placeholder={shipments.length || editing ? field.example : "No delivered shipments are waiting for an invoice"} value={String(form[field.key] ?? "")} onValueChange={pickShipment} options={shipments.map((s) => ({ value: s.id, label: `${s.shipment_number} · ${s.client_name}${s.origin_city ? ` · ${s.origin_city} → ${s.destination_city}` : ""} · ${money(s.freight_amount)}` }))} />
            : <FloatingInput required={field.required} type={field.type ?? "text"} label={field.label} placeholder={field.example} value={form[field.key] ?? ""} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} />}
          </div>)}
          <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2"><Dialog.Close asChild><Button type="button" variant="secondary">Cancel</Button></Dialog.Close><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-extrabold text-white transition hover:bg-[#0b4239] disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}Save {config.singular}</button></div>
        </form>
      </Dialog.Content>
    </Dialog.Portal></Dialog.Root>
    {printId && config.printKind && <DocumentDialog kind={config.printKind} id={printId} onClose={() => setPrintId(null)} />}
  </div>;
}
