"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpenText, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Card } from "@/components/ui/primitives";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { SectionLoader } from "@/components/ui/app-loader";
import { printNode } from "@/lib/print-node";
import { label } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";

type Entry = { date: string; kind: "invoice" | "payment"; number: string; detail: string; debit: number; credit: number; balance: number; invoice_id: string };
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

/** Customer statement (khata): opening balance, every invoice and payment with a running balance, closing balance. */
export function ClientStatement({ clientId, clientName, onBack }: { clientId: string; clientName: string; onBack: () => void }) {
  const t = useT();
  const [preset, setPreset] = useState("this_year");
  const [range, setRange] = useState(() => presetRange("this_year"));
  const [data, setData] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(true);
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
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);

  function pickPreset(value: string) {
    setPreset(value);
    if (value !== "custom") setRange(presetRange(value));
  }
  function print() {
    if (sheet.current && data) printNode(sheet.current, `${t("Statement")} ${data.customer.name}`);
  }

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

  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label={t("Back")} title={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]">
          <ArrowLeft size={17} className="rtl:rotate-180" />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-bold tracking-[-.035em] text-[#102d27]">{t("Statement (khata)")}</h2>
          <p className="mt-1 truncate text-sm text-[#789088]">{clientName}</p>
        </div>
      </div>
      <button type="button" onClick={print} disabled={!data || loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-50">
        <Printer size={16} />{t("Print / Save as PDF")}
      </button>
    </header>

    <Card className="border-[#dce8e3] p-3 sm:p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
        <CustomSelect
          variant="compact"
          aria-label={t("Period")}
          value={preset}
          onValueChange={pickPreset}
          options={[
            { value: "this_month", label: t("This month") },
            { value: "last_month", label: t("Last month") },
            { value: "last_3_months", label: t("Last 3 months") },
            { value: "this_year", label: t("This year") },
            { value: "all", label: t("All time") },
            { value: "custom", label: t("Pick dates") },
          ]}
          containerClassName="sm:w-52"
          className="h-11 w-full text-sm"
        />
        <FloatingInput type="date" label={t("From")} value={range.from} max={range.to} onChange={(e) => { setPreset("custom"); setRange({ ...range, from: e.target.value }); }} containerClassName="sm:w-48" />
        <FloatingInput type="date" label={t("To")} value={range.to} min={range.from} onChange={(e) => { setPreset("custom"); setRange({ ...range, to: e.target.value }); }} containerClassName="sm:w-48" />
        <button type="button" onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-11 shrink-0 place-items-center self-end rounded-xl border border-[#dce8e3] text-[#54736b] transition hover:bg-[#f2f7f5]">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </div>
    </Card>

    {!data ? <SectionLoader message={t("Loading statement")} /> : <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          { title: "Opening balance", value: data.opening_balance, note: t("on {date}", { date: day(data.from) }) },
          { title: "Billed", value: data.billed, note: t("{count} invoices", { count: data.entries.filter((e) => e.kind === "invoice").length }) },
          { title: "Received", value: data.received, note: t("{count} payments", { count: data.entries.filter((e) => e.kind === "payment").length }) },
          { title: "Closing balance", value: data.closing_balance, note: t("on {date}", { date: day(data.to) }), strong: true },
        ].map((card) => <div key={card.title} className={cn("min-w-0 rounded-[20px] border bg-white p-3 sm:p-4", card.strong ? "border-[#0f5448]/30" : "border-[#dce8e3]")}>
          <p className="truncate text-xs font-bold text-[#789088]">{t(card.title)}</p>
          <p className={cn("mt-1 truncate text-lg font-bold tabular-nums sm:text-2xl", card.strong && card.value > 0 ? "text-[#df5d2d]" : "text-[#153d34]")}>Rs {money(card.value)}</p>
          <p className="mt-0.5 truncate text-[11px] text-[#91a49f]">{card.note}</p>
        </div>)}
      </div>

      {/* The printable statement: also what is shown on screen. */}
      <div ref={sheet} className={cn("transition-opacity", loading && "opacity-60")}>
        <div className="print-sheet mx-auto w-full max-w-5xl rounded-[20px] border border-[#dce8e3] bg-white p-5 text-[#153d34] sm:p-8">
          <div className="flex flex-col justify-between gap-4 border-b-2 border-[#0f5448] pb-4 sm:flex-row">
            <div className="min-w-0">
              <p className="text-xl font-bold text-[#0f5448]">{data.customer.company_name}</p>
              {data.customer.company_address && <p className="mt-1 text-xs text-[#54736b]">{data.customer.company_address}</p>}
              <p className="text-xs text-[#54736b]">{[data.customer.company_phone, data.customer.company_email].filter(Boolean).join(" · ")}</p>
              {(data.customer.company_ntn || data.customer.company_strn) && <p className="text-xs font-semibold text-[#54736b]">{[data.customer.company_ntn && `NTN: ${data.customer.company_ntn}`, data.customer.company_strn && `STRN: ${data.customer.company_strn}`].filter(Boolean).join(" · ")}</p>}
            </div>
            <div className="sm:text-end">
              <p className="text-lg font-semibold uppercase tracking-wide">{t("Customer statement")}</p>
              <p className="text-xs text-[#54736b]">{t("{from} to {to}", { from: day(data.from), to: day(data.to) })}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
            <p><span className="text-[#789088]">{t("Customer")}: </span><b>{data.customer.name}</b> <span className="text-[#789088]">({data.customer.code})</span></p>
            <p className="sm:text-end"><span className="text-[#789088]">{t("Credit days")}: </span><b>{data.customer.payment_terms_days}</b></p>
            {(data.customer.contact_name || data.customer.phone) && <p className="text-xs text-[#54736b]">{[data.customer.contact_name, data.customer.phone, data.customer.email].filter(Boolean).join(" · ")}</p>}
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] table-fixed text-start text-[13px]">
              <colgroup>
                <col className="w-[13%]" />
                <col className="w-[39%]" />
                <col className="w-[16%]" />
                <col className="w-[16%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#0f5448] text-[11px] font-semibold uppercase tracking-[.06em] text-white">
                  <th className="px-3 py-2.5 text-start">{t("Date")}</th>
                  <th className="px-3 py-2.5 text-start">{t("Details")}</th>
                  <th className="px-3 py-2.5 text-start">{t("Billed")}</th>
                  <th className="px-3 py-2.5 text-start">{t("Received")}</th>
                  <th className="px-3 py-2.5 text-start">{t("Balance")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                <tr className="bg-[#f7faf9] font-bold">
                  <td className="px-3 py-2.5 whitespace-nowrap">{day(data.from)}</td>
                  <td className="px-3 py-2.5">{t("Opening balance")}</td>
                  <td className="px-3 py-2.5">—</td>
                  <td className="px-3 py-2.5">—</td>
                  <td className="px-3 py-2.5 tabular-nums">{money(data.opening_balance)}</td>
                </tr>
                {data.entries.map((entry) => <tr key={`${entry.kind}-${entry.number}`} className="align-top">
                  <td className="px-3 py-2.5 whitespace-nowrap">{day(entry.date)}</td>
                  <td className="px-3 py-2.5">
                    <p className="font-bold">{entry.kind === "invoice" ? t("Invoice {number}", { number: entry.number }) : t("Payment {number}", { number: entry.number })}</p>
                    <p className="text-xs text-[#789088]">{detail(entry)}</p>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{entry.debit ? money(entry.debit) : "—"}</td>
                  <td className="px-3 py-2.5 tabular-nums text-emerald-700">{entry.credit ? money(entry.credit) : "—"}</td>
                  <td className="px-3 py-2.5 font-bold tabular-nums">{money(entry.balance)}</td>
                </tr>)}
                {!data.entries.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-sm text-[#91a49f]">{t("No invoices or payments in these dates.")}</td></tr>}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#0f5448] font-semibold">
                  <td className="px-3 py-3" />
                  <td className="px-3 py-3">{t("Closing balance")} <span className="text-xs font-semibold text-[#789088]">{owes(data.closing_balance)}</span></td>
                  <td className="px-3 py-3 tabular-nums">{money(data.billed)}</td>
                  <td className="px-3 py-3 tabular-nums text-emerald-700">{money(data.received)}</td>
                  <td className="px-3 py-3 tabular-nums">{money(data.closing_balance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <h3 className="mt-7 flex items-center gap-2 text-sm font-semibold"><BookOpenText size={15} className="text-[#9fb2ac]" />{t("Unpaid invoices today")}</h3>
          {data.unpaid_invoices.length ? <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[640px] table-fixed text-start text-[13px]">
              <thead>
                <tr className="border-b border-[#dce8e3] text-[11px] font-semibold uppercase tracking-[.06em] text-[#89a099]">
                  <th className="px-3 py-2 text-start">{t("Invoice")}</th>
                  <th className="px-3 py-2 text-start">{t("Due")}</th>
                  <th className="px-3 py-2 text-start">{t("Total")}</th>
                  <th className="px-3 py-2 text-start">{t("Received")}</th>
                  <th className="px-3 py-2 text-start">{t("Left to pay")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {data.unpaid_invoices.map((row) => <tr key={row.id}>
                  <td className="px-3 py-2 font-bold">{row.invoice_number}</td>
                  <td className="px-3 py-2">{day(row.due_on)}{row.days_late > 0 && <span className="ms-1 text-xs font-bold text-rose-600">({t("{count} days late", { count: row.days_late })})</span>}</td>
                  <td className="px-3 py-2 tabular-nums">{money(row.total_amount)}</td>
                  <td className="px-3 py-2 tabular-nums">{money(row.amount_paid)}</td>
                  <td className="px-3 py-2 font-bold tabular-nums">{money(row.balance)}</td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p className="mt-2 text-sm text-[#789088]">{t("Nothing unpaid. All invoices are paid.")}</p>}

          <p className="mt-6 border-t border-[#dce8e3] pt-3 text-[11px] text-[#789088]">
            {t("Amounts in PKR. The opening balance includes old unpaid money entered on the customer. Computer-made statement by {company}.", { company: data.customer.company_name })}
          </p>
        </div>
      </div>
    </>}
  </div>;
}
