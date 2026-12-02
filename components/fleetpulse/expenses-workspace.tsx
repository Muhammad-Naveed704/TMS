"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, CircleDollarSign, Download,
  Fuel, Gauge, Pencil, Plus, ReceiptText, RefreshCw,
  Search, Trash2, WalletCards,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirm-toast";
import { api, crmApi } from "@/lib/api-client";
import { Badge } from "@/components/ui/primitives";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { DateRangePicker, type DateRange, type DateRangePreset } from "@/components/ui/date-range-picker";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/ui/app-loader";
import { label, labelOptions } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";

type Expense = {
  id: string; expense_number: string; vehicle_id: string | null; shipment_id: string | null;
  category: string; vendor: string | null; amount: number; status: "paid" | "pending" | "rejected";
  liters: number | null; incurred_at: string; receipt_number: string | null; notes: string | null;
  registration_number: string | null; shipment_number: string | null;
  load_id?: string | null; load_number?: string | null;
};
type LoadOption = { id: string; load_number: string; status: string; origin_city: string; destination_city: string; vehicle_id: string; registration_number: string };
type ExpenseResponse = {
  summary: { period_spend: number; fuel_cost: number; fuel_liters: number; pending_count: number; pending_amount: number; cost_per_km: number };
  transactions: Expense[]; total: number; page: number; pageSize: number; trend: { label: string; amount: number }[]; breakdown: { category: string; amount: number }[]; period: number;
};
type Vehicle = { id: string; registration_number: string; make: string; model: string };

const emptyData: ExpenseResponse = { summary: { period_spend: 0, fuel_cost: 0, fuel_liters: 0, pending_count: 0, pending_amount: 0, cost_per_km: 0 }, transactions: [], total: 0, page: 1, pageSize: 50, trend: [], breakdown: [], period: 90 };
const categoryOptions = ["fuel", "maintenance", "toll", "driver", "insurance", "parking", "other"];
const PAGE_SIZE = 50;
const palette: Record<string, string> = { fuel: "#0f766e", maintenance: "#f97316", toll: "#eab308", driver: "#6366f1", insurance: "#0ea5e9", parking: "#8b5cf6", other: "#94a3b8" };
const compactMoney = (value: number) => `PKR ${new Intl.NumberFormat("en-PK", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value ?? 0))}`;
const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const categoryName = (category: string) => category ? category[0].toUpperCase() + category.slice(1) : "";
const statusColors: Record<string, string> = { paid: "#0f9f6e", pending: "#e58a08", rejected: "#e43c4b" };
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

type ExpenseForm = { category: string; vendor: string; amount: string; status: string; vehicle_id: string; load_id: string; liters: string; incurred_on: string; receipt_number: string; notes: string };
const formFrom = (expense: Expense | null): ExpenseForm => expense
  ? { category: expense.category, vendor: expense.vendor ?? "", amount: String(expense.amount), status: expense.status, vehicle_id: expense.vehicle_id ?? "", load_id: expense.load_id ?? "", liters: expense.liters ? String(expense.liters) : "", incurred_on: toLocalDate(expense.incurred_at), receipt_number: expense.receipt_number ?? "", notes: expense.notes ?? "" }
  : { category: "", vendor: "", amount: "", status: "paid", vehicle_id: "", load_id: "", liters: "", incurred_on: toLocalDate(), receipt_number: "", notes: "" };

/** Mounted only while creating or editing, so the form starts fresh from `expense`. */
function ExpenseForm({ onCancel, expense, onSaved }: { onCancel: () => void; expense: Expense | null; onSaved: () => void }) {
  const t = useT();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]); const [loads, setLoads] = useState<LoadOption[]>([]); const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ExpenseForm>(() => formFrom(expense));
  const [showMore, setShowMore] = useState(() => Boolean(expense?.receipt_number || expense?.liters));
  useEffect(() => { crmApi.list<Vehicle>("vehicles").then(setVehicles).catch(() => undefined); api.get<LoadOption[]>("/api/loads/options").then(setLoads).catch(() => setLoads([])); }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true);
    const payload: Record<string, unknown> = { category: form.category, vendor: form.vendor.trim() || null, amount: Number(form.amount), vehicle_id: form.vehicle_id || null, load_id: form.load_id || null, liters: form.category === "fuel" && form.liters ? Number(form.liters) : null, receipt_number: form.receipt_number.trim() || null, notes: form.notes.trim() || null };
    // New expenses are "paid" with no shipment; on edit the status comes from the dropdown and the shipment link is left as it was.
    if (expense) { payload.status = form.status; if (form.incurred_on !== toLocalDate(expense.incurred_at)) payload.incurred_at = dateToIso(form.incurred_on); }
    else { payload.status = "paid"; payload.shipment_id = null; payload.incurred_at = dateToIso(form.incurred_on); }
    try { if (expense) await api.patch(`/api/expenses/${expense.id}`, payload); else await api.post("/api/expenses", payload); toast.success(expense ? t("Expense updated") : t("Expense saved"), { description: `${form.vendor.trim() || t(categoryName(form.category))} · ${money(Number(form.amount))}` }); onCancel(); onSaved(); } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not save expense")); } finally { setSaving(false); }
  }
  return <section className="mx-auto w-full max-w-5xl overflow-hidden rounded-[24px] border border-[#dce8e3] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]"><form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7">
    <CustomSelect label={t("Category")} placeholder={t("What was the money spent on?")} value={form.category} onValueChange={(category) => setForm({ ...form, category })} required options={categoryOptions.map((category) => ({ value: category, label: t(categoryName(category)), dotColor: palette[category] }))} />
    <FloatingInput required min="1" step="0.01" type="number" label={t("Amount (PKR)")} placeholder={t("e.g. 38500")} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
    <FloatingInput label={t("Vendor (optional)")} placeholder={t("e.g. PSO petrol pump, M-Tag Motorway")} value={form.vendor} onChange={(event) => setForm({ ...form, vendor: event.target.value })} />
    <FloatingInput required type="date" label={t("Date")} value={form.incurred_on} onChange={(event) => setForm({ ...form, incurred_on: event.target.value })} />
    <CustomSelect label={t("Trip (optional)")} placeholder={t("Select the trip (fills the truck)")} value={form.load_id} onValueChange={(load_id) => { const picked = loads.find((load) => load.id === load_id); setForm({ ...form, load_id, vehicle_id: picked?.vehicle_id || form.vehicle_id }); }} options={[{ value: "", label: t("No trip") }, ...loads.map((load) => ({ value: load.id, label: `${load.load_number} · ${load.registration_number} · ${load.origin_city} → ${load.destination_city} (${t(label("load", load.status))})` }))]} />
    <CustomSelect label={t("Truck")} placeholder={t("Select the truck (optional)")} value={form.vehicle_id} onValueChange={(vehicle_id) => setForm({ ...form, vehicle_id })} options={[{ value: "", label: t("No truck") }, ...vehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registration_number} · ${vehicle.make} ${vehicle.model}` }))]} />
    {expense && <CustomSelect label={t("Payment status")} value={form.status} onValueChange={(status) => setForm({ ...form, status })} required containerClassName="sm:col-span-2" options={labelOptions("expense", ["paid", "pending", "rejected"]).map((option) => ({ ...option, label: t(option.label), dotColor: statusColors[option.value] }))} />}
    <FloatingTextarea label={t("Notes")} placeholder={t("e.g. Diesel at Sukkur on the way to Karachi")} containerClassName="sm:col-span-2" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
    <div className="sm:col-span-2"><button type="button" onClick={() => setShowMore(!showMore)} aria-expanded={showMore} className="inline-flex items-center gap-1.5 text-xs font-black text-[#0f5448] hover:underline"><ChevronDown size={14} className={cn("transition", showMore && "rotate-180")} />{t("More (optional)")}</button></div>
    {showMore && <><FloatingInput label={t("Receipt / slip no.")} placeholder={t("e.g. PSO-88412")} containerClassName={form.category === "fuel" ? undefined : "sm:col-span-2"} value={form.receipt_number} onChange={(event) => setForm({ ...form, receipt_number: event.target.value })} />{form.category === "fuel" && <FloatingInput min="0.01" step="0.01" type="number" label={t("Fuel (liters)")} placeholder={t("e.g. 270")} value={form.liters} onChange={(event) => setForm({ ...form, liters: event.target.value })} />}</>}
    <footer className="flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2"><button type="button" onClick={onCancel} className="inline-flex h-11 items-center rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d] hover:bg-[#f2f7f5]">{t("Cancel")}</button><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-black text-white transition hover:bg-[#0b4239] disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{expense ? t("Save changes") : t("Save expense")}</button></footer></form></section>;
}

function KpiCard({ label, value, note, icon: Icon, tone, delay }: { label: string; value: string; note: string; icon: typeof Fuel; tone: string; delay: number }) {
  return <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: .38 }} className="rounded-[20px] border border-[#dce8e3] bg-white p-4 shadow-[0_8px_26px_rgba(15,84,72,.05)]"><div className="flex items-center gap-3"><span className={cn("grid size-10 place-items-center rounded-xl", tone)}><Icon size={19} /></span><div><p className="text-xs font-bold text-[#789088]">{label}</p><p className="mt-0.5 text-xl font-black tracking-[-.035em] text-[#153d34]">{value}</p></div></div><p className="mt-3 border-t border-[#edf2ef] pt-3 text-xs text-[#91a49f]">{note}</p></motion.article>;
}

export function ExpensesWorkspace() {
  const t = useT();
  const [data, setData] = useState<ExpenseResponse>(emptyData); const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>(() => lastDaysRange(90)); const [query, setQuery] = useState(""); const [category, setCategory] = useState("all"); const [status, setStatus] = useState("all"); const [sort, setSort] = useState("newest");
  const [loadingMore, setLoadingMore] = useState(false); const loadingMoreRef = useRef(false); const requestRef = useRef(0);
  const [creating, setCreating] = useState(false); const [editing, setEditing] = useState<Expense | null>(null); const [viewing, setViewing] = useState<Expense | null>(null);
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
  function markFiltersLoading() { requestRef.current += 1; loadingMoreRef.current = false; setLoadingMore(false); setLoading(true); }
  function showCreate() { setEditing(null); setViewing(null); setCreating(true); }
  function showEdit(expense: Expense) { setViewing(null); setCreating(false); setEditing(expense); }
  function closePage() { setCreating(false); setEditing(null); setViewing(null); }
  async function remove(expense: Expense) { if (!(await confirmToast(t("Delete {number}?", { number: expense.expense_number }), { danger: true, description: t("This cannot be undone."), confirmLabel: t("Yes"), cancelLabel: t("No") }))) return; try { await api.delete(`/api/expenses/${expense.id}`); toast.success(t("Expense deleted")); if (viewing?.id === expense.id) setViewing(null); load(); } catch (error) { toast.error(error instanceof Error ? error.message : t("Delete failed")); } }
  async function exportCsv() { const all: Expense[] = []; try { for (let p = 1; p <= Math.min(30, Math.ceil(data.total / 200)); p++) { const params = new URLSearchParams({ from: dateRange.from, to: dateRange.to, category, status, sort, page: String(p), pageSize: "200" }); if (query.trim()) params.set("q", query.trim()); all.push(...(await api.get<ExpenseResponse>(`/api/expenses?${params}`)).transactions); } } catch (error) { toast.error(error instanceof Error ? error.message : t("Export failed")); return; } const headers = [t("Expense #"), t("Date"), t("Vendor"), t("Category"), t("Vehicle"), t("Shipment"), t("Load"), t("Status"), t("Amount"), t("Receipt")]; const lines = all.map((row) => [row.expense_number, new Date(row.incurred_at).toISOString().slice(0, 10), row.vendor ?? "", row.category, row.registration_number ?? "", row.shipment_number ?? "", row.load_number ?? "", row.status, row.amount, row.receipt_number ?? ""].map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")); const blob = new Blob([[headers.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `fleetpulse-expenses-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url); toast.success(t("Expense CSV downloaded")); }
  if (!ready) return <PageLoader message={t("Loading expenses")} />;
  if (viewing) {
    const expenseDate = new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(viewing.incurred_at));
    return <div className="space-y-6">
      <header className="flex items-center gap-3">
        <button type="button" onClick={closePage} aria-label={t("Back to expenses")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
        <div><h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{t("Expense details")}</h2><p className="mt-1 text-sm text-[#789088]">{viewing.expense_number}</p></div>
      </header>
      <section className="mx-auto w-full max-w-5xl overflow-hidden rounded-[24px] border border-[#dce8e3] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]">
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3 sm:p-7">
          {[
            [t("Expense number"), viewing.expense_number],
            [t("Category"), t(categoryName(viewing.category))],
            [t("Vendor"), viewing.vendor || "—"],
            [t("Amount"), money(viewing.amount)],
            [t("Status"), t(label("expense", viewing.status))],
            [t("Date"), expenseDate],
            [t("Truck"), viewing.registration_number ?? t("No truck")],
            [t("Trip"), viewing.load_number ?? t("No trip")],
            [t("Shipment"), viewing.shipment_number ?? t("No shipment")],
            [t("Receipt / slip no."), viewing.receipt_number ?? t("No receipt")],
            ...(viewing.liters ? [[t("Fuel (liters)"), `${viewing.liters}L`]] : []),
          ].map(([name, value]) => <div key={name} className="min-w-0 rounded-xl border border-[#e6eeeb] bg-[#f8fbfa] p-4">
            <p className="text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">{name}</p>
            <p className="mt-2 break-words text-sm font-bold text-[#31584f]">{value}</p>
          </div>)}
          {viewing.notes && <div className="rounded-xl border border-[#e6eeeb] bg-[#f8fbfa] p-4 sm:col-span-2 xl:col-span-3"><p className="text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">{t("Notes")}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm font-semibold text-[#31584f]">{viewing.notes}</p></div>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-[#edf2ef] px-5 py-4 sm:px-7">
          <button type="button" onClick={() => remove(viewing)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 px-4 text-sm font-bold text-rose-700 hover:bg-rose-50"><Trash2 size={15} />{t("Delete")}</button>
          <button type="button" onClick={() => showEdit(viewing)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-extrabold text-white hover:bg-[#0b4239]"><Pencil size={15} />{t("Edit expense")}</button>
        </footer>
      </section>
    </div>;
  }
  if (creating || editing) {
    return <div className="space-y-6">
      <header className="flex items-center gap-3">
        <button type="button" onClick={closePage} aria-label={t("Back to expenses")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
        <div><h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{editing ? t("Edit expense") : t("Add an expense")}</h2><p className="mt-1 text-sm text-[#789088]">{t("Enter a cost and link it to a truck or trip.")}</p></div>
      </header>
      <ExpenseForm key={editing?.id ?? "new"} onCancel={closePage} expense={editing} onSaved={() => { void load(); }} />
    </div>;
  }
  return <div className="space-y-5">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="text-[11px] font-black uppercase tracking-[.14em] text-[#ef6c3b]">{t("Accounts")}</p><h2 className="mt-1 text-2xl font-black tracking-[-.04em] text-[#102d27]">{t("Fuel & Expenses")}</h2><p className="mt-1 text-sm text-[#789088]">{t("Track fuel and other costs, and profit per trip.")}</p></div>
      <div className="flex gap-2"><button onClick={exportCsv} className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#d8e5e0] bg-white px-4 text-sm font-extrabold text-[#45665d] transition hover:bg-[#f5f9f7]"><Download size={16} />{t("Export CSV")}</button><button onClick={showCreate} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-black text-white shadow-[0_8px_22px_rgba(239,108,59,.22)] transition hover:-translate-y-0.5 hover:bg-[#db5729]"><Plus size={17} />{t("Add expense")}</button></div>
    </header>
    <section aria-labelledby="expense-kpis" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <h3 id="expense-kpis" className="sr-only">{t("Expense totals")}</h3>
      <KpiCard label={t("Spent in period")} value={money(data.summary.period_spend)} note={t("{period} · rejected not counted", { period: rangeText })} icon={CircleDollarSign} tone="bg-orange-50 text-[#e35f2f]" delay={.02} />
      <KpiCard label={t("Fuel cost")} value={money(data.summary.fuel_cost)} note={t("{liters} liters · {period}", { liters: Number(data.summary.fuel_liters).toLocaleString(), period: rangeText })} icon={Fuel} tone="bg-cyan-50 text-cyan-600" delay={.07} />
      <KpiCard label={t("Cost per km")} value={money(data.summary.cost_per_km)} note={t("All trucks · {period}", { period: rangeText })} icon={Gauge} tone="bg-emerald-50 text-emerald-700" delay={.12} />
      <KpiCard label={t("Waiting for approval")} value={String(data.summary.pending_count)} note={t("{amount} · all dates", { amount: money(data.summary.pending_amount) })} icon={AlertTriangle} tone="bg-amber-50 text-amber-700" delay={.17} />
    </section>
    <div className="grid gap-5 xl:grid-cols-[1.6fr_.8fr]">
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-labelledby="cost-trend-title" className="overflow-hidden rounded-[22px] border border-[#dce8e3] bg-white shadow-[0_8px_28px_rgba(15,84,72,.05)]">
        <header className="flex items-start justify-between border-b border-[#edf2ef] px-5 py-4"><div><h3 id="cost-trend-title" className="font-black text-[#153d34]">{t("Expenses over time")}</h3><p className="mt-1 text-xs text-[#789088]">{t("Expenses in the selected period")}</p></div><Badge tone="info">{rangeText}</Badge></header>
        <div dir="ltr" className="keep-ltr h-[320px] p-4"><ResponsiveContainer><AreaChart data={data.trend}><defs><linearGradient id="expenseArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f766e" stopOpacity={.28} /><stop offset="1" stopColor="#0f766e" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e7efec" /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#87a098", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#87a098", fontSize: 11 }} tickFormatter={(value) => `${Math.round(value / 1000)}K`} /><Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 14, borderColor: "#dce8e3", boxShadow: "0 12px 30px rgba(15,84,72,.12)" }} /><Area type="monotone" dataKey="amount" name={t("Expense")} stroke="#0f766e" strokeWidth={3} fill="url(#expenseArea)" activeDot={{ r: 5, fill: "#ef6c3b" }} /></AreaChart></ResponsiveContainer></div>
      </motion.section>
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .08 }} aria-labelledby="cost-breakdown-title" className="rounded-[22px] border border-[#dce8e3] bg-white shadow-[0_8px_28px_rgba(15,84,72,.05)]">
        <header className="border-b border-[#edf2ef] px-5 py-4"><h3 id="cost-breakdown-title" className="font-black text-[#153d34]">{t("Expenses by type")}</h3><p className="mt-1 text-xs text-[#789088]">{t("Share of each expense type")}</p></header>
        <div className="grid items-center gap-2 p-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <div dir="ltr" className="keep-ltr relative h-[210px]"><ResponsiveContainer><PieChart><Pie data={data.breakdown} dataKey="amount" nameKey="category" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="white" strokeWidth={3}>{data.breakdown.map((item) => <Cell key={item.category} fill={palette[item.category] ?? palette.other} />)}</Pie><Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 12, borderColor: "#dce8e3" }} /></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div className="max-w-[104px]"><p title={money(totalBreakdown)} className="truncate text-base font-black leading-tight text-[#153d34]">{compactMoney(totalBreakdown)}</p><p className="text-[10px] font-bold uppercase tracking-wide text-[#91a49f]">{t("Selected")}</p></div></div></div>
          <ul className="space-y-3">{data.breakdown.map((item) => <li key={item.category} title={money(Number(item.amount))} className="flex min-w-0 items-center gap-2 text-xs"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: palette[item.category] ?? palette.other }} /><span className="min-w-0 flex-1 truncate font-bold capitalize text-[#55756c]">{t(categoryName(item.category))}</span><span className="shrink-0 tabular-nums text-[#789088]">{compactMoney(Number(item.amount))}</span><strong className="w-9 shrink-0 text-end tabular-nums text-[#153d34]">{totalBreakdown ? Math.round((Number(item.amount) / totalBreakdown) * 100) : 0}%</strong></li>)}</ul>
        </div>
      </motion.section>
    </div>
    <section aria-labelledby="recent-expenses-title" className="rounded-[22px] border border-[#dce8e3] bg-white shadow-[0_8px_28px_rgba(15,84,72,.05)]">
      <header className="space-y-3 border-b border-[#edf2ef] px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div><h3 id="recent-expenses-title" className="font-black text-[#153d34]">{t("Recent expenses")}</h3><p className="mt-1 text-xs text-[#789088]">{t("{count} expenses found", { count: data.total.toLocaleString() })}</p></div>
          <span className="inline-flex shrink-0 items-center gap-2 text-xs font-bold text-[#789088]"><WalletCards size={15} />{t("Online")}</span>
        </div>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">{t("Search expenses")}</span>
            {loading ? <RefreshCw size={16} className="absolute start-3 top-1/2 -translate-y-1/2 animate-spin text-[#0f5448]" /> : <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" />}
            <input value={query} onChange={(event) => { setQuery(event.target.value); markFiltersLoading(); }} placeholder={t("Search expense no., vehicle, shipment or vendor...")} className="h-10 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-10 pe-3 text-sm outline-none focus:border-[#70a99a] focus:bg-white focus:ring-4 focus:ring-emerald-50" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker value={dateRange} presets={EXPENSE_DATE_PRESETS} buttonLabel="Dates" title="Expense date range" description="Choose the date range for expenses." onApply={(range) => { setDateRange(range); markFiltersLoading(); }} />
            <CustomSelect variant="compact" aria-label={t("Filter by category")} containerClassName="w-[132px]" className="h-9 min-w-[132px] px-2 text-xs" value={category} onValueChange={(value) => { setCategory(value); markFiltersLoading(); }} options={[{ value: "all", label: t("All categories") }, ...categoryOptions.map((option) => ({ value: option, label: t(categoryName(option)), dotColor: palette[option] }))]} />
            <CustomSelect variant="compact" aria-label={t("Filter by status")} containerClassName="w-[126px]" className="h-9 min-w-[126px] px-2 text-xs" value={status} onValueChange={(value) => { setStatus(value); markFiltersLoading(); }} options={[{ value: "all", label: t("All statuses") }, ...labelOptions("expense", ["paid", "pending", "rejected"]).map((option) => ({ ...option, label: t(option.label), dotColor: statusColors[option.value] }))]} />
            <CustomSelect variant="compact" aria-label={t("Sort by")} containerClassName="w-[138px]" className="h-9 min-w-[138px] px-2 text-xs" value={sort} onValueChange={(value) => { setSort(value); markFiltersLoading(); }} options={[{ value: "newest", label: t("Newest first") }, { value: "oldest", label: t("Oldest first") }, { value: "amount_desc", label: t("Highest amount") }, { value: "amount_asc", label: t("Lowest amount") }]} />
            <button type="button" onClick={load} aria-label={t("Refresh expense data")} className="grid size-9 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] hover:bg-[#f5f9f7]"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
          </div>
        </div>
      </header>
      <div className="max-h-[65vh] overflow-auto rounded-b-[22px]" onScroll={(event) => { const element = event.currentTarget; if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) void loadMore(); }}>
        <table className="w-full min-w-[1050px] text-start">
          <caption className="sr-only">{t("Expenses with vendor, category, truck, status and amount")}</caption>
          <thead className="sticky top-0 z-10"><tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">
            <th scope="col" className="bg-[#f7faf9] px-5 py-3.5 text-start">{t("Expense")}</th><th scope="col" className="bg-[#f7faf9] px-4 py-3.5 text-start">{t("Vendor")}</th><th scope="col" className="bg-[#f7faf9] px-4 py-3.5 text-start">{t("Category")}</th><th scope="col" className="bg-[#f7faf9] px-4 py-3.5 text-start">{t("Vehicle / shipment")}</th><th scope="col" className="bg-[#f7faf9] px-4 py-3.5 text-start">{t("Date")}</th><th scope="col" className="bg-[#f7faf9] px-4 py-3.5 text-start">{t("Status")}</th><th scope="col" className="bg-[#f7faf9] px-4 py-3.5 text-end">{t("Amount")}</th><th scope="col" className="bg-[#f7faf9] px-5 py-3.5 text-end"><span className="sr-only">{t("Actions")}</span></th>
          </tr></thead>
          <tbody className="divide-y divide-[#edf2ef]">
            {data.transactions.map((expense, index) => <motion.tr initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(index * .025, .25) }} key={expense.id} tabIndex={0} title={t("View details")} onClick={() => setViewing(expense)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setViewing(expense); } }} className="cursor-pointer outline-none transition-colors hover:bg-[#f4f9f7] focus-visible:bg-[#eef6f3]">
              <td className="px-5 py-4"><p className="text-[13px] font-black text-[#153d34]">{expense.expense_number}</p><p className="mt-1 flex items-center gap-1 text-xs text-[#91a49f]"><ReceiptText size={12} />{expense.receipt_number ?? t("No receipt")}</p></td>
              <td className="px-4 py-4 text-[13px] font-bold text-[#46675e]">{expense.vendor || "—"}</td>
              <td className="px-4 py-4"><span className="inline-flex items-center gap-2 text-[13px] font-bold capitalize text-[#55756c]"><span className="size-2.5 rounded-full" style={{ backgroundColor: palette[expense.category] ?? palette.other }} />{t(categoryName(expense.category))}{expense.liters ? <span className="text-xs font-medium text-[#91a49f]">· {expense.liters}L</span> : null}</span></td>
              <td className="px-4 py-4"><p className="text-[13px] font-bold text-[#46675e]">{expense.registration_number ?? t("No truck")}</p><p className="mt-1 text-xs text-[#91a49f]">{expense.shipment_number ?? t("No shipment")}{expense.load_number ? ` · ${expense.load_number}` : ""}</p></td>
              <td className="px-4 py-4 text-[13px] font-semibold text-[#698078]">{new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(expense.incurred_at))}</td>
              <td className="px-4 py-4"><Badge tone={expense.status === "paid" ? "success" : expense.status === "pending" ? "warning" : "danger"}>{t(label("expense", expense.status))}</Badge></td>
              <td className="px-4 py-4 text-end text-sm font-black text-[#153d34]">{money(expense.amount)}</td>
              <td className="px-5 py-4"><div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex justify-end gap-1"><button onClick={() => showEdit(expense)} aria-label={t("Edit {number}", { number: expense.expense_number })} className="grid size-8 place-items-center rounded-lg text-[#698078] hover:bg-emerald-50 hover:text-[#0f5448]"><Pencil size={15} /></button><button onClick={() => remove(expense)} aria-label={t("Delete {number}", { number: expense.expense_number })} className="grid size-8 place-items-center rounded-lg text-[#9aaba6] hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button></div></td>
            </motion.tr>)}
            {loading && data.transactions.length === 0 && <tr><td colSpan={8} className="py-12 text-center text-sm font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading expenses")}</span></td></tr>}
            {!loading && !data.transactions.length && <tr><td colSpan={8} className="px-5 py-16 text-center"><ReceiptText size={28} className="mx-auto text-[#a6b8b3]" /><p className="mt-3 font-bold text-[#55756c]">{t("No matching expenses")}</p><p className="mt-1 text-sm text-[#91a49f]">{t("Change the filters or record a new expense.")}</p></td></tr>}
            {loading && data.transactions.length > 0 && <tr><td colSpan={8} className="py-3 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Updating results")}</span></td></tr>}
            {loadingMore && <tr><td colSpan={8} className="py-3 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more")}</span></td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf2ef] px-4 py-3 text-xs text-[#789088]">
        <span>{t("Showing {shown} of {total}", { shown: data.transactions.length.toLocaleString(), total: data.total.toLocaleString() })}</span>
        {loading || loadingMore ? <span className="inline-flex items-center gap-2 font-semibold"><RefreshCw size={13} className="animate-spin" />{loadingMore ? t("Loading more") : t("Loading expenses")}</span> : data.transactions.length < data.total ? <span>{t("Scroll to load more")}</span> : <span>{t("All expenses loaded")}</span>}
      </footer>
    </section>
  </div>;
}
