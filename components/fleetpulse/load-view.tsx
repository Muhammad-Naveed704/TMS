"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, ChevronRight, CircleDot, ClipboardList, Clock3, FileCheck2, FileText, Lock, MapPin, Package, Pencil, Phone, Printer, ReceiptText, RefreshCw, Route, ScrollText, Truck, Wallet, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";
import { SectionLoader } from "@/components/ui/app-loader";
import { DocumentDialog } from "@/components/print/document-dialog";
import { TripExpenses } from "./trip-expenses";
import { readUrlParam, setUrlParams, useUrlSync } from "@/lib/url-state";
import { LOAD_DOCS, LoadDocumentView, stopsOf, type LoadDetail, type LoadDocKind } from "@/components/print/load-documents";

export type LoadBanner = "created" | "started" | "completed";
type OpenDoc = { kind: LoadDocKind } | { kind: "bilty" | "invoice"; id: string } | null;

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const tons = (value: number) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
const when = (value: string | null) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : null);
const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
const TONE = {
  planned: { pill: "bg-cyan-400/20 text-fixed-cyan-100 ring-cyan-300/30", dot: "bg-cyan-300" },
  in_transit: { pill: "bg-emerald-400/20 text-fixed-emerald-100 ring-emerald-300/30", dot: "bg-emerald-300 animate-pulse" },
  completed: { pill: "bg-white/15 text-white ring-white/25", dot: "bg-white" },
  cancelled: { pill: "bg-rose-400/20 text-fixed-rose-100 ring-rose-300/30", dot: "bg-rose-300" },
} as const;

/**
 * One load on its own page: truck, driver, route, shipments, money, and the documents for each stage —
 * loading slip + bilties when the truck is assigned, trip sheet for the driver at start, trip summary + invoices at the end.
 */
export function LoadView({ loadId, banner, startCompleting = false, onBack, onEdit, onAction }: {
  loadId: string; banner?: LoadBanner; startCompleting?: boolean; onBack: () => void; onEdit?: () => void;
  onAction: (target: { id: string; load_number: string }, action: "start" | "complete" | "cancel", confirmed?: boolean) => Promise<boolean>;
}) {
  const t = useT();
  const [load, setLoad] = useState<LoadDetail | null>(null);
  const [error, setError] = useState("");
  // ?doc=trip_sheet / ?doc=bilty:<id> / ?doc=invoice:<id> keeps the open document across a refresh.
  const [doc, setDoc] = useState<OpenDoc>(() => {
    const raw = readUrlParam("doc");
    if (!raw) return null;
    const [kind, id] = raw.split(":");
    if ((kind === "bilty" || kind === "invoice") && id) return { kind, id };
    return kind in LOAD_DOCS ? { kind: kind as LoadDocKind } : null;
  });
  useUrlSync({ doc: doc ? ("id" in doc ? `${doc.kind}:${doc.id}` : doc.kind) : null });
  useEffect(() => () => setUrlParams({ doc: null }), []);
  const [notice, setNotice] = useState<LoadBanner | undefined>(banner);
  const [busy, setBusy] = useState(false);
  const [charges, setCharges] = useState<{ id: string; value: string } | null>(null);
  const [savingCharges, setSavingCharges] = useState(false);
  /** "Complete trip" step: record expenses and check profit before closing the load. */
  const [completing, setCompleting] = useState(startCompleting);

  const fetchLoad = useCallback(async () => {
    try { setLoad(await api.get<LoadDetail>(`/api/print/load/${loadId}`)); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : t("Could not load this load")); }
  }, [loadId, t]);
  useEffect(() => { const timer = setTimeout(fetchLoad, 0); return () => clearTimeout(timer); }, [fetchLoad]);

  async function run(action: "start" | "complete" | "cancel", confirmed = false) {
    if (!load) return;
    setBusy(true);
    const done = await onAction({ id: load.id, load_number: load.load_number }, action, confirmed);
    setBusy(false);
    if (!done) return;
    if (action === "cancel") { onBack(); return; }
    setCompleting(false);
    setNotice(action === "start" ? "started" : "completed");
    await fetchLoad();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveCharges() {
    if (!charges) return;
    const value = Number(charges.value);
    if (!charges.value.trim() || !Number.isFinite(value) || value < 0) { toast.error(t("Enter the transport charges in rupees")); return; }
    setSavingCharges(true);
    try {
      await api.patch(`/api/shipments/${charges.id}/charges`, { freight_amount: value });
      toast.success(t("Charges saved"));
      setCharges(null);
      await fetchLoad();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("Could not save charges")); }
    finally { setSavingCharges(false); }
  }

  if (doc && load) {
    if (doc.kind === "bilty" || doc.kind === "invoice") return <DocumentDialog key={`${doc.kind}-${doc.id}`} kind={doc.kind} id={doc.id} presentation="page" onClose={() => setDoc(null)} />;
    return <LoadDocumentView kind={doc.kind} load={load} onClose={() => setDoc(null)} />;
  }

  const header = <header className="flex items-center gap-3">
    <button type="button" onClick={onBack} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
    <div className="min-w-0 flex-1">
      <h2 className="truncate text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{load ? t("Load {number}", { number: load.load_number }) : t("Load")}</h2>
      <p className="mt-1 truncate text-sm text-(--fp-tx-789088)">{load ? [load.origin_city, ...stopsOf(load)].join(" → ") : t("Loading")}</p>
    </div>
    <button type="button" onClick={fetchLoad} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) transition hover:bg-(--fp-bg-f2f7f5)"><RefreshCw size={15} /></button>
  </header>;

  if (error) return <div className="space-y-6">{header}<p className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p></div>;
  if (!load) return <div className="space-y-6">{header}<SectionLoader message={t("Loading")} /></div>;

  const rows = load.shipments.filter((s) => s.status !== "cancelled");
  const weight = rows.reduce((sum, s) => sum + Number(s.cargo_weight_tons), 0);
  const fill = Math.min(100, Math.round((weight / Math.max(Number(load.capacity_tons), 0.01)) * 100));
  const freight = rows.reduce((sum, s) => sum + Number(s.freight_amount), 0);
  const expenses = load.expenses.filter((e) => e.status !== "rejected").reduce((sum, e) => sum + Number(e.amount), 0);
  const profit = freight - expenses;
  const delivered = rows.filter((s) => s.status === "delivered").length;
  const missingCharges = rows.filter((s) => Number(s.freight_amount) <= 0);
  const collect = rows.filter((s) => s.payment_mode === "to_pay").reduce((sum, s) => sum + Number(s.freight_amount), 0);
  const tone = TONE[load.status];
  const cancelled = load.status === "cancelled";
  const started = load.status === "in_transit" || load.status === "completed";
  const finished = load.status === "completed";

  const steps = [
    { title: "Truck assigned", time: load.created_at, done: true, icon: Truck },
    { title: "Trip started", time: load.departed_at, done: started, icon: Route },
    { title: "Delivered", time: load.completed_at, done: finished, icon: CheckCircle2, sub: rows.length ? t("{done} of {total} delivered", { done: delivered, total: rows.length }) : undefined },
  ];
  const bannerText: Record<LoadBanner, { title: string; text: string; docs: LoadDocKind[]; tone: string }> = {
    created: { title: "Truck assigned", text: "The loading slip and bilties are ready. Print them for loading.", docs: ["loading_slip"], tone: "from-cyan-50 border-cyan-200 text-cyan-900" },
    started: { title: "Trip started", text: "Give these to the driver: trip sheet and the driver copy of every bilty.", docs: ["trip_sheet"], tone: "from-emerald-50 border-emerald-200 text-emerald-900" },
    completed: { title: "Trip completed", text: "All documents for this trip are below: trip summary, bilties and invoices.", docs: ["trip_summary"], tone: "from-(--fp-bg-e8f5f1) border-(--fp-ln-b9d8ce) text-(--fp-tx-0f3f36)" },
  };

  return <div className="w-full space-y-5">
    {header}

    {notice && <div className={cn("flex flex-wrap items-center gap-3 rounded-2xl border bg-gradient-to-r to-surface px-4 py-3", bannerText[notice].tone)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface shadow-sm"><FileCheck2 size={18} /></span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold">{t(bannerText[notice].title)}</p><p className="text-xs opacity-80">{t(bannerText[notice].text)}</p></div>
      {bannerText[notice].docs.map((k) => <button key={k} type="button" onClick={() => setDoc({ kind: k })} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-3 text-xs font-bold text-white hover:bg-(--fp-bg-0b4239)"><Printer size={14} />{t(LOAD_DOCS[k].title)}</button>)}
      <button type="button" onClick={() => setNotice(undefined)} aria-label={t("Close")} className="grid size-8 place-items-center rounded-lg opacity-60 hover:bg-surface hover:opacity-100"><X size={15} /></button>
    </div>}

    {completing && load.status === "in_transit" && <section className="overflow-hidden rounded-2xl border-2 border-(--fp-ln-0f5448) bg-surface shadow-[0_10px_40px_rgba(15,84,72,.15)]">
      <div className="flex flex-wrap items-center gap-3 bg-gradient-to-r from-(--fp-bg-0f5448) to-(--fp-bg-14705f) px-5 py-4 text-white">
        <span className="grid size-10 place-items-center rounded-xl bg-white/15"><CheckCircle2 size={20} /></span>
        <div className="min-w-0 flex-1"><h3 className="text-base font-bold">{t("Complete trip {number}", { number: load.load_number })}</h3><p className="text-xs text-white/75">{t("Add the trip expenses first (diesel, tolls, driver), check the profit, then complete.")}</p></div>
        <button type="button" onClick={() => setCompleting(false)} aria-label={t("Close")} className="grid size-9 place-items-center rounded-lg bg-white/10 hover:bg-white/20"><X size={16} /></button>
      </div>
      <div className="grid gap-5 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <TripExpenses load={load} onChanged={fetchLoad} onOpenChallan={() => setDoc({ kind: "expense_challan" })} defaultOpen={!load.expenses.length} compact />
        <div className="space-y-3">
          <div className="rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f8fbfa) p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Trip result")}</p>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-(--fp-tx-54736b)">{t("Charges")}</dt><dd className="font-bold text-(--fp-tx-153d34)">{money(freight)}</dd></div>
              <div className="flex justify-between"><dt className="text-(--fp-tx-54736b)">{t("Expenses")}</dt><dd className="font-bold text-(--fp-tx-df5d2d)">− {money(expenses)}</dd></div>
              <div className="flex justify-between border-t border-dashed border-(--fp-ln-cfdcd7) pt-2"><dt className="font-bold text-(--fp-tx-153d34)">{profit < 0 ? t("Loss") : t("Profit")}</dt><dd className={cn("text-lg font-black", profit < 0 ? "text-rose-600" : "text-emerald-700")}>{money(Math.abs(profit))}</dd></div>
            </dl>
          </div>
          <ul className="space-y-1.5 text-xs">
            <li className="flex items-center gap-2 text-(--fp-tx-54736b)"><Check size={14} className="text-emerald-600" />{t("{count} shipments will be marked delivered", { count: rows.filter((s) => s.status !== "delivered").length })}</li>
            <li className={cn("flex items-center gap-2", load.expenses.length ? "text-(--fp-tx-54736b)" : "text-amber-700")}>{load.expenses.length ? <Check size={14} className="text-emerald-600" /> : <Wallet size={14} />}{load.expenses.length ? t("{count} expenses recorded", { count: load.expenses.length }) : t("No expenses yet. Profit will look higher than real.")}</li>
            {missingCharges.length > 0 && <li className="flex items-center gap-2 text-amber-700"><ReceiptText size={14} />{t("Charges are missing on {count} bilty.", { count: missingCharges.length })}</li>}
          </ul>
          <button type="button" disabled={busy} onClick={() => run("complete", true)} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-solid text-sm font-bold text-white shadow-sm hover:bg-emerald-solid-strong disabled:opacity-60">{busy ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}{t("Complete load")}</button>
          <p className="text-center text-[11px] text-(--fp-tx-9aaea8)">{t("You can still add expenses after completing.")}</p>
        </div>
      </div>
    </section>}

    {/* hero */}
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-(--fp-bg-0f5448) via-(--fp-bg-0d4a40) to-(--fp-bg-0a352e) p-5 text-white shadow-[0_10px_40px_rgba(15,84,72,.25)] sm:p-7">
      <Route size={240} strokeWidth={0.7} className="pointer-events-none absolute -bottom-14 -end-8 text-white/[.05]" />
      <div className="relative flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold tracking-[.1em] text-(--fp-tx-ffb08f)">{load.load_number}</span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1", tone.pill)}><span className={cn("size-1.5 rounded-full", tone.dot)} />{t(label("load", load.status))}</span>
          </div>
          {/* route with every stop */}
          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2">
            {[load.origin_city, ...stopsOf(load)].map((city, i, all) => <span key={`${city}-${i}`} className="flex items-center gap-2">
              <span className={cn("flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-bold", i === 0 ? "bg-surface text-(--fp-tx-0f5448)" : i === all.length - 1 ? "bg-(--fp-bg-ef6c3b) text-white" : "bg-white/10")}>{i === 0 ? <CircleDot size={14} /> : <MapPin size={14} />}{city}</span>
              {i < all.length - 1 && <span className="flex w-8 items-center sm:w-14"><span className="h-px flex-1 border-t border-dashed border-white/40" /><ChevronRight size={14} className="text-white/50 rtl:rotate-180" /></span>}
            </span>)}
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:max-w-2xl">
            <div className="flex items-center gap-3 rounded-xl bg-white/[.08] p-3 ring-1 ring-white/10"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/10"><Truck size={18} /></span><div className="min-w-0"><p className="font-mono text-sm font-bold tracking-[.06em]">{load.registration_number}</p><p className="truncate text-xs text-white/70">{load.vehicle_make} {load.vehicle_model}{load.vehicle_type ? ` · ${load.vehicle_type}` : ""}</p></div></div>
            <div className="flex items-center gap-3 rounded-xl bg-white/[.08] p-3 ring-1 ring-white/10"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/15 text-sm font-black">{initialsOf(load.driver_name)}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{load.driver_name}</p><p className="truncate text-xs text-white/70">{load.driver_code} · {load.driver_phone}</p></div>{load.driver_phone && <a href={`tel:${load.driver_phone.replace(/\s/g, "")}`} aria-label={t("Call")} className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 hover:bg-white/20"><Phone size={14} /></a>}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 xl:flex-col xl:items-stretch">
          {load.status === "planned" && <>
            <button type="button" disabled={busy} onClick={() => run("start")} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-surface px-5 text-sm font-bold text-(--fp-tx-0f5448) transition hover:bg-(--fp-bg-e8f5f1) disabled:opacity-60">{busy ? <RefreshCw size={15} className="animate-spin" /> : <Route size={15} />}{t("Start trip")}</button>
            {onEdit && <button type="button" onClick={onEdit} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15 hover:bg-white/20"><Pencil size={15} />{t("Edit")}</button>}
            <button type="button" disabled={busy} onClick={() => run("cancel")} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white/75 hover:bg-rose-500/80 hover:text-white">{t("Cancel load")}</button>
          </>}
          {load.status === "in_transit" && <button type="button" disabled={busy} onClick={() => { setCompleting(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-surface px-5 text-sm font-bold text-(--fp-tx-0f5448) transition hover:bg-(--fp-bg-e8f5f1) disabled:opacity-60">{busy ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}{t("Complete load")}</button>}
        </div>
      </div>
    </section>

    {/* timeline */}
    <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 sm:p-5">
      {cancelled ? <div className="flex items-center gap-3 text-rose-700"><XCircle size={20} /><p className="text-sm font-bold">{t("This load was cancelled. Its shipments went back to waiting.")}</p></div>
      : <ol className="grid gap-4 sm:grid-cols-3">
        {steps.map((s, i) => <li key={s.title} className="relative flex items-center gap-3">
          {i < steps.length - 1 && <span className={cn("absolute start-12 top-5 hidden h-0.5 w-[calc(100%-3.5rem)] sm:block", steps[i + 1].done ? "bg-(--fp-bg-0f5448)" : "bg-(--fp-bg-e3ece8)")} />}
          <span className={cn("relative z-10 grid size-10 shrink-0 place-items-center rounded-full ring-4 ring-surface", s.done ? "bg-(--fp-bg-0f5448) text-white" : "bg-(--fp-bg-eef3f1) text-(--fp-tx-9aaea8)")}><s.icon size={17} /></span>
          <div className="relative z-10 min-w-0 bg-surface pe-2"><p className={cn("text-sm font-bold", s.done ? "text-(--fp-tx-153d34)" : "text-(--fp-tx-9aaea8)")}>{t(s.title)}</p><p className="text-[11px] text-(--fp-tx-8ba099)">{s.done ? when(s.time) ?? "—" : t("Not yet")}{s.sub ? ` · ${s.sub}` : ""}</p></div>
        </li>)}
      </ol>}
    </section>

    {/* numbers */}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Load weight")}</p>
        <p className="mt-1 text-xl font-bold text-(--fp-tx-102d27)">{tons(weight)} <span className="text-xs font-semibold text-(--fp-tx-91a49f)">/ {tons(load.capacity_tons)}</span></p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", fill > 90 ? "bg-(--fp-bg-ef6c3b)" : "bg-(--fp-bg-0f5448)")} style={{ width: `${fill}%` }} /></div>
      </div>
      <Stat icon={ReceiptText} label="Charges" value={money(freight)} sub={missingCharges.length ? t("{count} bilty without charges", { count: missingCharges.length }) : collect > 0 ? t("{amount} to collect", { amount: money(collect) }) : t("{count} shipments", { count: rows.length })} tone={missingCharges.length ? "text-amber-600" : undefined} />
      <Stat icon={Wallet} label="Expenses" value={expenses ? money(expenses) : "—"} sub={t("{count} entries", { count: load.expenses.length })} tone={expenses ? "text-(--fp-tx-df5d2d)" : undefined} />
      <Stat icon={CheckCircle2} label={expenses && profit < 0 ? "Loss" : "Profit"} value={expenses ? money(Math.abs(profit)) : "—"} sub={freight ? t("{pct}% margin", { pct: expenses ? Math.round((profit / freight) * 100) : 100 }) : ""} tone={expenses ? (profit < 0 ? "text-rose-600" : "text-emerald-700") : undefined} />
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-5">
        {/* shipments */}
        <section className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface">
          <div className="flex items-center gap-3 border-b border-(--fp-ln-edf2ef) px-5 py-4"><span className="grid size-9 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Package size={17} /></span><div><h3 className="text-[15px] font-bold text-(--fp-tx-102d27)">{t("Shipments")}</h3><p className="text-xs text-(--fp-tx-789088)">{t("Who receives, where, and the bilty for each.")}</p></div></div>
          {missingCharges.length > 0 && <div className="flex items-start gap-3 border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-900">
            <ReceiptText size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <p><b>{t("Charges are missing on {count} bilty.", { count: missingCharges.length })}</b> {t("Transport charges come from the booking. They were left empty, so Rs 0 was saved. Add them below; the trip summary, profit and invoice use this amount.")}</p>
          </div>}
          <ul className="divide-y divide-(--fp-ln-f0f4f2)">
            {load.shipments.map((s, i) => <li key={s.id} className={cn("flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center", s.status === "cancelled" && "opacity-50")}>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-(--fp-bg-f2f7f5) text-xs font-bold text-(--fp-tx-54736b)">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><b className="text-sm text-(--fp-tx-153d34)">{s.consignment_number}</b><span className="text-xs text-(--fp-tx-8ba099)">{s.shipment_number}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", s.status === "delivered" ? "bg-emerald-50 text-emerald-700" : s.status === "cancelled" ? "bg-rose-50 text-rose-600" : s.status === "in_transit" ? "bg-sky-50 text-sky-700" : "bg-slate-50 text-slate-500")}>{t(label("shipment", s.status))}</span></div>
                <p className="mt-1 truncate text-xs text-(--fp-tx-54736b)"><b className="text-(--fp-tx-31584f)">{s.client_name}</b> → {s.consignee_name || t("Receiver not set")}{s.consignee_phone ? ` · ${s.consignee_phone}` : ""}</p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-(--fp-tx-8ba099)"><MapPin size={11} className="shrink-0 text-(--fp-tx-ef6c3b)" />{s.destination_city}{s.destination_address ? ` · ${s.destination_address}` : ""}</p>
              </div>
              <div className="flex items-center gap-4 sm:text-end">
                {charges?.id === s.id ? <form onSubmit={(e) => { e.preventDefault(); saveCharges(); }} className="flex items-center gap-1.5">
                  <label className="relative"><span className="absolute start-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-(--fp-tx-8ba099)">Rs</span>
                    <input autoFocus type="number" min="0" step="1" inputMode="numeric" value={charges.value} onChange={(e) => setCharges({ id: s.id, value: e.target.value })} placeholder={t("e.g. 185000")} aria-label={t("Transport charges (PKR)")} className="h-9 w-36 rounded-xl border-[1.5px] border-(--fp-ln-0f5448) bg-surface ps-8 pe-2 text-sm font-bold outline-none focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /></label>
                  <button disabled={savingCharges} className="grid size-9 place-items-center rounded-xl bg-(--fp-bg-0f5448) text-white hover:bg-(--fp-bg-0b4239) disabled:opacity-50" aria-label={t("Save")}>{savingCharges ? <RefreshCw size={14} className="animate-spin" /> : <Check size={15} />}</button>
                  <button type="button" onClick={() => setCharges(null)} className="grid size-9 place-items-center rounded-xl border border-(--fp-ln-dce8e3) text-(--fp-tx-789088) hover:bg-(--fp-bg-f2f7f5)" aria-label={t("Cancel")}><X size={15} /></button>
                </form>
                : <div>
                  <p className="text-sm font-bold text-(--fp-tx-153d34)">{tons(s.cargo_weight_tons)}</p>
                  {s.status !== "cancelled" && Number(s.freight_amount) <= 0
                    ? <button type="button" onClick={() => setCharges({ id: s.id, value: "" })} className="mt-0.5 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100"><Pencil size={11} />{t("Add charges")}</button>
                    : <button type="button" disabled={s.status === "cancelled"} onClick={() => setCharges({ id: s.id, value: String(Number(s.freight_amount)) })} title={t("Change charges")} className="group inline-flex items-center gap-1 text-[11px] text-(--fp-tx-8ba099) hover:text-(--fp-tx-0f5448) disabled:pointer-events-none">{s.payment_mode === "to_pay" ? <span className="font-bold text-(--fp-tx-df5d2d)">{t("Collect")} {money(s.freight_amount)}</span> : money(s.freight_amount)}<Pencil size={10} className="opacity-0 transition group-hover:opacity-100" /></button>}
                </div>}
                <button type="button" onClick={() => setDoc({ kind: "bilty", id: s.id })} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-f2f7f5)"><ScrollText size={14} />{t("Bilty")}</button>
              </div>
            </li>)}
          </ul>
        </section>

        {/* expenses */}
        <TripExpenses load={load} onChanged={fetchLoad} onOpenChallan={() => setDoc({ kind: "expense_challan" })} />
      </div>

      {/* documents by stage */}
      <aside className="min-w-0 xl:sticky xl:top-24 xl:self-start">
        <section className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface">
          <div className="flex items-center gap-3 bg-gradient-to-r from-(--fp-bg-0f5448) to-(--fp-bg-14705f) px-5 py-4 text-white"><span className="grid size-9 place-items-center rounded-xl bg-white/15"><ClipboardList size={17} /></span><div><h3 className="text-[15px] font-bold">{t("Documents")}</h3><p className="text-xs text-white/70">{t("Ready to print at each step of the trip.")}</p></div></div>
          <div className="space-y-5 p-4 sm:p-5">
            <DocStage n={1} title={t("Truck assigned")} hint={t("For loading the truck")} unlocked={!cancelled} current={load.status === "planned"}>
              <DocRow icon={ClipboardList} title={t("Loading slip")} desc={t("Goods list with tick boxes and signatures")} onOpen={() => setDoc({ kind: "loading_slip" })} disabled={cancelled} />
              {rows.map((s) => <DocRow key={s.id} icon={ScrollText} title={t("Bilty {number}", { number: s.consignment_number })} desc={`${s.client_name} → ${s.destination_city}`} onOpen={() => setDoc({ kind: "bilty", id: s.id })} small />)}
            </DocStage>
            <DocStage n={2} title={t("Give to driver")} hint={started ? t("Given at trip start") : t("Print before the truck leaves")} unlocked={!cancelled} current={load.status === "in_transit"}>
              <DocRow icon={FileText} title={t("Driver trip sheet")} desc={collect > 0 ? t("Drop-off list, phones, {amount} to collect", { amount: money(collect) }) : t("Drop-off list, phones and expense log")} onOpen={() => setDoc({ kind: "trip_sheet" })} disabled={cancelled} highlight={load.status === "in_transit" || notice === "started"} />
              <p className="ps-1 text-[11px] text-(--fp-tx-8ba099)">{t("Also give the driver copy of each bilty (step 1).")}</p>
              <DocRow icon={Wallet} title={t("Expense challan")} desc={load.expenses.length ? t("{count} expenses · {amount} · driver settlement", { count: load.expenses.length, amount: money(expenses) }) : t("Expense voucher with driver settlement lines")} onOpen={() => setDoc({ kind: "expense_challan" })} disabled={cancelled} />
            </DocStage>
            <DocStage n={3} title={t("Trip completed")} hint={finished ? t("Everything linked to this trip") : t("Opens when the load is completed")} unlocked={finished} current={finished}>
              <DocRow icon={FileCheck2} title={t("Trip summary")} desc={t("Delivered, charges, expenses and profit")} onOpen={() => setDoc({ kind: "trip_summary" })} disabled={!finished} highlight={notice === "completed"} />
              {load.invoices.map((inv) => <DocRow key={inv.id} icon={ReceiptText} title={t("Invoice {number}", { number: inv.invoice_number })} desc={`${inv.client_name} · ${money(inv.total_amount)} · ${t(label("invoice", inv.status))}`} onOpen={() => setDoc({ kind: "invoice", id: inv.id })} small />)}
              {finished && !load.invoices.length && <p className="ps-1 text-[11px] text-(--fp-tx-8ba099)">{t("No invoice yet. Make one on the Invoices page.")}</p>}
            </DocStage>
          </div>
        </section>
        {load.notes && <section className="mt-4 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Notes for driver / office")}</p><p className="mt-1 whitespace-pre-wrap text-sm text-(--fp-tx-31584f)">{load.notes}</p></section>}
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-(--fp-tx-9aaea8)"><Clock3 size={12} />{t("Planned departure")}: {when(load.planned_departure_at) ?? "—"}</p>
      </aside>
    </div>
  </div>;
}

function Stat({ icon: Icon, label: text, value, sub, tone }: { icon: typeof Truck; label: string; value: string; sub?: string; tone?: string }) {
  const t = useT();
  return <div className="flex items-center gap-3 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Icon size={18} /></span>
    <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(text)}</p><p className={cn("truncate text-lg font-bold text-(--fp-tx-102d27)", tone)}>{value}</p>{sub && <p className="truncate text-[11px] text-(--fp-tx-91a49f)">{sub}</p>}</div>
  </div>;
}

function DocStage({ n, title, hint, unlocked, current, children }: { n: number; title: string; hint: string; unlocked: boolean; current: boolean; children: React.ReactNode }) {
  const t = useT();
  return <div className={cn("relative rounded-xl", !unlocked && "opacity-60")}>
    <div className="mb-2 flex items-center gap-2.5">
      <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-black", current ? "bg-(--fp-bg-ef6c3b) text-white" : unlocked ? "bg-(--fp-bg-0f5448) text-white" : "bg-(--fp-bg-eef3f1) text-(--fp-tx-9aaea8)")}>{unlocked ? n : <Lock size={11} />}</span>
      <div className="min-w-0"><p className="text-sm font-bold text-(--fp-tx-153d34)">{title}</p><p className="text-[11px] text-(--fp-tx-8ba099)">{hint}</p></div>
      {current && <span className="ms-auto rounded-full bg-(--fp-bg-fff1ea) px-2 py-0.5 text-[10px] font-bold text-(--fp-tx-df5d2d)">{t("Now")}</span>}
    </div>
    <div className="space-y-1.5 border-s-2 border-dashed border-(--fp-ln-e3ece8) ps-4 ms-3">{children}</div>
  </div>;
}

function DocRow({ icon: Icon, title, desc, onOpen, disabled, highlight, small }: { icon: typeof Truck; title: string; desc: string; onOpen: () => void; disabled?: boolean; highlight?: boolean; small?: boolean }) {
  const t = useT();
  return <button type="button" disabled={disabled} onClick={onOpen} className={cn("group flex w-full items-center gap-3 rounded-xl border text-start transition disabled:cursor-not-allowed", small ? "px-3 py-2" : "px-3 py-2.5", highlight ? "border-(--fp-ln-ef6c3b) bg-(--fp-bg-fff8f4) shadow-sm" : "border-(--fp-ln-e6eeeb) bg-surface hover:border-(--fp-ln-9ebdb2) hover:shadow-sm")}>
    <span className={cn("grid shrink-0 place-items-center rounded-lg", small ? "size-7 bg-(--fp-bg-f4f8f6) text-(--fp-tx-54736b)" : "size-9 bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)")}><Icon size={small ? 13 : 16} /></span>
    <span className="min-w-0 flex-1"><span className={cn("block truncate font-bold text-(--fp-tx-153d34)", small ? "text-xs" : "text-sm")}>{title}</span><span className="block truncate text-[11px] text-(--fp-tx-8ba099)">{desc}</span></span>
    {disabled ? <Lock size={14} className="shrink-0 text-(--fp-tx-b3c6c0)" /> : <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-(--fp-tx-0f5448) opacity-70 group-hover:opacity-100"><Printer size={13} />{!small && t("Open")}</span>}
  </button>;
}
