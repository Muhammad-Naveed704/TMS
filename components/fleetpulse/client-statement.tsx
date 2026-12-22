"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowLeft, ArrowUpRight, Download, Eye, FileText, Printer, ReceiptText, RefreshCw, Scale, ScrollText, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { SectionLoader } from "@/components/ui/app-loader";
import { DocumentDialog } from "@/components/print/document-dialog";
import { printNode } from "@/lib/print-node";
import { label } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import { readUrlParam, useUrlSync } from "@/lib/url-state";

type Entry = {
  date: string; kind: "invoice" | "payment"; number: string; detail: string; debit: number; credit: number; balance: number; invoice_id: string;
  bilties?: { id: string; number: string }[]; payment_id?: string; has_proof?: boolean;
};
type Unpaid = { id: string; invoice_number: string; issued_on: string; due_on: string; total_amount: number; amount_paid: number; balance: number; days_late: number };
type Statement = {
  customer: {
    id: string; code: string; name: string; contact_name: string | null; phone: string | null; email: string | null;
    opening_balance: number; credit_limit: number; payment_terms_days: number; balance_due: number;
    company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
  };
  from: string; to: string;
  opening_balance: number; billed: number; received: number; closing_balance: number;
  entries: Entry[];
  unpaid_invoices: Unpaid[];
};
/** A document opened from the statement: invoice, its payment receipt, or a bilty. */
type OpenDoc = { kind: "invoice" | "receipt" | "bilty"; id: string } | null;

const money = (value: unknown) => new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(Math.round(Number(value ?? 0)));
const day = (value: string | null | undefined) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T00:00:00`)) : "—");
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Date range for a preset, counted from today. */
function presetRange(preset: string): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  if (preset === "last_month") return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (preset === "last_3_months") return { from: iso(new Date(y, m - 2, 1)), to: iso(now) };
  if (preset === "this_year") return { from: iso(new Date(y, 0, 1)), to: iso(now) };
  if (preset === "all") return { from: "2000-01-01", to: iso(now) };
  return { from: iso(new Date(y, m, 1)), to: iso(now) }; // this month
}

/**
 * Customer statement (khata): opening balance, every invoice and payment with a running balance, closing balance.
 * Every row opens its document (invoice, payment receipt, bilties, uploaded payment proof).
 */
export function ClientStatement({ clientId, clientName, onBack }: { clientId: string; clientName: string; onBack: () => void }) {
  const t = useT();
  const [preset, setPreset] = useState("this_year");
  const [range, setRange] = useState(() => presetRange("this_year"));
  const [data, setData] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(true);
  const [docTab, setDocTab] = useState<"invoices" | "receipts" | "bilties">("invoices");
  // ?doc=invoice:<id> / receipt:<id> / bilty:<id> keeps an open document across a refresh.
  const [doc, setDoc] = useState<OpenDoc>(() => {
    const [kind, id] = (readUrlParam("doc") ?? "").split(":");
    return (kind === "invoice" || kind === "receipt" || kind === "bilty") && id ? { kind, id } : null;
  });
  useUrlSync({ doc: doc ? `${doc.kind}:${doc.id}` : null });
  const sheet = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams(range);
      setData(await api.get<Statement>(`/api/crm/clients/${encodeURIComponent(clientId)}/statement?${params}`));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not load the statement"));
    } finally {
      setLoading(false);
    }
  }, [clientId, range, t]);
  useEffect(() => { const timer = setTimeout(load, 150); return () => clearTimeout(timer); }, [load]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [doc]);

  const docs = useMemo(() => {
    const entries = data?.entries ?? [];
    return {
      invoices: entries.filter((e) => e.kind === "invoice").reverse(),
      receipts: entries.filter((e) => e.kind === "payment").reverse(),
      bilties: entries.flatMap((e) => (e.bilties ?? []).map((b) => ({ ...b, invoice: e.number, date: e.date }))).reverse(),
    };
  }, [data]);

  function pickPreset(value: string) {
    setPreset(value);
    if (value !== "custom") setRange(presetRange(value));
  }
  function print() {
    if (sheet.current && data) printNode(sheet.current, `${t("Statement")} ${data.customer.name}`);
  }
  const proofUrl = (entry: Entry) => `/api/crm/invoices/${encodeURIComponent(entry.invoice_id)}/payments/${encodeURIComponent(entry.payment_id ?? "")}`;

  if (doc) return <DocumentDialog key={`${doc.kind}-${doc.id}`} kind={doc.kind === "bilty" ? "bilty" : "invoice"} id={doc.id} initialView={doc.kind === "receipt" ? "receipt" : doc.kind === "invoice" ? "invoice" : undefined} presentation="page" onClose={() => setDoc(null)} />;

  const detail = (entry: Entry) => {
    const parts = entry.detail.split("|");
    if (entry.kind === "invoice") {
      const count = Number(parts[0] || 0);
      return `${count === 1 ? t("{count} bilty", { count }) : t("{count} bilties", { count })} · ${t("due {date}", { date: day(parts[1]) })}`;
    }
    const [invoice, method, reference] = parts;
    return [t("for {invoice}", { invoice }), method ? t(label("payMethod", method)) : "", reference].filter(Boolean).join(" · ");
  };
  const owes = (value: number) => (value > 0 ? t("to receive") : value < 0 ? t("advance") : "");
  const creditUse = data && Number(data.customer.credit_limit) > 0 ? Math.min(100, Math.round((Number(data.customer.balance_due) / Number(data.customer.credit_limit)) * 100)) : null;
  const overdue = data?.unpaid_invoices.filter((u) => u.days_late > 0) ?? [];
  const iconBtn = "grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-surface text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900";

  return <div className="space-y-5">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={onBack} aria-label={t("Back")} title={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-surface text-slate-600 transition hover:bg-slate-50">
          <ArrowLeft size={17} className="rtl:rotate-180" />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-bold tracking-tight text-slate-900">{t("Statement (khata)")}</h2>
          <p className="mt-0.5 truncate text-sm text-slate-500">{clientName}</p>
        </div>
      </div>
      <button type="button" onClick={print} disabled={!data || loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">
        <Printer size={16} />{t("Print / Save as PDF")}
      </button>
    </header>

    {/* period */}
    <section className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-3 sm:p-4">
      <div className="scrollbar-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 sm:flex-1">
        {([["this_month", "This month"], ["last_month", "Last month"], ["last_3_months", "Last 3 months"], ["this_year", "This year"], ["all", "All time"]] as const).map(([key, text]) => <button key={key} type="button" onClick={() => pickPreset(key)}
          className={cn("inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold transition", preset === key ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300")}>{t(text)}</button>)}
      </div>
      <CustomSelect variant="compact" aria-label={t("Period")} value={preset} onValueChange={pickPreset} options={[{ value: "this_month", label: t("This month") }, { value: "last_month", label: t("Last month") }, { value: "last_3_months", label: t("Last 3 months") }, { value: "this_year", label: t("This year") }, { value: "all", label: t("All time") }, { value: "custom", label: t("Pick dates") }]} containerClassName="sm:hidden" className="h-11 w-full text-sm" />
      <FloatingInput type="date" label={t("From")} value={range.from} max={range.to} onChange={(e) => { setPreset("custom"); setRange({ ...range, from: e.target.value }); }} containerClassName="sm:w-44" />
      <FloatingInput type="date" label={t("To")} value={range.to} min={range.from} onChange={(e) => { setPreset("custom"); setRange({ ...range, to: e.target.value }); }} containerClassName="sm:w-44" />
      <button type="button" onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-11 shrink-0 place-items-center self-end rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50">
        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
      </button>
    </section>

    {!data ? <SectionLoader message={t("Loading statement")} /> : <>
      {/* totals */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { title: "Opening balance", value: data.opening_balance, note: t("on {date}", { date: day(data.from) }), icon: Scale, tone: "bg-slate-100 text-slate-600" },
          { title: "Billed", value: data.billed, note: t("{count} invoices", { count: docs.invoices.length }), icon: ArrowUpRight, tone: "bg-indigo-50 text-indigo-600" },
          { title: "Received", value: data.received, note: t("{count} payments", { count: docs.receipts.length }), icon: ArrowDownLeft, tone: "bg-emerald-50 text-emerald-600" },
          { title: "Closing balance", value: data.closing_balance, note: `${t("on {date}", { date: day(data.to) })} · ${owes(data.closing_balance)}`, icon: Wallet, tone: data.closing_balance > 0 ? "bg-orange-50 text-orange-600" : "bg-emerald-50 text-emerald-600", strong: true },
        ].map((card) => <div key={card.title} className={cn("flex min-w-0 items-center gap-3 rounded-2xl border bg-surface p-4", card.strong ? "border-slate-300 shadow-sm" : "border-slate-200")}>
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", card.tone)}><card.icon size={19} /></span>
          <div className="min-w-0"><p className="truncate text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(card.title)}</p><p className={cn("truncate text-lg font-bold tabular-nums sm:text-2xl", card.strong && card.value > 0 ? "text-orange-600" : "text-slate-900")}>Rs {money(card.value)}</p><p className="truncate text-[11px] text-slate-400">{card.note}</p></div>
        </div>)}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* statement sheet (also what prints) */}
        <div ref={sheet} className={cn("min-w-0 transition-opacity", loading && "opacity-60")}>
          <div className="print-sheet overflow-hidden rounded-2xl border border-slate-200 bg-surface text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,.06)]">
            <div className="h-1.5 bg-(--fp-bg-0f5448)" />
            <div className="p-5 sm:p-7">
              <div className="flex flex-col justify-between gap-4 sm:flex-row">
                <div className="min-w-0">
                  <p className="text-xl font-black uppercase tracking-tight text-(--fp-tx-0f5448)">{data.customer.company_name}</p>
                  {data.customer.company_address && <p className="mt-1 text-xs text-slate-500">{data.customer.company_address}</p>}
                  <p className="text-xs text-slate-500">{[data.customer.company_phone, data.customer.company_email].filter(Boolean).join(" · ")}</p>
                  {(data.customer.company_ntn || data.customer.company_strn) && <p className="text-xs font-semibold text-slate-500">{[data.customer.company_ntn && `NTN: ${data.customer.company_ntn}`, data.customer.company_strn && `STRN: ${data.customer.company_strn}`].filter(Boolean).join(" · ")}</p>}
                </div>
                <div className="sm:text-end">
                  <p className="text-lg font-black uppercase tracking-wide">{t("Customer statement")}</p>
                  <p className="text-xs text-slate-500">{t("{from} to {to}", { from: day(data.from), to: day(data.to) })}</p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">{t("Customer")}</p>
                  <p className="font-bold">{data.customer.name} <span className="font-normal text-slate-500">({data.customer.code})</span></p>
                  {(data.customer.contact_name || data.customer.phone || data.customer.email) && <p className="text-xs text-slate-500">{[data.customer.contact_name, data.customer.phone, data.customer.email].filter(Boolean).join(" · ")}</p>}
                </div>
                <div className="flex gap-5 sm:text-end">
                  <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">{t("Credit days")}</p><p className="font-bold">{data.customer.payment_terms_days}</p></div>
                  <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">{t("Closing balance")}</p><p className={cn("font-bold", data.closing_balance > 0 ? "text-orange-600" : "text-emerald-700")}>Rs {money(data.closing_balance)}</p></div>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[680px] text-start text-[13px]">
                  <thead>
                    <tr className="bg-(--fp-bg-0f5448) text-[11px] font-semibold uppercase tracking-[.06em] text-white">
                      <th className="px-3 py-2.5 text-start">{t("Date")}</th>
                      <th className="px-3 py-2.5 text-start">{t("Details")}</th>
                      <th className="px-3 py-2.5 text-end">{t("Billed")}</th>
                      <th className="px-3 py-2.5 text-end">{t("Received")}</th>
                      <th className="px-3 py-2.5 text-end">{t("Balance")}</th>
                      <th className="w-24 px-3 py-2.5 text-end print:hidden"><span className="sr-only">{t("Documents")}</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {/* Newest first: today's balance on top, the opening balance at the bottom. */}
                    <tr className="bg-slate-50 font-bold">
                      <td className="whitespace-nowrap px-3 py-2.5">{day(data.to)}</td>
                      <td className="px-3 py-2.5">{t("Closing balance")} <span className="text-xs font-semibold text-slate-500">{owes(data.closing_balance)}</span></td>
                      <td className="px-3 py-2.5 text-end">—</td>
                      <td className="px-3 py-2.5 text-end">—</td>
                      <td className={cn("px-3 py-2.5 text-end tabular-nums", data.closing_balance > 0 ? "text-orange-600" : "text-emerald-700")}>{money(data.closing_balance)}</td>
                      <td className="print:hidden" />
                    </tr>
                    {[...data.entries].reverse().map((entry) => {
                      const open = () => setDoc(entry.kind === "invoice" ? { kind: "invoice", id: entry.invoice_id } : { kind: "receipt", id: entry.invoice_id });
                      return <tr key={`${entry.kind}-${entry.number}`} onClick={open} title={t("Open document")} className="group cursor-pointer align-top transition hover:bg-slate-50">
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{day(entry.date)}</td>
                        <td className="px-3 py-2.5">
                          <p className="flex items-center gap-1.5 font-bold">
                            <span className={cn("grid size-5 shrink-0 place-items-center rounded print:hidden", entry.kind === "invoice" ? "bg-indigo-50 text-indigo-600" : "bg-emerald-50 text-emerald-600")}>{entry.kind === "invoice" ? <FileText size={11} /> : <ReceiptText size={11} />}</span>
                            <span className="group-hover:underline">{entry.kind === "invoice" ? t("Invoice {number}", { number: entry.number }) : t("Payment {number}", { number: entry.number })}</span>
                          </p>
                          <p className="text-xs text-slate-500">{detail(entry)}</p>
                          {entry.kind === "invoice" && !!entry.bilties?.length && <div className="mt-1 flex flex-wrap gap-1 print:hidden">{entry.bilties.slice(0, 4).map((b) => <button key={b.id} type="button" onClick={(e) => { e.stopPropagation(); setDoc({ kind: "bilty", id: b.id }); }} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 hover:bg-slate-200">{b.number}</button>)}{entry.bilties.length > 4 && <span className="text-[10px] text-slate-400">+{entry.bilties.length - 4}</span>}</div>}
                        </td>
                        <td className="px-3 py-2.5 text-end tabular-nums">{entry.debit ? money(entry.debit) : "—"}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums text-emerald-700">{entry.credit ? money(entry.credit) : "—"}</td>
                        <td className="px-3 py-2.5 text-end font-bold tabular-nums">{money(entry.balance)}</td>
                        <td className="px-3 py-2 print:hidden">
                          <div onClick={(e) => e.stopPropagation()} className="flex justify-end gap-1">
                            <button type="button" onClick={open} aria-label={t("View")} title={entry.kind === "invoice" ? t("View / print invoice") : t("View / print receipt")} className={iconBtn}><Eye size={14} /></button>
                            {entry.kind === "payment" && entry.has_proof && <a href={proofUrl(entry)} aria-label={t("Download payment proof")} title={t("Download payment proof")} className={iconBtn}><Download size={14} /></a>}
                          </div>
                        </td>
                      </tr>;
                    })}
                    {!data.entries.length && <tr><td colSpan={6} className="px-3 py-10 text-center text-sm text-slate-400">{t("No invoices or payments in these dates.")}</td></tr>}
                    <tr className="bg-slate-50 font-bold">
                      <td className="whitespace-nowrap px-3 py-2.5">{day(data.from)}</td>
                      <td className="px-3 py-2.5">{t("Opening balance")}</td>
                      <td className="px-3 py-2.5 text-end">—</td>
                      <td className="px-3 py-2.5 text-end">—</td>
                      <td className="px-3 py-2.5 text-end tabular-nums">{money(data.opening_balance)}</td>
                      <td className="print:hidden" />
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-(--fp-ln-0f5448) bg-slate-50 font-semibold">
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3">{t("Closing balance")} <span className="text-xs font-semibold text-slate-500">{owes(data.closing_balance)}</span></td>
                      <td className="px-3 py-3 text-end tabular-nums">{money(data.billed)}</td>
                      <td className="px-3 py-3 text-end tabular-nums text-emerald-700">{money(data.received)}</td>
                      <td className="px-3 py-3 text-end text-base font-black tabular-nums">{money(data.closing_balance)}</td>
                      <td className="print:hidden" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              <h3 className="mt-7 text-[11px] font-bold uppercase tracking-[.14em] text-slate-500">{t("Unpaid invoices today")}</h3>
              {data.unpaid_invoices.length ? <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[600px] text-start text-[13px]">
                  <thead><tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-[.06em] text-slate-400"><th className="px-3 py-2 text-start">{t("Invoice")}</th><th className="px-3 py-2 text-start">{t("Due")}</th><th className="px-3 py-2 text-end">{t("Total")}</th><th className="px-3 py-2 text-end">{t("Received")}</th><th className="px-3 py-2 text-end">{t("Left to pay")}</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.unpaid_invoices.map((row) => <tr key={row.id} onClick={() => setDoc({ kind: "invoice", id: row.id })} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-3 py-2 font-bold">{row.invoice_number}</td>
                      <td className="px-3 py-2">{day(row.due_on)}{row.days_late > 0 && <span className="ms-1.5 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">{t("{count} days late", { count: row.days_late })}</span>}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{money(row.total_amount)}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{money(row.amount_paid)}</td>
                      <td className="px-3 py-2 text-end font-bold tabular-nums">{money(row.balance)}</td>
                    </tr>)}
                  </tbody>
                </table>
              </div> : <p className="mt-2 text-sm text-slate-500">{t("Nothing unpaid. All invoices are paid.")}</p>}

              <p className="mt-6 border-t border-slate-200 pt-3 text-[11px] text-slate-400">
                {t("Amounts in PKR. The opening balance includes old unpaid money entered on the customer. Computer-made statement by {company}.", { company: data.customer.company_name })}
              </p>
            </div>
          </div>
        </div>

        {/* side: credit + all documents */}
        <aside className="min-w-0 space-y-5 xl:sticky xl:top-24 xl:flex xl:max-h-[calc(100vh-7.5rem)] xl:flex-col xl:gap-4 xl:space-y-0 xl:self-start">
          <section className="shrink-0 rounded-2xl border border-slate-200 bg-surface p-5">
            <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Balance due now")}</p>
            <p className={cn("mt-1 text-3xl font-bold tracking-tight", Number(data.customer.balance_due) > 0 ? "text-orange-600" : "text-emerald-700")}>Rs {money(data.customer.balance_due)}</p>
            {creditUse !== null && <>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", creditUse >= 100 ? "bg-rose-500" : creditUse >= 80 ? "bg-amber-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${creditUse}%` }} /></div>
              <p className="mt-1.5 text-xs text-slate-500">{t("{pct}% of credit limit Rs {limit}", { pct: creditUse, limit: money(data.customer.credit_limit) })}</p>
            </>}
            {overdue.length > 0 && <p className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertTriangle size={14} />{t("{count} invoices are late · Rs {amount}", { count: overdue.length, amount: money(overdue.reduce((s, u) => s + Number(u.balance), 0)) })}</p>}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface xl:flex xl:min-h-0 xl:flex-1 xl:flex-col">
            <div className="border-b border-slate-100 px-5 py-3.5"><p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Documents")}</p><p className="text-xs text-slate-400">{t("Everything for this customer in the selected dates.")}</p></div>
            <div className="flex gap-1 border-b border-slate-100 p-2">
              {([["invoices", FileText, docs.invoices.length], ["receipts", ReceiptText, docs.receipts.length], ["bilties", ScrollText, docs.bilties.length]] as const).map(([key, Icon, count]) => <button key={key} type="button" onClick={() => setDocTab(key)}
                className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition", docTab === key ? "bg-ink-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <Icon size={13} />{t(key === "invoices" ? "Invoices" : key === "receipts" ? "Receipts" : "Bilties")}<span className={cn("rounded-full px-1.5 text-[10px]", docTab === key ? "bg-white/20" : "bg-slate-100")}>{count}</span></button>)}
            </div>
            <ul className="scrollbar-thin max-h-[440px] min-h-[120px] divide-y divide-slate-100 overflow-y-auto xl:max-h-none xl:flex-1">
              {docTab === "invoices" && docs.invoices.map((e) => <li key={e.number} className="flex items-center gap-3 px-4 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><FileText size={14} /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{e.number}</p><p className="text-[11px] text-slate-500">{day(e.date)} · Rs {money(e.debit)}</p></div>
                <button type="button" onClick={() => setDoc({ kind: "invoice", id: e.invoice_id })} aria-label={t("View")} title={t("View / print invoice")} className={iconBtn}><Eye size={14} /></button>
              </li>)}
              {docTab === "receipts" && docs.receipts.map((e) => <li key={e.number} className="flex items-center gap-3 px-4 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><ReceiptText size={14} /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{e.number}</p><p className="text-[11px] text-slate-500">{day(e.date)} · Rs {money(e.credit)}</p></div>
                <button type="button" onClick={() => setDoc({ kind: "receipt", id: e.invoice_id })} aria-label={t("View")} title={t("View / print receipt")} className={iconBtn}><Eye size={14} /></button>
                {e.has_proof && <a href={proofUrl(e)} aria-label={t("Download payment proof")} title={t("Download payment proof")} className={iconBtn}><Download size={14} /></a>}
              </li>)}
              {docTab === "bilties" && docs.bilties.map((b) => <li key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><ScrollText size={14} /></span>
                <div className="min-w-0 flex-1"><p className="truncate font-mono text-sm font-semibold text-slate-900">{b.number}</p><p className="text-[11px] text-slate-500">{t("on {invoice}", { invoice: b.invoice })} · {day(b.date)}</p></div>
                <button type="button" onClick={() => setDoc({ kind: "bilty", id: b.id })} aria-label={t("View")} title={t("View / print bilty")} className={iconBtn}><Eye size={14} /></button>
              </li>)}
              {((docTab === "invoices" && !docs.invoices.length) || (docTab === "receipts" && !docs.receipts.length) || (docTab === "bilties" && !docs.bilties.length)) && <li className="px-4 py-8 text-center text-xs text-slate-400">{t("Nothing in these dates.")}</li>}
            </ul>
            <p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-400">{t("Open a document, then use Print / Save as PDF to download it.")}</p>
          </section>
        </aside>
      </div>
    </>}
  </div>;
}
