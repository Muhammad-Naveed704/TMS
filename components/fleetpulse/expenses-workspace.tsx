"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle, ArrowLeft, Ban, Banknote, Camera, Car, Check, CheckCircle2, CircleDollarSign, Clock3, Download, Eye, FileText,
  Fuel, Gauge, ImagePlus, Layers, Pencil, Plus, Receipt, ReceiptText, RefreshCw, RotateCcw, Search, ShieldAlert, ShieldCheck, Trash2,
  Truck, UtensilsCrossed, Wrench, X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirm-toast";
import { api, crmApi, type ArchivedResult } from "@/lib/api-client";
import { readUrlParam, useUrlSync } from "@/lib/url-state";
import { archivedToast } from "@/lib/archive-toast";
import { FloatingTextarea } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { DateRangePicker, type DateRange, type DateRangePreset } from "@/components/ui/date-range-picker";
import { cn } from "@/lib/utils";
import { PageSkeleton } from "@/components/ui/app-loader";
import { label } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";
import { ActivityHistory } from "./activity-history";

type Status = "paid" | "pending" | "rejected";
type Expense = {
  id: string; expense_number: string; vehicle_id: string | null; shipment_id: string | null;
  category: string; vendor: string | null; amount: number; status: Status;
  liters: number | null; incurred_at: string; receipt_number: string | null; notes: string | null;
  registration_number: string | null; shipment_number: string | null;
  load_id?: string | null; load_number?: string | null;
  created_at?: string; updated_at?: string | null; approved_at?: string | null;
  created_by_name?: string | null; updated_by_name?: string | null; approved_by_name?: string | null;
};
type LoadOption = { id: string; load_number: string; status: string; origin_city: string; destination_city: string; vehicle_id: string; registration_number: string };
type ExpenseResponse = {
  summary: { period_spend: number; fuel_cost: number; fuel_liters: number; pending_count: number; pending_amount: number; cost_per_km: number };
  transactions: Expense[]; total: number; page: number; pageSize: number;
  trend: { label: string; amount: number }[]; breakdown: { category: string; amount: number }[];
  by_vehicle?: { id: string; registration_number: string; amount: number; count: number }[];
  by_status?: { status: Status; amount: number; count: number }[];
  period: number;
};
type Vehicle = { id: string; registration_number: string; make: string; model: string };
type Slip = { id: string; file_name: string; mime_type: string; file_size: number; uploaded_at: string; uploaded_by_name: string };

const emptyData: ExpenseResponse = { summary: { period_spend: 0, fuel_cost: 0, fuel_liters: 0, pending_count: 0, pending_amount: 0, cost_per_km: 0 }, transactions: [], total: 0, page: 1, pageSize: 50, trend: [], breakdown: [], period: 90 };
const PAGE_SIZE = 50;
/** Expense types: words, icon and tint (same set the API accepts). */
const CATEGORIES: Record<string, { label: string; icon: typeof Fuel; tone: string; color: string }> = {
  fuel: { label: "Diesel / fuel", icon: Fuel, tone: "bg-teal-50 text-teal-700 ring-teal-200", color: "#0f766e" },
  toll: { label: "Toll", icon: Banknote, tone: "bg-yellow-50 text-yellow-700 ring-yellow-200", color: "#ca8a04" },
  challan: { label: "Route challan", icon: ShieldAlert, tone: "bg-red-50 text-red-700 ring-red-200", color: "#dc2626" },
  driver: { label: "Driver (food / allowance)", icon: UtensilsCrossed, tone: "bg-indigo-50 text-indigo-700 ring-indigo-200", color: "#4f46e5" },
  maintenance: { label: "Maintenance / repair", icon: Wrench, tone: "bg-orange-50 text-orange-700 ring-orange-200", color: "#ea580c" },
  parking: { label: "Parking", icon: Car, tone: "bg-violet-50 text-violet-700 ring-violet-200", color: "#7c3aed" },
  insurance: { label: "Insurance", icon: ShieldCheck, tone: "bg-sky-50 text-sky-700 ring-sky-200", color: "#0284c7" },
  other: { label: "Other", icon: Receipt, tone: "bg-slate-100 text-slate-600 ring-slate-200", color: "#64748b" },
};
const catOf = (key: string) => CATEGORIES[key] ?? CATEGORIES.other;
const STATUS_UI: Record<Status, { label: string; pill: string; dot: string; bar: string; icon: typeof Fuel }> = {
  paid: { label: "Paid", pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", bar: "#10b981", icon: CheckCircle2 },
  pending: { label: "Waiting for approval", pill: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500", bar: "#f59e0b", icon: Clock3 },
  rejected: { label: "Rejected", pill: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500", bar: "#f43f5e", icon: Ban },
};
const compactMoney = (value: number) => `Rs ${new Intl.NumberFormat("en-PK", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value ?? 0))}`;
const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const fmtDate = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value)) : "—");
const fmtDateTime = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—");
/** yyyy-mm-dd in the browser's local time zone. */
const toLocalDate = (value?: string) => { const date = value ? new Date(value) : new Date(); const offset = date.getTimezoneOffset() * 60_000; return new Date(date.getTime() - offset).toISOString().slice(0, 10); };
/** A picked date is saved as 12:00 local time, so it never slips to the day before/after. */
const dateToIso = (value: string) => new Date(`${value}T12:00:00`).toISOString();
const lastDaysRange = (days: number): DateRange => {
  const to = toLocalDate();
  const from = new Date(`${to}T12:00:00`);
  from.setDate(from.getDate() - days + 1);
  return { from: toLocalDate(from.toISOString()), to };
};
const EXPENSE_DATE_PRESETS: DateRangePreset[] = [
  { key: "7d", label: "7 days", description: "Current week", getRange: () => lastDaysRange(7) },
  { key: "30d", label: "30 days", description: "Recent expenses", getRange: () => lastDaysRange(30) },
  { key: "90d", label: "90 days", description: "Quarter", getRange: () => lastDaysRange(90) },
  { key: "365d", label: "12 months", description: "Yearly view", getRange: () => lastDaysRange(365) },
];
const displayDate = (value: string) => new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
const inputCls = "h-11 w-full rounded-xl border-[1.5px] border-slate-200 bg-surface px-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10";

function StatusPill({ status }: { status: Status }) {
  const t = useT(); const s = STATUS_UI[status] ?? STATUS_UI.paid;
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", s.pill)}><s.icon size={11} />{t(s.label)}</span>;
}
function CategoryIcon({ category, size = "md" }: { category: string; size?: "sm" | "md" | "lg" }) {
  const c = catOf(category);
  return <span className={cn("grid shrink-0 place-items-center ring-1", c.tone, size === "lg" ? "size-14 rounded-2xl" : size === "md" ? "size-9 rounded-xl" : "size-7 rounded-lg")}><c.icon size={size === "lg" ? 24 : size === "md" ? 16 : 13} /></span>;
}

type ExpenseFormState = { category: string; vendor: string; amount: string; status: Status; vehicle_id: string; load_id: string; liters: string; incurred_on: string; receipt_number: string; notes: string };
const formFrom = (expense: Expense | null): ExpenseFormState => expense
  ? { category: expense.category, vendor: expense.vendor ?? "", amount: String(expense.amount), status: expense.status, vehicle_id: expense.vehicle_id ?? "", load_id: expense.load_id ?? "", liters: expense.liters ? String(expense.liters) : "", incurred_on: toLocalDate(expense.incurred_at), receipt_number: expense.receipt_number ?? "", notes: expense.notes ?? "" }
  : { category: "fuel", vendor: "", amount: "", status: "paid", vehicle_id: "", load_id: "", liters: "", incurred_on: toLocalDate(), receipt_number: "", notes: "" };

/** Add / edit an expense. Mounted fresh each time, so it starts from `expense`. */
function ExpenseForm({ onCancel, expense, onSaved }: { onCancel: () => void; expense: Expense | null; onSaved: () => void }) {
  const t = useT();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]); const [loads, setLoads] = useState<LoadOption[]>([]); const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ExpenseFormState>(() => formFrom(expense));
  // Worked out once when the form opens (not during every render).
  const [quickDays] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 1); return { today: toLocalDate(), yesterday: toLocalDate(d.toISOString()) }; });
  useEffect(() => { crmApi.list<Vehicle>("vehicles").then(setVehicles).catch(() => undefined); api.get<LoadOption[]>("/api/loads/options").then(setLoads).catch(() => setLoads([])); }, []);
  const set = (patch: Partial<ExpenseFormState>) => setForm((f) => ({ ...f, ...patch }));
  const isFuel = form.category === "fuel"; const isChallan = form.category === "challan";
  const amount = Number(form.amount); const rate = isFuel && amount > 0 && Number(form.liters) > 0 ? amount / Number(form.liters) : null;
  const truck = vehicles.find((v) => v.id === form.vehicle_id); const trip = loads.find((l) => l.id === form.load_id);
  const c = catOf(form.category);
  const chip = (on: boolean) => cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.category) { toast.error(t("Pick the expense type")); return; }
    if (!(amount > 0)) { toast.error(t("Enter the amount")); return; }
    setSaving(true);
    const payload: Record<string, unknown> = { category: form.category, vendor: form.vendor.trim() || null, amount, vehicle_id: form.vehicle_id || null, load_id: form.load_id || null, liters: isFuel && form.liters ? Number(form.liters) : null, receipt_number: form.receipt_number.trim() || null, notes: form.notes.trim() || null, status: form.status };
    if (expense) { if (form.incurred_on !== toLocalDate(expense.incurred_at)) payload.incurred_at = dateToIso(form.incurred_on); }
    else { payload.shipment_id = null; payload.incurred_at = dateToIso(form.incurred_on); }
    try {
      const saved = expense ? await api.patch<{ auto_load_number?: string | null }>(`/api/expenses/${expense.id}`, payload) : await api.post<{ auto_load_number?: string | null }>("/api/expenses", payload);
      // The server links a truck-only expense to the trip that truck was on that day.
      const linked = saved?.auto_load_number ? ` · ${t("added to trip {trip}", { trip: saved.auto_load_number })}` : "";
      toast.success(expense ? t("Expense updated") : t("Expense saved"), { description: `${form.vendor.trim() || t(c.label)} · ${money(amount)}${linked}` });
      onCancel(); onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not save expense")); } finally { setSaving(false); }
  }

  return <form onSubmit={submit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
    <div className="min-w-0 space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-surface">
        <div className="border-b border-slate-100 px-5 py-3.5"><h3 className="text-[15px] font-semibold text-slate-900">{t("What was paid")}</h3><p className="text-xs text-slate-500">{t("Type, amount and where it was paid.")}</p></div>
        <div className="space-y-4 p-5">
          <div role="radiogroup" aria-label={t("Expense type")} className="flex flex-wrap gap-1.5">
            {Object.entries(CATEGORIES).map(([key, cat]) => { const on = form.category === key; return <button key={key} type="button" role="radio" aria-checked={on} onClick={() => set({ category: key })}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] ps-1 pe-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>
              <span className={cn("grid size-7 place-items-center rounded-full", on ? "bg-white/15 text-white" : cn("ring-1", cat.tone))}><cat.icon size={13} /></span>{t(cat.label)}</button>; })}
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <label className="block"><span className="mb-1 block text-[11px] font-semibold text-slate-600">{t("Amount (PKR)")} <span className="text-rose-500">*</span></span>
              <span className="relative block"><span className="absolute start-4 top-1/2 -translate-y-1/2 text-sm font-black text-slate-400">Rs</span>
                <input required type="number" min="1" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="38,500" className="h-14 w-full rounded-2xl border-[1.5px] border-slate-200 bg-surface ps-12 pe-4 text-2xl font-black tracking-tight text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /></span></label>
            {isFuel ? <label className="block"><span className="mb-1 block text-[11px] font-semibold text-slate-600">{t("Liters")}</span>
              <span className="relative block"><input type="number" min="0.01" step="0.01" value={form.liters} onChange={(e) => set({ liters: e.target.value })} placeholder="270" className="h-14 w-full rounded-2xl border-[1.5px] border-slate-200 bg-surface px-4 pe-20 text-xl font-bold outline-none focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /><span className="absolute end-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">{rate ? `Rs ${rate.toFixed(1)}/L` : "L"}</span></span></label>
            : <label className="block"><span className="mb-1 block text-[11px] font-semibold text-slate-600">{isChallan ? t("Challan no.") : t("Receipt / slip no.")}</span><input value={form.receipt_number} onChange={(e) => set({ receipt_number: isChallan ? e.target.value.toUpperCase() : e.target.value })} placeholder={isChallan ? "e.g. NHMP-458812" : t("Optional")} className={cn("h-14 w-full rounded-2xl border-[1.5px] bg-surface px-4 text-base font-semibold outline-none focus:ring-4", isChallan ? "border-red-200 font-mono focus:border-red-500 focus:ring-red-500/10" : "border-slate-200 focus:border-(--fp-ln-0f5448) focus:ring-(--fp-ln-0f5448)/10")} /></label>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-[11px] font-semibold text-slate-600">{isFuel ? t("Pump / place") : isChallan ? t("Issued by / place") : t("Paid to / place")}</span><input value={form.vendor} onChange={(e) => set({ vendor: e.target.value })} placeholder={isFuel ? "e.g. PSO Hyderabad" : isChallan ? "e.g. Motorway police, M-9" : "e.g. M-Tag Motorway"} className={inputCls} /></label>
            <div>
              <label className="block"><span className="mb-1 block text-[11px] font-semibold text-slate-600">{t("Date")} <span className="text-rose-500">*</span></span><input required type="date" max={toLocalDate()} value={form.incurred_on} onChange={(e) => set({ incurred_on: e.target.value })} className={inputCls} /></label>
              <div className="mt-1.5 flex gap-1.5">{([["Today", quickDays.today], ["Yesterday", quickDays.yesterday]] as const).map(([l, v]) => <button key={l} type="button" onClick={() => set({ incurred_on: v })} className={chip(form.incurred_on === v)}>{t(l)}</button>)}</div>
            </div>
            {isFuel && <label className="block sm:col-span-2"><span className="mb-1 block text-[11px] font-semibold text-slate-600">{t("Receipt / slip no.")}</span><input value={form.receipt_number} onChange={(e) => set({ receipt_number: e.target.value })} placeholder="e.g. PSO-88412" className={inputCls} /></label>}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-surface">
        <div className="border-b border-slate-100 px-5 py-3.5"><h3 className="text-[15px] font-semibold text-slate-900">{t("Truck & trip")}</h3><p className="text-xs text-slate-500">{t("Linking it puts the cost on the trip's expenses, challan and profit.")}</p></div>
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <CustomSelect label={t("Truck")} placeholder={t("Select the truck (optional)")} value={form.vehicle_id} onValueChange={(vehicle_id) => set({ vehicle_id })} options={[{ value: "", label: t("No truck") }, ...vehicles.map((v) => ({ value: v.id, label: v.registration_number, description: `${v.make} ${v.model}` }))]} />
          <CustomSelect hint={!form.load_id && form.vehicle_id ? t("Empty: added to this truck's trip on that date") : undefined} label={t("Trip")} placeholder={t("Select the trip (fills the truck)")} value={form.load_id} onValueChange={(load_id) => { const picked = loads.find((l) => l.id === load_id); set({ load_id, vehicle_id: picked?.vehicle_id || form.vehicle_id }); }} options={[{ value: "", label: t("No trip") }, ...loads.map((l) => ({ value: l.id, label: `${l.load_number} · ${l.registration_number}`, description: `${l.origin_city} → ${l.destination_city} · ${t(label("load", l.status))}` }))]} />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-surface">
        <div className="border-b border-slate-100 px-5 py-3.5"><h3 className="text-[15px] font-semibold text-slate-900">{t("Status & notes")}</h3></div>
        <div className="space-y-4 p-5">
          <div role="radiogroup" className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            {((expense ? ["paid", "pending", "rejected"] : ["paid", "pending"]) as Status[]).map((s) => { const on = form.status === s; const ui = STATUS_UI[s]; return <button key={s} type="button" role="radio" aria-checked={on} onClick={() => set({ status: s })} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 transition", on ? (s === "paid" ? "bg-emerald-solid text-white" : s === "pending" ? "bg-amber-500 text-white" : "bg-rose-500 text-white") : "text-slate-600 hover:bg-surface")}><ui.icon size={13} />{t(ui.label)}</button>; })}
          </div>
          <FloatingTextarea label={t("Notes")} placeholder={isChallan ? t("e.g. Overspeeding near Jamshoro") : t("e.g. Diesel at Sukkur on the way to Karachi")} rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </div>
      </section>
    </div>

    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <CategoryIcon category={form.category} />
          <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{expense ? expense.expense_number : t("New expense")}</p><p className="truncate text-sm font-bold text-slate-900">{t(c.label)}</p></div>
        </div>
        <div className="px-5 py-4">
          <p className={cn("text-3xl font-black tracking-tight", amount > 0 ? "text-slate-900" : "text-slate-300")}>{amount > 0 ? money(amount) : "Rs 0"}</p>
          <div className="mt-2"><StatusPill status={form.status} /></div>
          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            {[[t("Date"), form.incurred_on ? displayDate(form.incurred_on) : "—"], [isFuel ? t("Pump") : t("Place"), form.vendor || "—"], ...(isFuel && form.liters ? [[t("Fuel"), `${form.liters} L${rate ? ` · Rs ${rate.toFixed(1)}/L` : ""}`]] : []), [t("Truck"), truck?.registration_number ?? "—"], [t("Trip"), trip?.load_number ?? (form.vehicle_id ? t("Found on save") : "—")]].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{k}</dt><dd className="truncate text-end font-medium text-slate-800">{v}</dd></div>)}
          </dl>
        </div>
        <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <button disabled={saving || !(amount > 0)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{expense ? t("Save changes") : t("Save expense")}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t("Cancel")}</button>
          <p className="text-center text-[11px] text-slate-400">{t("Saved with your name and the time.")}</p>
        </div>
      </div>
    </aside>
  </form>;
}

/** One expense: amount, approval, links, slips and history. */
function ExpenseView({ expense: initial, onEdit, onDelete, onChanged }: { expense: Expense; onEdit: (expense: Expense) => void; onDelete: (expense: Expense) => void; onChanged: () => void }) {
  const t = useT();
  const [expense, setExpense] = useState<Expense>(initial);
  const [slips, setSlips] = useState<Slip[] | null>(null);
  const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    try { setExpense(await api.get<Expense>(`/api/expenses/${initial.id}`)); } catch { /* keep what we have */ }
    try { setSlips(await api.get<Slip[]>(`/api/expenses/${initial.id}/slips`)); } catch { setSlips([]); }
  }, [initial.id]);
  useEffect(() => { const timer = setTimeout(refresh, 0); return () => clearTimeout(timer); }, [refresh]);
  const c = catOf(expense.category);
  const rate = expense.category === "fuel" && expense.liters ? Number(expense.amount) / Number(expense.liters) : null;

  async function setStatus(status: Status) {
    setBusy(true);
    try { await api.patch(`/api/expenses/${expense.id}`, { status }); toast.success(status === "paid" ? t("Marked as paid") : status === "rejected" ? t("Expense rejected") : t("Sent back for approval")); await refresh(); setHistoryKey((k) => k + 1); onChanged(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not update the expense")); }
    finally { setBusy(false); }
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.some((f) => !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(f.type) || f.size > 5 * 1024 * 1024)) { toast.error(t("Use JPG, PNG, WEBP or PDF files up to 5 MB each")); return; }
    setUploading(true);
    try { for (const file of files) { const body = new FormData(); body.append("file", file); await api.postForm(`/api/expenses/${expense.id}/slips`, body); } toast.success(t("Slip uploaded")); await refresh(); setHistoryKey((k) => k + 1); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not upload the slip")); }
    finally { setUploading(false); }
  }
  async function removeSlip(slip: Slip) {
    if (!(await confirmToast(t("Remove this slip?"), { danger: true, description: slip.file_name, confirmLabel: t("Yes"), cancelLabel: t("No") }))) return;
    try { await api.delete(`/api/expenses/${expense.id}/slips/${slip.id}`); await refresh(); setHistoryKey((k) => k + 1); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not remove the slip")); }
  }
  const slipUrl = (slip: Slip, download = false) => `/api/expenses/${expense.id}/slips/${slip.id}${download ? "?download=1" : ""}`;

  return <div className="w-full space-y-5">
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
      <div className="h-1" style={{ background: c.color }} />
      <div className="flex flex-col gap-5 p-5 sm:p-7 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <CategoryIcon category={expense.category} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">{expense.expense_number}</span><StatusPill status={expense.status} /><span className="text-xs text-slate-500">{t(c.label)}</span></div>
            <p className="mt-1.5 text-3xl font-black tracking-tight text-slate-900">{money(expense.amount)}</p>
            <p className="mt-1 text-sm text-slate-500">{[expense.vendor, fmtDate(expense.incurred_at)].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onDelete(expense)} aria-label={t("Delete")} title={t("Delete")} className="grid size-10 place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
          <button type="button" onClick={() => onEdit(expense)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />{t("Edit expense")}</button>
          {expense.status === "pending" && <>
            <button type="button" disabled={busy} onClick={() => setStatus("rejected")} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 bg-surface px-3.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"><Ban size={15} />{t("Reject")}</button>
            <button type="button" disabled={busy} onClick={() => setStatus("paid")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-solid px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-solid-strong disabled:opacity-60">{busy ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}{t("Mark as paid")}</button>
          </>}
          {expense.status !== "pending" && <button type="button" disabled={busy} onClick={() => setStatus("pending")} className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-60"><RotateCcw size={14} />{t("Back to waiting")}</button>}
        </div>
      </div>
      {expense.status === "pending" && <p className="flex items-center gap-2 border-t border-amber-100 bg-amber-50 px-5 py-2.5 text-xs font-semibold text-amber-900 sm:px-7"><Clock3 size={14} />{t("Waiting for approval. Check the slip, then mark it paid or reject it.")}</p>}
    </section>

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { icon: Truck, k: "Truck", v: expense.registration_number ?? t("No truck"), href: expense.vehicle_id ? `/fleet?view=${expense.vehicle_id}` : undefined },
        { icon: Layers, k: "Trip", v: expense.load_number ?? t("No trip"), href: expense.load_id ? `/routes?load=${expense.load_id}` : undefined },
        expense.category === "fuel" ? { icon: Fuel, k: "Fuel", v: expense.liters ? `${Number(expense.liters).toLocaleString("en-PK")} L` : "—", sub: rate ? `Rs ${rate.toFixed(1)} / L` : undefined } : { icon: ReceiptText, k: expense.category === "challan" ? "Challan no." : "Receipt / slip no.", v: expense.receipt_number ?? "—" },
        { icon: FileText, k: "Shipment", v: expense.shipment_number ?? t("No shipment") },
      ].map((s) => <div key={s.k} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><s.icon size={17} /></span>
        <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(s.k)}</p>{"href" in s && s.href ? <a href={s.href} className="block truncate font-mono text-base font-bold text-slate-900 hover:text-(--fp-tx-0f5448) hover:underline">{s.v}</a> : <p className="truncate text-base font-bold text-slate-900">{s.v}</p>}{"sub" in s && s.sub && <p className="text-[11px] text-slate-400">{s.sub}</p>}</div>
      </div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-surface p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900"><Camera size={16} />{t("Slips")}{slips && slips.length > 0 && <span className="rounded-full bg-slate-100 px-2 text-xs text-slate-600">{slips.length}</span>}</h3>
            <button type="button" disabled={uploading} onClick={() => fileInput.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink-900 px-3 text-xs font-semibold text-white hover:bg-ink-800 disabled:opacity-60">{uploading ? <RefreshCw size={13} className="animate-spin" /> : <ImagePlus size={13} />}{t("Upload slip")}</button>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void upload(files); }} />
          </div>
          {slips === null ? <p className="flex items-center gap-2 text-sm text-slate-500"><RefreshCw size={14} className="animate-spin" />{t("Loading")}</p>
          : slips.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{slips.map((slip) => <figure key={slip.id} className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <a href={slipUrl(slip)} target="_blank" rel="noreferrer" className="relative block aspect-[4/3] bg-surface">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, logged-in file from our API */}
              {slip.mime_type.startsWith("image/") ? <img src={slipUrl(slip)} alt={slip.file_name} loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-slate-400"><FileText size={28} /></span>}
              <span className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100"><Eye size={20} /></span>
            </a>
            <figcaption className="flex items-center gap-1 px-2 py-1.5"><span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-slate-800">{slip.file_name}</span><span className="block truncate text-[10px] text-slate-400">{slip.uploaded_by_name} · {fmtDate(slip.uploaded_at)}</span></span>
              <a href={slipUrl(slip, true)} aria-label={t("Download")} className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-surface hover:text-slate-800"><Download size={13} /></a>
              <button type="button" onClick={() => removeSlip(slip)} aria-label={t("Remove")} className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={13} /></button></figcaption>
          </figure>)}</div>
          : <button type="button" onClick={() => fileInput.current?.click()} className="grid w-full place-items-center rounded-xl border-2 border-dashed border-slate-200 py-8 text-center text-slate-400 transition hover:border-slate-400 hover:text-slate-700"><Camera size={22} /><span className="mt-1.5 text-sm font-semibold">{t("No slip yet")}</span><span className="text-xs">{t("Upload a photo of the slip, ticket or challan")}</span></button>}
        </section>
        {expense.notes && <section className="rounded-2xl border border-slate-200 bg-surface p-5"><h3 className="mb-2 text-[15px] font-semibold text-slate-900">{t("Notes")}</h3><p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{expense.notes}</p></section>}
        <ActivityHistory key={historyKey} entity="expense" id={expense.id} />
      </div>
      <aside className="min-w-0 space-y-3 xl:self-start">
        {[
          { icon: Plus, k: "Entered by", name: expense.created_by_name, at: expense.created_at },
          { icon: Pencil, k: "Last edited by", name: expense.updated_by_name, at: expense.updated_at },
          { icon: expense.status === "rejected" ? Ban : CheckCircle2, k: expense.status === "rejected" ? "Rejected by" : "Approved by", name: expense.status === "pending" ? null : expense.approved_by_name, at: expense.status === "pending" ? null : expense.approved_at },
        ].map((r) => <div key={r.k} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><r.icon size={16} /></span>
          <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(r.k)}</p><p className="truncate text-sm font-bold text-slate-900">{r.name || "—"}</p><p className="text-[11px] text-slate-400">{r.at ? fmtDateTime(r.at) : t("Not yet")}</p></div>
        </div>)}
      </aside>
    </div>
  </div>;
}

function KpiCard({ label: title, value, note, icon: Icon, tone, delay, onClick, active }: { label: string; value: string; note: string; icon: typeof Fuel; tone: string; delay: number; onClick?: () => void; active?: boolean }) {
  const Tag = onClick ? motion.button : motion.article;
  return <Tag type={onClick ? "button" : undefined} onClick={onClick} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: .35 }}
    className={cn("flex items-center gap-3 rounded-2xl border bg-surface p-4 text-start transition", onClick && "hover:-translate-y-0.5 hover:shadow-md", active ? "border-slate-900 ring-2 ring-slate-900/10" : "border-slate-200")}>
    <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", tone)}><Icon size={19} /></span>
    <div className="min-w-0"><p className="truncate text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{title}</p><p className="truncate text-xl font-bold tracking-tight text-slate-900">{value}</p><p className="truncate text-[11px] text-slate-400">{note}</p></div>
  </Tag>;
}

export function ExpensesWorkspace() {
  const t = useT();
  const [data, setData] = useState<ExpenseResponse>(emptyData); const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>(() => lastDaysRange(90)); const [query, setQuery] = useState(""); const [category, setCategory] = useState("all"); const [status, setStatus] = useState("all"); const [sort, setSort] = useState("newest");
  const [loadingMore, setLoadingMore] = useState(false); const loadingMoreRef = useRef(false); const requestRef = useRef(0);
  const [creating, setCreating] = useState(() => readUrlParam("new") === "1"); const [editing, setEditing] = useState<Expense | null>(null); const [viewing, setViewing] = useState<Expense | null>(null);
  // ?view= / ?edit= / ?new=1 keep the open page across a refresh. The record is fetched once on open.
  const [restoreId] = useState(() => ({ view: readUrlParam("view"), edit: readUrlParam("edit") }));
  const [restoring, setRestoring] = useState(Boolean(restoreId.view || restoreId.edit));
  useUrlSync({ view: viewing?.id ?? (restoring ? restoreId.view : null), edit: editing?.id ?? (restoring ? restoreId.edit : null), new: creating && "1" });
  useEffect(() => {
    const id = restoreId.edit ?? restoreId.view;
    if (!id) return;
    let alive = true;
    api.get<Expense>(`/api/expenses/${id}`)
      .then((row) => { if (!alive) return; if (restoreId.edit) setEditing(row); else setViewing(row); })
      .catch(() => { /* deleted or no access: stay on the list */ })
      .finally(() => { if (alive) setRestoring(false); });
    return () => { alive = false; };
  }, [restoreId]);
  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    loadingMoreRef.current = false; setLoadingMore(false); setLoading(true);
    const params = new URLSearchParams({ from: dateRange.from, to: dateRange.to, category, status, sort, page: "1", pageSize: String(PAGE_SIZE) });
    if (query.trim()) params.set("q", query.trim());
    try {
      const result = await api.get<ExpenseResponse>(`/api/expenses?${params}`);
      if (requestRef.current === requestId) setData(result);
    } catch (error) {
      if (requestRef.current === requestId) toast.error(error instanceof Error ? error.message : t("Could not load expenses"));
    } finally {
      if (requestRef.current === requestId) { setLoading(false); setReady(true); }
    }
  }, [dateRange, category, status, sort, query, t]);
  useEffect(() => { const timer = setTimeout(load, 220); return () => clearTimeout(timer); }, [load]);
  const loadMore = useCallback(async () => {
    if (loading || loadingMoreRef.current || data.transactions.length >= data.total) return;
    const requestId = requestRef.current;
    const params = new URLSearchParams({ from: dateRange.from, to: dateRange.to, category, status, sort, page: String(data.page + 1), pageSize: String(PAGE_SIZE) });
    if (query.trim()) params.set("q", query.trim());
    loadingMoreRef.current = true; setLoadingMore(true);
    try {
      const result = await api.get<ExpenseResponse>(`/api/expenses?${params}`);
      if (requestRef.current === requestId) setData((current) => ({ ...result, transactions: [...current.transactions, ...result.transactions] }));
    } catch (error) {
      if (requestRef.current === requestId) toast.error(error instanceof Error ? error.message : t("Could not load more expenses"));
    } finally {
      if (requestRef.current === requestId) { loadingMoreRef.current = false; setLoadingMore(false); }
    }
  }, [loading, data.transactions.length, data.total, data.page, dateRange, category, status, sort, query, t]);
  const rangeText = `${displayDate(dateRange.from)} – ${displayDate(dateRange.to)}`;
  const totalBreakdown = useMemo(() => data.breakdown.reduce((sum, item) => sum + Number(item.amount), 0), [data.breakdown]);
  const trend = useMemo(() => data.trend.map((row) => ({ ...row, amount: Number(row.amount) })), [data.trend]);
  const byVehicle = data.by_vehicle ?? [];
  const vehiclePeak = Math.max(1, ...byVehicle.map((v) => Number(v.amount)));
  const statusTotals = (["paid", "pending", "rejected"] as Status[]).map((s) => { const row = data.by_status?.find((r) => r.status === s); return { status: s, amount: Number(row?.amount ?? 0), count: row?.count ?? 0 }; });
  const statusSum = statusTotals.reduce((s, r) => s + r.amount, 0);
  function markFiltersLoading() { requestRef.current += 1; loadingMoreRef.current = false; setLoadingMore(false); setLoading(true); }
  function showCreate() { setEditing(null); setViewing(null); setCreating(true); }
  function showEdit(expense: Expense) { setViewing(null); setCreating(false); setEditing(expense); }
  function closePage() { setCreating(false); setEditing(null); setViewing(null); }
  async function remove(expense: Expense) { if (!(await confirmToast(t("Delete {number}?", { number: expense.expense_number }), { danger: true, description: t("It moves to the archive. You can restore it for 30 days."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return; try { const result = await api.delete<ArchivedResult>(`/api/expenses/${expense.id}`); archivedToast(t("Expense deleted"), result?.archive_id, load); if (viewing?.id === expense.id) setViewing(null); load(); } catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); } }
  async function exportCsv() { const all: Expense[] = []; try { for (let p = 1; p <= Math.min(30, Math.ceil(data.total / 200)); p++) { const params = new URLSearchParams({ from: dateRange.from, to: dateRange.to, category, status, sort, page: String(p), pageSize: "200" }); if (query.trim()) params.set("q", query.trim()); all.push(...(await api.get<ExpenseResponse>(`/api/expenses?${params}`)).transactions); } } catch (error) { toast.error(error instanceof Error ? error.message : t("Export failed")); return; } const headers = [t("Expense #"), t("Date"), t("Vendor"), t("Category"), t("Vehicle"), t("Shipment"), t("Load"), t("Status"), t("Amount"), t("Receipt")]; const lines = all.map((row) => [row.expense_number, new Date(row.incurred_at).toISOString().slice(0, 10), row.vendor ?? "", row.category, row.registration_number ?? "", row.shipment_number ?? "", row.load_number ?? "", row.status, row.amount, row.receipt_number ?? ""].map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")); const blob = new Blob([[headers.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `fleetpulse-expenses-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url); toast.success(t("Expense CSV downloaded")); }

  const backHeader = (title: string, sub: string) => <header className="flex items-center gap-3">
    <button type="button" onClick={closePage} aria-label={t("Back to expenses")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 transition hover:bg-slate-50"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
    <div className="min-w-0"><h2 className="truncate text-2xl font-bold tracking-tight text-slate-900">{title}</h2><p className="mt-0.5 truncate text-sm text-slate-500">{sub}</p></div>
  </header>;

  if (!ready) return <PageSkeleton message={t("Loading expenses")} />;
  if (viewing) return <div className="space-y-5">{backHeader(t("Expense details"), viewing.expense_number)}<ExpenseView key={viewing.id} expense={viewing} onEdit={showEdit} onDelete={remove} onChanged={() => void load()} /></div>;
  if (creating || editing) return <div className="space-y-5">{backHeader(editing ? t("Edit expense") : t("Add an expense"), editing ? editing.expense_number : t("Enter a cost and link it to a truck or trip."))}<ExpenseForm key={editing?.id ?? "new"} onCancel={closePage} expense={editing} onSaved={() => { void load(); }} /></div>;

  return <div className="space-y-5">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="text-[11px] font-semibold uppercase tracking-[.14em] text-slate-500">{t("Accounts")}</p><h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{t("Fuel & Expenses")}</h2><p className="mt-1 text-sm text-slate-500">{t("Track fuel and other costs, and profit per trip.")}</p></div>
      <div className="flex flex-wrap gap-2">
        <DateRangePicker value={dateRange} presets={EXPENSE_DATE_PRESETS} buttonLabel="Dates" title="Expense date range" description="Choose the date range for expenses." onApply={(range) => { setDateRange(range); markFiltersLoading(); }} />
        <button onClick={exportCsv} className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"><Download size={16} />{t("Export CSV")}</button>
        <button onClick={showCreate} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239)"><Plus size={17} />{t("Add expense")}</button>
      </div>
    </header>

    <section aria-label={t("Expense totals")} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <KpiCard label={t("Spent in period")} value={money(data.summary.period_spend)} note={t("{period} · rejected not counted", { period: rangeText })} icon={CircleDollarSign} tone="bg-slate-100 text-slate-600" delay={.02} />
      <KpiCard label={t("Fuel cost")} value={money(data.summary.fuel_cost)} note={t("{liters} liters · {pct}% of spend", { liters: Number(data.summary.fuel_liters).toLocaleString("en-PK", { maximumFractionDigits: 0 }), pct: data.summary.period_spend ? Math.round((Number(data.summary.fuel_cost) / Number(data.summary.period_spend)) * 100) : 0 })} icon={Fuel} tone="bg-teal-50 text-teal-700" delay={.06} onClick={() => { setCategory(category === "fuel" ? "all" : "fuel"); markFiltersLoading(); }} active={category === "fuel"} />
      <KpiCard label={t("Cost per km")} value={money(data.summary.cost_per_km)} note={t("All trucks · selected dates")} icon={Gauge} tone="bg-sky-50 text-sky-700" delay={.1} />
      <KpiCard label={t("Waiting for approval")} value={String(data.summary.pending_count)} note={t("{amount} · all dates", { amount: money(data.summary.pending_amount) })} icon={AlertTriangle} tone="bg-amber-50 text-amber-700" delay={.14} onClick={() => { setStatus(status === "pending" ? "all" : "pending"); markFiltersLoading(); }} active={status === "pending"} />
    </section>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      {/* spend by month: bars, one series */}
      <section className="rounded-2xl border border-slate-200 bg-surface">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h3 className="text-[15px] font-semibold text-slate-900">{t("Spend by month")}</h3><p className="text-xs text-slate-500">{t("All expense types in the selected dates")}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{rangeText}</span></header>
        <div dir="ltr" className="keep-ltr h-[280px] px-3 py-4">
          {trend.length ? <ResponsiveContainer><BarChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
            <YAxis axisLine={false} tickLine={false} width={56} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(value) => compactMoney(Number(value)).replace("Rs ", "")} />
            <Tooltip cursor={{ fill: "#f8fafc" }} formatter={(value) => [money(Number(value)), t("Spent")]} contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", boxShadow: "0 12px 30px rgba(15,23,42,.08)", fontSize: 12 }} />
            <Bar dataKey="amount" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={44} />
          </BarChart></ResponsiveContainer> : <p className="grid h-full place-items-center text-sm text-slate-400">{t("No expenses in these dates.")}</p>}
        </div>
      </section>

      {/* spend by type: ranked bars with labels (no pie) */}
      <section className="rounded-2xl border border-slate-200 bg-surface">
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h3 className="text-[15px] font-semibold text-slate-900">{t("Spend by type")}</h3><p className="text-xs text-slate-500">{t("Click a type to filter the list")}</p></div><p className="text-sm font-bold text-slate-900">{money(totalBreakdown)}</p></header>
        <ul className="space-y-2.5 p-5">
          {data.breakdown.map((item) => { const c = catOf(item.category); const pct = totalBreakdown ? (Number(item.amount) / totalBreakdown) * 100 : 0; const on = category === item.category; return <li key={item.category}>
            <button type="button" onClick={() => { setCategory(on ? "all" : item.category); markFiltersLoading(); }} className={cn("w-full rounded-xl px-2 py-1.5 text-start transition", on ? "bg-slate-100" : "hover:bg-slate-50")} title={money(Number(item.amount))}>
              <span className="flex items-center gap-2 text-xs"><CategoryIcon category={item.category} size="sm" /><span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{t(c.label)}</span><span className="tabular-nums text-slate-500">{compactMoney(Number(item.amount))}</span><b className="w-10 text-end tabular-nums text-slate-900">{pct < 1 && pct > 0 ? "<1" : Math.round(pct)}%</b></span>
              <span className="ms-9 mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-(--fp-bg-0f766e)" style={{ width: `${Math.max(pct, pct > 0 ? 1.5 : 0)}%` }} /></span>
            </button>
          </li>; })}
          {!data.breakdown.length && <li className="py-8 text-center text-sm text-slate-400">{t("No expenses in these dates.")}</li>}
        </ul>
      </section>
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section className="rounded-2xl border border-slate-200 bg-surface">
        <header className="border-b border-slate-100 px-5 py-4"><h3 className="text-[15px] font-semibold text-slate-900">{t("Trucks that cost the most")}</h3><p className="text-xs text-slate-500">{t("Paid and waiting, in the selected dates")}</p></header>
        {byVehicle.length ? <ul className="grid gap-x-6 gap-y-3 p-5 md:grid-cols-2">{byVehicle.map((v, i) => <li key={v.id}><a href={`/fleet?view=${v.id}`} className="group block">
          <span className="flex items-center gap-2 text-sm"><span className="grid size-6 place-items-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">{i + 1}</span><span className="min-w-0 flex-1 truncate font-mono font-semibold text-slate-900 group-hover:underline">{v.registration_number}</span><span className="text-xs text-slate-400">{t("{count} entries", { count: v.count })}</span><b className="tabular-nums text-slate-900">{compactMoney(Number(v.amount))}</b></span>
          <span className="ms-8 mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-indigo-solid" style={{ width: `${(Number(v.amount) / vehiclePeak) * 100}%` }} /></span>
        </a></li>)}</ul> : <p className="py-10 text-center text-sm text-slate-400">{t("No truck expenses in these dates.")}</p>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-surface p-5">
        <div className="flex items-baseline justify-between"><h3 className="text-[15px] font-semibold text-slate-900">{t("By approval")}</h3><p className="text-sm font-bold text-slate-900">{money(statusSum)}</p></div>
        {statusSum > 0 && <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">{statusTotals.filter((s) => s.amount > 0).map((s) => <span key={s.status} className="h-full border-e-2 border-surface last:border-e-0" style={{ width: `${(s.amount / statusSum) * 100}%`, background: STATUS_UI[s.status].bar }} title={`${t(STATUS_UI[s.status].label)}: ${money(s.amount)}`} />)}</div>}
        <ul className="mt-3 space-y-1">{statusTotals.map((s) => { const on = status === s.status; const ui = STATUS_UI[s.status]; return <li key={s.status}><button type="button" onClick={() => { setStatus(on ? "all" : s.status); markFiltersLoading(); }} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition", on ? "bg-slate-100" : "hover:bg-slate-50")}>
          <ui.icon size={14} style={{ color: ui.bar }} /><span className="flex-1 text-start text-slate-700">{t(ui.label)}<span className="text-slate-400"> · {s.count}</span></span><b className="tabular-nums text-slate-900">{money(s.amount)}</b>
        </button></li>; })}</ul>
      </section>
    </div>

    {/* list */}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface">
      <header className="space-y-3 border-b border-slate-100 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="me-auto"><h3 className="text-[15px] font-semibold text-slate-900">{t("Expenses")}</h3><p className="text-xs text-slate-500">{t("{count} expenses found", { count: data.total.toLocaleString() })}</p></div>
          <label className="relative min-w-[240px] flex-1 sm:max-w-md">
            <span className="sr-only">{t("Search expenses")}</span>
            {loading ? <RefreshCw size={16} className="absolute start-3 top-1/2 -translate-y-1/2 animate-spin text-(--fp-tx-0f5448)" /> : <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />}
            <input value={query} onChange={(event) => { setQuery(event.target.value); markFiltersLoading(); }} placeholder={t("Search expense no., truck, trip or place…")} className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 ps-10 pe-3 text-sm outline-none focus:border-slate-400 focus:bg-surface" />
          </label>
          <CustomSelect variant="compact" aria-label={t("Sort by")} containerClassName="w-[150px]" className="h-10 min-w-[150px] px-2 text-xs" value={sort} onValueChange={(value) => { setSort(value); markFiltersLoading(); }} options={[{ value: "newest", label: t("Newest first") }, { value: "oldest", label: t("Oldest first") }, { value: "amount_desc", label: t("Highest amount") }, { value: "amount_asc", label: t("Lowest amount") }]} />
          <button type="button" onClick={load} aria-label={t("Refresh expense data")} className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
        </div>
        <div className="scrollbar-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          {[{ key: "all", label: "All types" }, ...Object.entries(CATEGORIES).map(([key, c]) => ({ key, label: c.label }))].map((c) => { const on = category === c.key; return <button key={c.key} type="button" onClick={() => { setCategory(c.key); markFiltersLoading(); }} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>{c.key !== "all" && <span className="size-1.5 rounded-full" style={{ background: catOf(c.key).color }} />}{t(c.label)}</button>; })}
          <span className="mx-1 w-px shrink-0 bg-slate-200" />
          {(["all", "paid", "pending", "rejected"] as const).map((s) => { const on = status === s; return <button key={s} type="button" onClick={() => { setStatus(s); markFiltersLoading(); }} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>{s !== "all" && <span className={cn("size-1.5 rounded-full", STATUS_UI[s].dot)} />}{s === "all" ? t("All statuses") : t(STATUS_UI[s].label)}</button>; })}
        </div>
      </header>
      <div className="max-h-[68vh] overflow-auto" onScroll={(event) => { const element = event.currentTarget; if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) void loadMore(); }}>
        <table className="w-full min-w-[980px] text-start">
          <caption className="sr-only">{t("Expenses with type, place, truck, status and amount")}</caption>
          <colgroup><col className="w-[26%]" /><col className="w-[20%]" /><col className="w-[18%]" /><col className="w-[11%]" /><col className="w-[11%]" /><col className="w-[14%]" /></colgroup>
          <thead className="sticky top-0 z-10"><tr className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[.06em] text-slate-500 shadow-[0_1px_0_#f1f5f9]">
            <th scope="col" className="px-5 py-3 text-start">{t("Expense")}</th><th scope="col" className="px-3 py-3 text-start">{t("Place / slip")}</th><th scope="col" className="px-3 py-3 text-start">{t("Truck / trip")}</th><th scope="col" className="px-3 py-3 text-start">{t("Status")}</th><th scope="col" className="px-3 py-3 text-end">{t("Amount")}</th><th scope="col" className="px-5 py-3 text-end"><span className="sr-only">{t("Actions")}</span></th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.transactions.map((expense) => { const c = catOf(expense.category); return <tr key={expense.id} tabIndex={0} title={t("View details")} onClick={() => setViewing(expense)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setViewing(expense); } }} className="group cursor-pointer outline-none transition-colors hover:bg-slate-50 focus-visible:bg-slate-50">
              <td className="px-5 py-3"><div className="flex min-w-0 items-center gap-3"><CategoryIcon category={expense.category} /><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{t(c.label)}{expense.liters ? <span className="ms-1.5 text-xs font-medium text-slate-400">{Number(expense.liters).toLocaleString("en-PK")} L</span> : null}</p><p className="truncate text-xs text-slate-400"><span className="font-mono">{expense.expense_number}</span> · {fmtDate(expense.incurred_at)}</p></div></div></td>
              <td className="px-3 py-3"><p className="truncate text-sm text-slate-800">{expense.vendor || "—"}</p><p className="truncate text-xs text-slate-400">{expense.receipt_number ? `#${expense.receipt_number}` : t("No slip no.")}</p></td>
              <td className="px-3 py-3">{expense.registration_number ? <p className="inline-flex max-w-full items-center gap-1.5 truncate rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700"><Truck size={11} className="shrink-0" />{expense.registration_number}</p> : <p className="text-xs text-slate-400">{t("No truck")}</p>}<p className="mt-0.5 truncate text-xs text-slate-400">{expense.load_number ?? expense.shipment_number ?? t("No trip")}</p></td>
              <td className="px-3 py-3"><StatusPill status={expense.status} /></td>
              <td className="px-3 py-3 text-end text-sm font-bold tabular-nums text-slate-900">{money(expense.amount)}</td>
              <td className="px-5 py-3"><div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex flex-nowrap justify-end gap-1">
                <button onClick={() => setViewing(expense)} aria-label={t("View")} title={t("View")} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800"><Eye size={15} /></button>
                <button onClick={() => showEdit(expense)} aria-label={t("Edit {number}", { number: expense.expense_number })} title={t("Edit")} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800"><Pencil size={14} /></button>
                <button onClick={() => remove(expense)} aria-label={t("Delete {number}", { number: expense.expense_number })} title={t("Delete")} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
              </div></td>
            </tr>; })}
            {loading && data.transactions.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-sm font-semibold text-slate-500"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading expenses")}</span></td></tr>}
            {!loading && !data.transactions.length && <tr><td colSpan={6} className="px-5 py-16 text-center"><ReceiptText size={28} className="mx-auto text-slate-300" /><p className="mt-3 font-semibold text-slate-600">{t("No matching expenses")}</p><p className="mt-1 text-sm text-slate-400">{t("Change the filters or record a new expense.")}</p></td></tr>}
            {loadingMore && <tr><td colSpan={6} className="py-3 text-center text-xs font-semibold text-slate-500"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
        <span>{t("Showing {shown} of {total}", { shown: data.transactions.length.toLocaleString(), total: data.total.toLocaleString() })}</span>
        {loading || loadingMore ? <span className="inline-flex items-center gap-2 font-semibold"><RefreshCw size={13} className="animate-spin" />{loadingMore ? t("Loading more") : t("Loading expenses")}</span> : data.transactions.length < data.total ? <span>{t("Scroll to load more")}</span> : <span>{t("All expenses loaded")}</span>}
      </footer>
    </section>
  </div>;
}
