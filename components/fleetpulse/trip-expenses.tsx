"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDownLeft, ArrowUpRight, Ban, Banknote, Camera, Car, Check, CheckCircle2, Clock3, Download, Eye, FileText, Fuel, HandCoins, ImagePlus, Pencil, Plus, Printer, RefreshCw, Receipt, RotateCcw, ShieldAlert, Trash2, UploadCloud, UserRound, UtensilsCrossed, Wallet, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import { ActivityHistory } from "./activity-history";
import type { LoadDetail, LoadExpense } from "@/components/print/load-documents";

/** Same categories as the Fuel & expenses page (the API only accepts these). */
const CATEGORIES = [
  { key: "fuel", label: "Diesel / fuel", short: "Diesel", icon: Fuel, tone: "bg-teal-50 text-teal-700 ring-teal-200" },
  { key: "toll", label: "Toll", short: "Toll", icon: Banknote, tone: "bg-yellow-50 text-yellow-700 ring-yellow-200" },
  { key: "challan", label: "Route challan", short: "Route challan", icon: ShieldAlert, tone: "bg-red-50 text-red-700 ring-red-200" },
  { key: "driver", label: "Driver (food / allowance)", short: "Driver food", icon: UtensilsCrossed, tone: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  { key: "parking", label: "Parking", short: "Parking", icon: Car, tone: "bg-violet-50 text-violet-700 ring-violet-200" },
  { key: "maintenance", label: "Repair on the way", short: "Repair", icon: Wrench, tone: "bg-orange-50 text-orange-700 ring-orange-200" },
  { key: "other", label: "Other", short: "Other", icon: Receipt, tone: "bg-slate-50 text-slate-600 ring-slate-200" },
] as const;
type Category = (typeof CATEGORIES)[number]["key"];
type Status = "paid" | "pending" | "rejected";
type Slip = { id: string; file_name: string; mime_type: string; file_size: number; uploaded_at: string; uploaded_by_name: string };
type Form = { category: Category; amount: string; liters: string; vendor: string; receipt: string; at: string; status: Status; notes: string };

const catOf = (key: string) => CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[CATEGORIES.length - 1];
const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const when = (value: string | null) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—");
const toLocal = (iso?: string | null) => { const d = iso ? new Date(iso) : new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const blank = (category: Category = "fuel"): Form => ({ category, amount: "", liters: "", vendor: "", receipt: "", at: toLocal(), status: "paid", notes: "" });
const fromExpense = (e: LoadExpense): Form => ({ category: (CATEGORIES.some((c) => c.key === e.category) ? e.category : "other") as Category, amount: String(Number(e.amount)), liters: e.liters ? String(Number(e.liters)) : "", vendor: e.vendor ?? "", receipt: e.receipt_number ?? "", at: toLocal(e.incurred_at), status: e.status, notes: e.notes ?? "" });
const kb = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_BYTES = 5 * 1024 * 1024;
const STATUS_PILL: Record<Status, string> = { paid: "bg-emerald-50 text-emerald-700 ring-emerald-200", pending: "bg-amber-50 text-amber-700 ring-amber-200", rejected: "bg-rose-50 text-rose-600 ring-rose-200" };
const inputCls = "h-11 w-full rounded-xl border-[1.5px] border-(--fp-ln-d3e2dc) bg-surface px-3 text-sm font-semibold outline-none transition focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10";

function payload(form: Form) {
  return {
    category: form.category, amount: Number(form.amount),
    liters: form.category === "fuel" && Number(form.liters) > 0 ? Number(form.liters) : null,
    vendor: form.vendor.trim() || null, receipt_number: form.receipt.trim() || null, notes: form.notes.trim() || null,
    status: form.status, incurred_at: new Date(form.at || toLocal()).toISOString(),
  };
}
function checkFiles(files: File[], t: (s: string) => string) {
  const bad = files.find((f) => !ACCEPT.split(",").includes(f.type) || f.size > MAX_BYTES);
  if (bad) { toast.error(t("Use JPG, PNG, WEBP or PDF files up to 5 MB each")); return false; }
  return true;
}
async function uploadSlips(expenseId: string, files: File[]) {
  for (const file of files) { const form = new FormData(); form.append("file", file); await api.postForm(`/api/expenses/${expenseId}/slips`, form); }
}

function StatusPill({ status }: { status: Status }) {
  const t = useT();
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1", STATUS_PILL[status])}>{status === "paid" ? <CheckCircle2 size={11} /> : status === "pending" ? <Clock3 size={11} /> : <Ban size={11} />}{status === "paid" ? t("Paid") : status === "pending" ? t("Waiting for approval") : t("Rejected")}</span>;
}

/** Category, amount, liters, place, time, slip no., status and notes — used by both Add and Edit. */
function ExpenseFields({ form, setForm, autoFocus }: { form: Form; setForm: (next: Form) => void; autoFocus?: boolean }) {
  const t = useT();
  const rate = form.category === "fuel" && Number(form.amount) > 0 && Number(form.liters) > 0 ? Number(form.amount) / Number(form.liters) : null;
  const isChallan = form.category === "challan"; const isFuel = form.category === "fuel";
  const label = (text: string, required = false) => <span className="mb-1 block text-[11px] font-bold text-(--fp-tx-45665d)">{text}{required && <span className="text-rose-500"> *</span>}</span>;
  return <div className="space-y-4">
    {/* compact category chips: all fit on one line on a normal screen */}
    <div role="radiogroup" aria-label={t("Expense type")} className="flex flex-wrap gap-1.5">
      {CATEGORIES.map((c) => { const on = form.category === c.key; return <button key={c.key} type="button" role="radio" aria-checked={on} title={t(c.label)} onClick={() => setForm({ ...form, category: c.key })}
        className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] ps-1 pe-3 text-xs font-bold transition", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white shadow-sm" : "border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2) hover:text-(--fp-tx-0f5448)")}>
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", on ? "bg-white/15 text-white" : cn("ring-1", c.tone))}><c.icon size={13} /></span>{t(c.short)}
      </button>; })}
    </div>

    {/* amount is the main field */}
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <label className="block">{label(t("Amount (PKR)"), true)}
        <span className="relative block"><span className="absolute start-4 top-1/2 -translate-y-1/2 text-sm font-black text-(--fp-tx-8ba099)">Rs</span>
          <input autoFocus={autoFocus} required type="number" min="1" step="1" inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="45,000"
            className="h-14 w-full rounded-2xl border-[1.5px] border-(--fp-ln-d3e2dc) bg-surface ps-12 pe-4 text-2xl font-black tracking-tight text-(--fp-tx-102d27) outline-none transition placeholder:text-(--fp-tx-c5d3ce) focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /></span></label>
      {isFuel ? <label className="block">{label(t("Liters"))}
        <span className="relative block"><input type="number" min="0" step="0.01" value={form.liters} onChange={(e) => setForm({ ...form, liters: e.target.value })} placeholder="160" className="h-14 w-full rounded-2xl border-[1.5px] border-(--fp-ln-d3e2dc) bg-surface px-4 pe-16 text-xl font-bold outline-none transition focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /><span className="absolute end-4 top-1/2 -translate-y-1/2 text-xs font-bold text-(--fp-tx-8ba099)">{rate ? `Rs ${rate.toFixed(1)}/L` : "L"}</span></span></label>
      : isChallan ? <label className="block">{label(t("Challan no."), true)}
        <input required value={form.receipt} onChange={(e) => setForm({ ...form, receipt: e.target.value.toUpperCase() })} placeholder="e.g. NHMP-458812" className="h-14 w-full rounded-2xl border-[1.5px] border-red-200 bg-surface px-4 font-mono text-lg font-bold tracking-wide outline-none transition focus:border-red-500 focus:ring-4 focus:ring-red-500/10" /></label>
      : <label className="block">{label(t("Receipt / slip no."))}<input value={form.receipt} onChange={(e) => setForm({ ...form, receipt: e.target.value })} placeholder={t("Optional")} className="h-14 w-full rounded-2xl border-[1.5px] border-(--fp-ln-d3e2dc) bg-surface px-4 text-base font-semibold outline-none transition focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /></label>}
    </div>
    {isChallan && <p className="-mt-1 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800"><ShieldAlert size={13} className="shrink-0" />{t("Traffic / motorway police challan paid on the route. Upload the challan photo as proof.")}</p>}

    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">{label(isFuel ? t("Pump / place") : isChallan ? t("Issued by / place") : t("Paid to / place"))}<input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder={isFuel ? "e.g. PSO Hyderabad" : isChallan ? "e.g. Motorway police, M-9" : "e.g. M-9 toll plaza"} className={inputCls} /></label>
      <label className="block">{label(t("Date & time"))}<input type="datetime-local" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} className={inputCls} /></label>
      {isFuel && <label className="block">{label(t("Receipt / slip no."))}<input value={form.receipt} onChange={(e) => setForm({ ...form, receipt: e.target.value })} placeholder={t("Optional")} className={inputCls} /></label>}
      <label className={cn("block", !isFuel && "sm:col-span-2")}>{label(t("Notes"))}<input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder={isChallan ? t("e.g. Overspeeding near Jamshoro") : t("e.g. Paid by driver from advance")} className={inputCls} /></label>
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-bold text-(--fp-tx-45665d)">{t("Status")}</span>
      <div className="inline-flex rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-1 text-xs font-bold">
        {(["paid", "pending"] as const).map((s) => <button key={s} type="button" onClick={() => setForm({ ...form, status: s })} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition", form.status === s ? (s === "paid" ? "bg-emerald-solid text-white" : "bg-amber-500 text-white") : "text-(--fp-tx-54736b) hover:bg-(--fp-bg-f2f7f5)")}>{s === "paid" ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}{s === "paid" ? t("Paid") : t("Waiting for approval")}</button>)}
        {form.status === "rejected" && <span className="rounded-lg bg-rose-500 px-3 py-1.5 text-white">{t("Rejected")}</span>}
      </div>
    </div>
  </div>;
}

/** Picks slip photos / PDFs before saving a new expense; shows thumbnails. */
function SlipPicker({ files, setFiles }: { files: File[]; setFiles: (next: File[]) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : ""));
    const timer = setTimeout(() => setPreviews(urls), 0);
    return () => { clearTimeout(timer); urls.forEach((u) => u && URL.revokeObjectURL(u)); };
  }, [files]);
  const [dragging, setDragging] = useState(false);
  const add = (picked: File[]) => { if (picked.length && checkFiles(picked, t)) setFiles([...files, ...picked].slice(0, 10)); };
  return <div>
    <span className="mb-1 block text-[11px] font-bold text-(--fp-tx-45665d)">{t("Slip / challan photo")}</span>
    <button type="button" onClick={() => input.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); add(Array.from(e.dataTransfer.files)); }}
      className={cn("flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition", dragging ? "border-(--fp-ln-0f5448) bg-(--fp-bg-e8f5f1)" : "border-(--fp-ln-c9dbd5) bg-surface hover:border-(--fp-ln-0f5448) hover:bg-(--fp-bg-f6fbf9)")}>
      <span className="grid size-11 place-items-center rounded-full bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><UploadCloud size={20} /></span>
      <span className="text-xs font-bold text-(--fp-tx-153d34)">{t("Drop photo here or click to upload")}</span>
      <span className="text-[10px] text-(--fp-tx-9aaea8)">{t("JPG, PNG, WEBP or PDF · 5 MB each · camera on phone")}</span>
    </button>
    {files.length > 0 && <div className="mt-2 grid grid-cols-3 gap-2">
      {files.map((f, i) => <div key={`${f.name}-${i}`} className="relative aspect-square overflow-hidden rounded-xl border border-(--fp-ln-dce8e3) bg-surface">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, not optimisable */}
        {previews[i] ? <img src={previews[i]} alt={f.name} className="size-full object-cover" /> : <span className="flex size-full flex-col items-center justify-center gap-1 text-(--fp-tx-8ba099)"><FileText size={20} /><span className="max-w-full truncate px-1 text-[9px] font-bold">{f.name}</span></span>}
        <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={t("Remove")} className="absolute end-1 top-1 grid size-5 place-items-center rounded-full bg-black/60 text-white hover:bg-rose-solid"><X size={11} /></button>
      </div>)}
    </div>}
    <input ref={input} type="file" accept={ACCEPT} capture="environment" multiple hidden onChange={(e) => { const picked = Array.from(e.target.files ?? []); e.target.value = ""; add(picked); }} />
  </div>;
}

/** Live preview of the expense being added. */
function ExpensePreview({ form, files }: { form: Form; files: number }) {
  const t = useT();
  const c = catOf(form.category); const amount = Number(form.amount);
  return <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface">
    <div className={cn("flex items-center gap-3 px-4 py-3", c.key === "challan" ? "bg-red-50" : "bg-(--fp-bg-f4f8f6)")}>
      <span className={cn("grid size-10 place-items-center rounded-xl ring-1", c.tone)}><c.icon size={18} /></span>
      <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.1em] text-(--fp-tx-89a099)">{t("Preview")}</p><p className="truncate text-sm font-bold text-(--fp-tx-153d34)">{t(c.label)}</p></div>
    </div>
    <div className="space-y-2 px-4 py-3 text-xs">
      <p className={cn("text-2xl font-black tracking-tight", amount > 0 ? "text-(--fp-tx-102d27)" : "text-(--fp-tx-c5d3ce)")}>{amount > 0 ? money(amount) : "Rs 0"}</p>
      {[[c.key === "challan" ? t("Challan no.") : t("Slip no."), form.receipt || "—"], [t("Place"), form.vendor || "—"], [t("When"), form.at ? when(new Date(form.at).toISOString()) : "—"], [t("Photos"), files ? String(files) : "—"]].map(([k, v]) => <p key={k} className="flex justify-between gap-2"><span className="text-(--fp-tx-8ba099)">{k}</span><b className="truncate text-(--fp-tx-31584f)">{v}</b></p>)}
      <div className="pt-1"><StatusPill status={form.status} /></div>
    </div>
  </div>;
}

/**
 * Cash advance given to the driver and the settlement against this trip's expenses.
 * Advance − (paid + waiting expenses) = what the driver returns, or what the office still pays him.
 */
function DriverAdvance({ load, spent, onChanged }: { load: LoadDetail; spent: number; onChanged: () => Promise<void> | void }) {
  const t = useT();
  const advance = Number(load.driver_advance ?? 0);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(advance ? String(advance) : "");
  const [note, setNote] = useState(load.driver_advance_note ?? "");
  const [saving, setSaving] = useState(false);
  const balance = advance - spent;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(value || 0);
    if (!Number.isFinite(amount) || amount < 0) { toast.error(t("Enter the advance in rupees")); return; }
    setSaving(true);
    try { await api.patch(`/api/loads/${load.id}/advance`, { amount, note: note.trim() || null }); toast.success(t("Driver advance saved")); setEditing(false); await onChanged(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not save the advance")); }
    finally { setSaving(false); }
  }
  const cancelled = load.status === "cancelled";
  return <div className="border-b border-(--fp-ln-edf2ef) bg-gradient-to-r from-(--fp-bg-f7fbf9) to-surface px-5 py-4">
    {editing ? <form onSubmit={save} className="flex flex-wrap items-end gap-2">
      <label className="block"><span className="mb-1 block text-[11px] font-bold text-(--fp-tx-45665d)">{t("Driver advance (PKR)")}</span>
        <span className="relative block"><span className="absolute start-3 top-1/2 -translate-y-1/2 text-xs font-bold text-(--fp-tx-8ba099)">Rs</span><input autoFocus type="number" min="0" step="1" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 50000" className={cn(inputCls, "w-44 ps-9 font-bold")} /></span></label>
      <label className="block min-w-[200px] flex-1"><span className="mb-1 block text-[11px] font-bold text-(--fp-tx-45665d)">{t("Note")}</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("e.g. Cash from office, JazzCash")} className={inputCls} /></label>
      <button type="button" onClick={() => setEditing(false)} className="inline-flex h-11 items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
      <button disabled={saving} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-4 text-xs font-bold text-white hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}{t("Save advance")}</button>
    </form>
    : <div className="grid gap-3 sm:grid-cols-3">
      <div className="flex items-center gap-3 rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><HandCoins size={18} /></span>
        <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Driver advance")}</p><p className="truncate text-lg font-black text-(--fp-tx-102d27)">{advance ? money(advance) : "—"}</p>
          <p className="truncate text-[10px] text-(--fp-tx-9aaea8)">{load.driver_advance_by_name ? `${load.driver_advance_by_name} · ${when(load.driver_advance_at)}` : t("Cash given for the trip")}</p></div>
        {!cancelled && <button type="button" onClick={() => { setValue(advance ? String(advance) : ""); setNote(load.driver_advance_note ?? ""); setEditing(true); }} aria-label={t("Edit advance")} title={t("Edit advance")} className="grid size-8 shrink-0 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-(--fp-bg-e8f5f1) hover:text-(--fp-tx-0f5448)">{advance ? <Pencil size={14} /> : <Plus size={15} />}</button>}
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-fff1ea) text-(--fp-tx-df5d2d)"><Wallet size={18} /></span>
        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Spent on trip")}</p><p className="truncate text-lg font-black text-(--fp-tx-df5d2d)">{money(spent)}</p><p className="text-[10px] text-(--fp-tx-9aaea8)">{t("Paid + waiting")}</p></div>
      </div>
      <div className={cn("flex items-center gap-3 rounded-xl border-2 p-3", !advance ? "border-(--fp-ln-dce8e3) bg-surface" : balance >= 0 ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50")}>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", !advance ? "bg-(--fp-bg-f2f7f5) text-(--fp-tx-8ba099)" : balance >= 0 ? "bg-surface text-emerald-700" : "bg-surface text-rose-600")}>{balance >= 0 ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>
        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{!advance ? t("Settlement") : balance >= 0 ? t("Driver returns") : t("Office pays driver")}</p>
          <p className={cn("truncate text-lg font-black", !advance ? "text-(--fp-tx-9aaea8)" : balance >= 0 ? "text-emerald-700" : "text-rose-600")}>{advance ? money(Math.abs(balance)) : "—"}</p>
          <p className="truncate text-[10px] text-(--fp-tx-9aaea8)">{advance ? t("Advance − spent") : t("Add the advance to settle")}</p></div>
      </div>
    </div>}
  </div>;
}

/** Full detail of one expense in a modal: view, edit, approve / reject, slips, who did what and when. */
function ExpenseModal({ expense, startEditing, onClose, onChanged, readOnly }: { expense: LoadExpense; startEditing: boolean; onClose: () => void; onChanged: () => Promise<void> | void; readOnly: boolean }) {
  const t = useT();
  const [editing, setEditing] = useState(startEditing && !readOnly);
  const [form, setForm] = useState<Form>(() => fromExpense(expense));
  const [saving, setSaving] = useState(false);
  const [slips, setSlips] = useState<Slip[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const c = catOf(expense.category);

  const loadSlips = useCallback(async () => {
    try { setSlips(await api.get<Slip[]>(`/api/expenses/${expense.id}/slips`)); }
    catch { setSlips([]); }
  }, [expense.id]);
  useEffect(() => { const timer = setTimeout(loadSlips, 0); return () => clearTimeout(timer); }, [loadSlips]);

  async function refreshAll() { await onChanged(); setHistoryKey((k) => k + 1); }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!(Number(form.amount) > 0)) { toast.error(t("Enter the amount")); return; }
    setSaving(true);
    try { await api.patch(`/api/expenses/${expense.id}`, payload(form)); toast.success(t("Expense updated")); setEditing(false); await refreshAll(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not save the expense")); }
    finally { setSaving(false); }
  }
  async function setStatus(status: Status) {
    setSaving(true);
    try {
      await api.patch(`/api/expenses/${expense.id}`, { status });
      toast.success(status === "paid" ? t("Marked as paid") : status === "rejected" ? t("Expense rejected") : t("Sent back for approval"));
      setForm((f) => ({ ...f, status }));
      await refreshAll();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("Could not update the expense")); }
    finally { setSaving(false); }
  }
  async function addSlips(files: File[]) {
    if (!files.length || !checkFiles(files, t)) return;
    setUploading(true);
    try { await uploadSlips(expense.id, files); toast.success(files.length === 1 ? t("Slip uploaded") : t("{count} slips uploaded", { count: files.length })); await loadSlips(); await refreshAll(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not upload the slip")); await loadSlips(); }
    finally { setUploading(false); }
  }
  async function removeSlip(slip: Slip) {
    if (!(await confirmToast(t("Remove this slip?"), { danger: true, description: slip.file_name, confirmLabel: t("Yes"), cancelLabel: t("No") }))) return;
    try { await api.delete(`/api/expenses/${expense.id}/slips/${slip.id}`); toast.success(t("Slip removed")); await loadSlips(); await refreshAll(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Could not remove the slip")); }
  }
  const slipUrl = (slip: Slip, download = false) => `/api/expenses/${expense.id}/slips/${slip.id}${download ? "?download=1" : ""}`;

  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/55 backdrop-blur-sm" />
      <Dialog.Content className="fixed inset-x-2 top-[3vh] z-50 mx-auto flex max-h-[94vh] max-w-[860px] flex-col overflow-hidden rounded-[22px] bg-(--fp-bg-f4f8f6) shadow-2xl outline-none sm:inset-x-6">
        {/* header */}
        <div className="flex items-start gap-3 bg-gradient-to-r from-(--fp-bg-0f5448) to-(--fp-bg-14705f) px-5 py-4 text-white">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15"><c.icon size={20} /></span>
          <div className="min-w-0 flex-1">
            <Dialog.Title className="truncate text-base font-bold">{t(c.label)} · {money(expense.amount)}</Dialog.Title>
            <Dialog.Description className="mt-0.5 truncate text-xs text-white/75">{expense.expense_number} · {when(expense.incurred_at)}</Dialog.Description>
          </div>
          <StatusPill status={expense.status} />
          <Dialog.Close aria-label={t("Close")} className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 hover:bg-white/20"><X size={16} /></Dialog.Close>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* approval bar */}
          {!readOnly && <div className={cn("flex flex-wrap items-center gap-2 rounded-2xl border px-4 py-3", expense.status === "pending" ? "border-amber-200 bg-amber-50" : "border-(--fp-ln-dce8e3) bg-surface")}>
            <div className="min-w-0 flex-1 text-xs">
              {expense.status === "pending" ? <p className="font-bold text-amber-900">{t("Waiting for approval. Check the slip, then mark it paid or reject it.")}</p>
                : <p className="text-(--fp-tx-54736b)"><b className="text-(--fp-tx-153d34)">{expense.status === "paid" ? t("Paid") : t("Rejected")}</b>{expense.approved_by_name ? ` · ${t("by {name}", { name: expense.approved_by_name })}` : ""}{expense.approved_at ? ` · ${when(expense.approved_at)}` : ""}</p>}
            </div>
            {expense.status !== "paid" && <button type="button" disabled={saving} onClick={() => setStatus("paid")} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-solid px-3 text-xs font-bold text-white hover:bg-emerald-solid-strong disabled:opacity-60"><CheckCircle2 size={14} />{t("Mark as paid")}</button>}
            {expense.status === "pending" && <button type="button" disabled={saving} onClick={() => setStatus("rejected")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-surface px-3 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-60"><Ban size={14} />{t("Reject")}</button>}
            {expense.status !== "pending" && <button type="button" disabled={saving} onClick={() => setStatus("pending")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-bold text-(--fp-tx-54736b) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-60"><RotateCcw size={13} />{t("Back to waiting")}</button>}
          </div>}

          {/* details / edit */}
          <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-(--fp-tx-153d34)">{editing ? t("Edit expense") : t("Details")}</h3>
              {!editing && !readOnly && <button type="button" onClick={() => { setForm(fromExpense(expense)); setEditing(true); }} className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-f2f7f5)"><Pencil size={13} />{t("Edit")}</button>}
            </div>
            {editing ? <form onSubmit={save} className="space-y-4">
              <ExpenseFields form={form} setForm={setForm} autoFocus />
              <div className="flex justify-end gap-2 border-t border-(--fp-ln-edf2ef) pt-4">
                <button type="button" onClick={() => setEditing(false)} className="inline-flex h-10 items-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-xs font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
                <button disabled={saving} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-4 text-xs font-bold text-white hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}{t("Save changes")}</button>
              </div>
            </form>
            : <dl className="grid gap-3 text-sm sm:grid-cols-3">
              {[
                ["Type", t(c.label)], ["Amount", money(expense.amount)], ["Date & time", when(expense.incurred_at)],
                ...(expense.category === "fuel" ? [["Liters", expense.liters ? `${Number(expense.liters)} L` : "—"], ["Rate", expense.liters ? `Rs ${(Number(expense.amount) / Number(expense.liters)).toFixed(1)} / L` : "—"]] : []),
                [expense.category === "challan" ? "Issued by / place" : "Paid to / place", expense.vendor || "—"], [expense.category === "challan" ? "Challan no." : "Receipt / slip no.", expense.receipt_number || "—"], ["Expense no.", expense.expense_number],
              ].map(([k, v]) => <div key={k} className="rounded-xl bg-(--fp-bg-f8fbfa) px-3 py-2.5"><dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(k)}</dt><dd className="mt-0.5 truncate font-bold text-(--fp-tx-153d34)">{v}</dd></div>)}
              {expense.notes && <div className="rounded-xl bg-(--fp-bg-f8fbfa) px-3 py-2.5 sm:col-span-3"><dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Notes")}</dt><dd className="mt-0.5 whitespace-pre-wrap text-(--fp-tx-31584f)">{expense.notes}</dd></div>}
            </dl>}
          </section>

          {/* slips */}
          <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-(--fp-tx-153d34)"><Camera size={15} />{t("Slips")}{slips && slips.length > 0 && <span className="rounded-full bg-(--fp-bg-eef3f1) px-2 text-[11px] text-(--fp-tx-557269)">{slips.length}</span>}</h3>
              {!readOnly && <button type="button" disabled={uploading} onClick={() => fileInput.current?.click()} className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-3 text-xs font-bold text-white hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{uploading ? <RefreshCw size={13} className="animate-spin" /> : <ImagePlus size={13} />}{t("Upload slip")}</button>}
              <input ref={fileInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; addSlips(files); }} />
            </div>
            {slips === null ? <p className="flex items-center gap-2 text-xs text-(--fp-tx-789088)"><RefreshCw size={13} className="animate-spin" />{t("Loading")}</p>
            : slips.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{slips.map((slip) => <figure key={slip.id} className="group overflow-hidden rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f8fbfa)">
              <a href={slipUrl(slip)} target="_blank" rel="noreferrer" className="relative block aspect-[4/3] bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element -- private, logged-in file from our API */}
                {slip.mime_type.startsWith("image/") ? <img src={slipUrl(slip)} alt={slip.file_name} loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-(--fp-tx-8ba099)"><FileText size={30} /></span>}
                <span className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100"><Eye size={20} /></span>
              </a>
              <figcaption className="flex items-center gap-1 px-2 py-1.5">
                <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold text-(--fp-tx-153d34)">{slip.file_name}</span><span className="block truncate text-[10px] text-(--fp-tx-8ba099)">{slip.uploaded_by_name} · {when(slip.uploaded_at)} · {kb(slip.file_size)}</span></span>
                <a href={slipUrl(slip, true)} aria-label={t("Download")} title={t("Download")} className="grid size-7 shrink-0 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-surface hover:text-(--fp-tx-0f5448)"><Download size={13} /></a>
                {!readOnly && <button type="button" onClick={() => removeSlip(slip)} aria-label={t("Remove")} title={t("Remove")} className="grid size-7 shrink-0 place-items-center rounded-lg text-(--fp-tx-9aaea8) hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13} /></button>}
              </figcaption>
            </figure>)}</div>
            : <button type="button" disabled={readOnly} onClick={() => fileInput.current?.click()} className="grid w-full place-items-center rounded-xl border-[1.5px] border-dashed border-(--fp-ln-cfdcd7) py-8 text-center text-(--fp-tx-8ba099) transition hover:border-(--fp-ln-0f5448) hover:text-(--fp-tx-0f5448) disabled:pointer-events-none">
              <Camera size={22} /><span className="mt-1.5 text-xs font-bold">{t("No slip yet")}</span>{!readOnly && <span className="text-[11px]">{t("Upload a photo of the fuel slip, toll ticket or bill")}</span>}
            </button>}
          </section>

          {/* who / when */}
          <section className="grid gap-3 sm:grid-cols-3">
            {[
              { k: "Entered by", name: expense.created_by_name, at: expense.created_at, icon: Plus },
              { k: "Last edited by", name: expense.updated_by_name, at: expense.updated_at, icon: Pencil },
              { k: expense.status === "rejected" ? "Rejected by" : "Approved by", name: expense.status === "pending" ? null : expense.approved_by_name, at: expense.status === "pending" ? null : expense.approved_at, icon: CheckCircle2 },
            ].map((r) => <div key={r.k} className="flex items-center gap-3 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><r.icon size={15} /></span>
              <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(r.k)}</p><p className="truncate text-sm font-bold text-(--fp-tx-153d34)">{r.name || "—"}</p><p className="truncate text-[11px] text-(--fp-tx-8ba099)">{r.at ? when(r.at) : t("Not yet")}</p></div>
            </div>)}
          </section>

          <ActivityHistory key={historyKey} entity="expense" id={expense.id} />
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

/**
 * Trip expenses of one load: quick add with slip photos, list with approve / edit / delete, detail modal,
 * and the expense challan. Saved through the Fuel & expenses API with the load and truck linked.
 */
export function TripExpenses({ load, onChanged, onOpenChallan, defaultOpen = false, compact = false }: { load: LoadDetail; onChanged: () => Promise<void> | void; onOpenChallan?: () => void; defaultOpen?: boolean; compact?: boolean }) {
  const t = useT();
  const [adding, setAdding] = useState(defaultOpen);
  const [form, setForm] = useState<Form>(() => blank());
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; edit: boolean } | null>(null);
  const cancelled = load.status === "cancelled";
  const sum = (s: Status) => load.expenses.filter((e) => e.status === s).reduce((acc, e) => acc + Number(e.amount), 0);
  const paid = sum("paid"); const pending = sum("pending");
  const pendingCount = load.expenses.filter((e) => e.status === "pending").length;
  const opened = open ? load.expenses.find((e) => e.id === open.id) : undefined;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!(Number(form.amount) > 0)) { toast.error(t("Enter the amount")); return; }
    setSaving(true);
    try {
      const created = await api.post<{ id: string }>("/api/expenses", { ...payload(form), load_id: load.id, vehicle_id: load.vehicle_id });
      if (files.length) {
        try { await uploadSlips(created.id, files); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("Expense saved, but the slip could not be uploaded. Open it to try again.")); }
      }
      toast.success(t("Expense added"), { description: `${t(catOf(form.category).label)} · ${money(Number(form.amount))}${files.length ? ` · ${t("{count} slip(s)", { count: files.length })}` : ""}` });
      setForm(blank(form.category)); setFiles([]);
      await onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("Could not add the expense")); }
    finally { setSaving(false); }
  }
  async function quickStatus(e: LoadExpense, status: Status) {
    setBusyId(e.id);
    try { await api.patch(`/api/expenses/${e.id}`, { status }); toast.success(status === "paid" ? t("Marked as paid") : t("Expense rejected"), { description: `${t(catOf(e.category).label)} · ${money(e.amount)}` }); await onChanged(); }
    catch (err) { toast.error(err instanceof Error ? err.message : t("Could not update the expense")); }
    finally { setBusyId(null); }
  }
  async function remove(e: LoadExpense) {
    if (!(await confirmToast(t("Delete this expense?"), { danger: true, description: `${t(catOf(e.category).label)} · ${money(e.amount)}. ${t("It moves to the archive with its slips. You can restore it for 30 days.")}`, confirmLabel: t("Yes"), cancelLabel: t("No") }))) return;
    setBusyId(e.id);
    try { await api.delete(`/api/expenses/${e.id}`); toast.success(t("Expense deleted")); await onChanged(); }
    catch (err) { toast.error(err instanceof Error ? err.message : t("Could not delete the expense")); }
    finally { setBusyId(null); }
  }

  return <section className={cn("overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface", compact && "rounded-xl")}>
    <div className="flex flex-wrap items-center gap-3 border-b border-(--fp-ln-edf2ef) px-5 py-4">
      <span className="grid size-9 place-items-center rounded-xl bg-(--fp-bg-fff1ea) text-(--fp-tx-df5d2d)"><Wallet size={17} /></span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] font-bold text-(--fp-tx-102d27)">{t("Trip expenses")}</h3>
        <p className="text-xs text-(--fp-tx-789088)">{load.expenses.length ? <>{t("Paid")} <b className="text-(--fp-tx-0f5448)">{money(paid)}</b>{pending > 0 && <> · {t("Waiting")} <b className="text-amber-700">{money(pending)}</b></>}</> : t("Diesel, tolls, driver food and other costs of this trip.")}</p>
      </div>
      {onOpenChallan && <button type="button" onClick={onOpenChallan} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-f2f7f5)"><Printer size={14} />{t("Challan")}</button>}
      {!cancelled && !adding && <button type="button" onClick={() => setAdding(true)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-3 text-xs font-bold text-white shadow-sm hover:bg-(--fp-bg-0b4239)"><Plus size={14} />{t("Add expense")}</button>}
    </div>

    <DriverAdvance key={`${load.driver_advance}-${load.driver_advance_at}`} load={load} spent={paid + pending} onChanged={onChanged} />

    {pendingCount > 0 && <div className="flex items-center gap-2 border-b border-amber-100 bg-amber-50 px-5 py-2 text-xs font-semibold text-amber-900"><Clock3 size={14} />{t("{count} waiting for approval. Use ✓ to mark paid or open an expense to check its slip.", { count: pendingCount })}</div>}

    {adding && <form onSubmit={save} className="border-b border-(--fp-ln-edf2ef) bg-(--fp-bg-f4f8f6) p-4 sm:p-5">
      <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-[0_6px_24px_rgba(16,45,39,.06)]">
        <div className="flex items-center gap-3 border-b border-(--fp-ln-edf2ef) px-5 py-3.5">
          <span className="grid size-9 place-items-center rounded-xl bg-(--fp-bg-0f5448) text-white"><Plus size={17} /></span>
          <div className="min-w-0 flex-1"><p className="text-sm font-bold text-(--fp-tx-102d27)">{t("New expense")}</p><p className="text-[11px] text-(--fp-tx-8ba099)">{t("Linked to {load} · {truck}", { load: load.load_number, truck: load.registration_number })}</p></div>
          <button type="button" onClick={() => { setAdding(false); setForm(blank()); setFiles([]); }} aria-label={t("Close")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-(--fp-bg-f2f7f5)"><X size={16} /></button>
        </div>
        <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <ExpenseFields form={form} setForm={setForm} autoFocus />
          <div className="space-y-3">
            <SlipPicker files={files} setFiles={setFiles} />
            <ExpensePreview form={form} files={files.length} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-(--fp-ln-edf2ef) bg-(--fp-bg-fafcfb) px-5 py-3">
          <p className="me-auto text-[11px] text-(--fp-tx-9aaea8)">{t("Saved with your name and the time. It shows on the expense challan and trip summary.")}</p>
          <button type="button" onClick={() => { setAdding(false); setForm(blank()); setFiles([]); }} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-4 text-xs font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
          <button disabled={saving} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-5 text-xs font-bold text-white shadow-sm hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}{t("Save expense")}</button>
        </div>
      </div>
    </form>}

    {load.expenses.length ? <ul className="divide-y divide-(--fp-ln-f0f4f2)">{load.expenses.map((e) => { const c = catOf(e.category); const busy = busyId === e.id; return <li key={e.id} className={cn("group flex flex-wrap items-center gap-3 px-5 py-3 text-sm transition hover:bg-(--fp-bg-fafcfb) sm:flex-nowrap", busy && "opacity-60")}>
      <button type="button" onClick={() => setOpen({ id: e.id, edit: false })} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl ring-1", c.tone)}><c.icon size={16} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className={cn("text-(--fp-tx-153d34)", e.status === "rejected" && "line-through opacity-60")}>{t(c.label)}</b>{e.liters ? <span className="text-xs font-semibold text-(--fp-tx-8ba099)">{Number(e.liters)} L</span> : null}<StatusPill status={e.status} />{e.slip_count > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-(--fp-bg-eef3f1) px-1.5 py-0.5 text-[10px] font-bold text-(--fp-tx-557269)"><Camera size={10} />{e.slip_count}</span>}</span>
          <span className="mt-0.5 block truncate text-xs text-(--fp-tx-8ba099)">{[e.vendor, e.expense_number, e.receipt_number && (e.category === "challan" ? `${t("Challan")} #${e.receipt_number}` : `#${e.receipt_number}`), when(e.incurred_at)].filter(Boolean).join(" · ")}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-(--fp-tx-9aaea8)"><span className="inline-flex items-center gap-1"><UserRound size={10} />{e.created_by_name ?? t("Unknown")}</span>{e.updated_by_name && e.updated_at && <span>· {t("edited by {name} {time}", { name: e.updated_by_name, time: when(e.updated_at) })}</span>}</span>
        </span>
      </button>
      <span className="w-24 text-end font-bold text-(--fp-tx-153d34)">{money(e.amount)}</span>
      <span className="flex shrink-0 items-center gap-0.5">
        {e.status === "pending" && <>
          <button type="button" disabled={busy} onClick={() => quickStatus(e, "paid")} title={t("Mark as paid")} aria-label={t("Mark as paid")} className="grid size-8 place-items-center rounded-lg text-emerald-600 hover:bg-emerald-50"><CheckCircle2 size={16} /></button>
          <button type="button" disabled={busy} onClick={() => quickStatus(e, "rejected")} title={t("Reject")} aria-label={t("Reject")} className="grid size-8 place-items-center rounded-lg text-rose-500 hover:bg-rose-50"><Ban size={15} /></button>
        </>}
        <button type="button" onClick={() => setOpen({ id: e.id, edit: false })} title={t("View")} aria-label={t("View")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-(--fp-bg-e8f5f1) hover:text-(--fp-tx-0f5448)"><Eye size={15} /></button>
        <button type="button" onClick={() => setOpen({ id: e.id, edit: true })} title={t("Edit")} aria-label={t("Edit")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-(--fp-bg-e8f5f1) hover:text-(--fp-tx-0f5448)"><Pencil size={14} /></button>
        <button type="button" disabled={busy} onClick={() => remove(e)} title={t("Delete")} aria-label={t("Delete")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-9aaea8) hover:bg-rose-50 hover:text-rose-600">{busy ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={14} />}</button>
      </span>
    </li>; })}</ul>
    : !adding && <div className="grid place-items-center px-5 py-8 text-center">
      <span className="grid size-11 place-items-center rounded-xl bg-(--fp-bg-fff1ea) text-(--fp-tx-df5d2d)"><Fuel size={20} /></span>
      <p className="mt-2 text-sm font-bold text-(--fp-tx-54736b)">{t("No expenses recorded for this trip.")}</p>
      <p className="mt-0.5 text-xs text-(--fp-tx-9aaea8)">{t("Add diesel, tolls and driver costs to see the real profit.")}</p>
      {!cancelled && <button type="button" onClick={() => setAdding(true)} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-f2f7f5)"><Plus size={14} />{t("Add first expense")}</button>}
    </div>}

    {opened && open && <ExpenseModal key={`${opened.id}-${open.edit}`} expense={opened} startEditing={open.edit} readOnly={cancelled} onClose={() => setOpen(null)} onChanged={onChanged} />}
  </section>;
}
