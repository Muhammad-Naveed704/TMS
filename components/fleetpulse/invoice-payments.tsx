"use client";

import { useEffect, useState } from "react";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { label } from "@/lib/labels";
import { useT } from "@/components/i18n/language-provider";

export type InvoicePayment = {
  id: string; receipt_number: string; amount: number | string; paid_at: string; method: string | null;
  bank_name: string | null; account_number: string | null; iban: string | null; reference: string | null; notes: string | null;
  proof_file_name: string | null; has_proof: boolean;
};
/** What the server sends back after a payment is removed. */
export type PaymentSummary = { id: string; status: string; total_amount: number | string; amount_paid: number | string; paid_at: string | null };

const money = (value: unknown) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const day = (value: string | null) => (value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value)) : "—");

/** Every instalment received on one invoice, with its proof file and a remove button for mistakes. */
export function InvoicePayments({ invoiceId, total, onChanged }: { invoiceId: string; total: number; onChanged: (summary: PaymentSummary) => void }) {
  const t = useT();
  const [rows, setRows] = useState<InvoicePayment[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<InvoicePayment[]>(`/api/crm/invoices/${encodeURIComponent(invoiceId)}/payments`)
      .then((list) => { if (alive) setRows(list); })
      .catch((error) => { if (alive) { setRows([]); toast.error(error instanceof Error ? error.message : t("Could not load payments")); } });
    return () => { alive = false; };
  }, [invoiceId, t]);

  async function remove(payment: InvoicePayment) {
    const yes = await confirmToast(t("Remove payment {number}?", { number: payment.receipt_number }), {
      description: t("Do this only if the payment was entered by mistake. The invoice will show this money as not received."),
      confirmLabel: t("Yes, remove"), cancelLabel: t("No"), danger: true,
    });
    if (!yes) return;
    setBusyId(payment.id);
    try {
      const summary = await api.delete<PaymentSummary>(`/api/crm/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(payment.id)}`);
      setRows((old) => (old ?? []).filter((row) => row.id !== payment.id));
      toast.success(t("Payment removed"), { description: payment.receipt_number });
      onChanged(summary);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not remove the payment"));
    } finally {
      setBusyId(null);
    }
  }

  const received = (rows ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  return <section className="mt-4 rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f8fbfa) p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-(--fp-tx-153d34)">{t("Payments received")}</h3>
      {rows && <p className="text-xs font-bold text-(--fp-tx-54736b)">{t("{received} of {total} received · {left} left", { received: money(received), total: money(total), left: money(Math.max(0, total - received)) })}</p>}
    </div>
    {!rows ? <p className="mt-3 flex items-center gap-2 text-xs text-(--fp-tx-789088)"><RefreshCw size={13} className="animate-spin" />{t("Loading payments")}</p>
    : !rows.length ? <p className="mt-3 text-xs text-(--fp-tx-789088)">{t("No payment received yet.")}</p>
    : <ul className="mt-3 divide-y divide-(--fp-ln-e3ece8) rounded-lg border border-(--fp-ln-e3ece8) bg-surface">
      {rows.map((row) => <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-[13px]">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-(--fp-tx-153d34)">{row.receipt_number} <span className="font-semibold text-(--fp-tx-789088)">· {day(row.paid_at)}</span></span>
          <span className="block truncate text-xs text-(--fp-tx-789088)">
            {[row.method ? t(label("payMethod", row.method)) : null, row.bank_name, row.reference, row.notes].filter(Boolean).join(" · ") || t("No details")}
          </span>
        </span>
        <span className="font-semibold text-emerald-700 tabular-nums">{money(row.amount)}</span>
        <span className="flex items-center gap-1">
          {row.has_proof && <a href={`/api/crm/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(row.id)}`} title={t("Download payment proof")} aria-label={t("Download payment proof")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-5f7e75) hover:bg-(--fp-bg-e9f5f1) hover:text-(--fp-tx-0f5448)"><Download size={15} /></a>}
          <button type="button" onClick={() => remove(row)} disabled={busyId === row.id} title={t("Remove payment")} aria-label={t("Remove payment")} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-9aa9a5) hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">
            {busyId === row.id ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={15} />}
          </button>
        </span>
      </li>)}
    </ul>}
  </section>;
}
