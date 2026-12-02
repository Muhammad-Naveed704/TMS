"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Download } from "lucide-react";
import { api } from "@/lib/api-client";
import { PrintFrame } from "@/components/print/print-frame";
import { InvoiceSheet, PaidReceiptSheet, PrintLangPicker, type Invoice, type PrintLang } from "@/components/print/documents";
import { useLanguage } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { SectionLoader } from "@/components/ui/app-loader";

/** Standalone invoice page for direct print links. */
export default function InvoicePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"invoice" | "receipt">("invoice");
  const { locale, t } = useLanguage();
  // Print language follows the app language until the user picks one.
  const [pickedLang, setPickedLang] = useState<PrintLang | null>(null);
  const lang: PrintLang = pickedLang ?? locale;
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Invoice>(`/api/print/invoice/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : tr("Could not load invoice")); } }, 0); return () => clearTimeout(t); }, [id]);
  const showingReceipt = Boolean(data?.status === "paid" && view === "receipt");
  return <PrintFrame
    title={data ? showingReceipt ? t("Payment receipt {number}", { number: `RCPT-${data.invoice_number}` }) : t("Invoice {number}", { number: data.invoice_number }) : t("Invoice")}
    hint={t("Print or Save as PDF (A4)")}
    controls={<>
      {data?.status === "paid" && <>
        <div className="inline-flex rounded-lg border border-[#dce8e3] bg-white p-0.5">
          {(["invoice", "receipt"] as const).map((nextView) => <button
            type="button"
            key={nextView}
            aria-pressed={view === nextView}
            onClick={() => setView(nextView)}
            className={`rounded-md px-2.5 py-1 text-xs font-bold ${view === nextView ? "bg-[#e8f5f1] text-[#0f5448]" : "text-[#54736b] hover:bg-[#f2f7f5]"}`}
          >{t(nextView === "invoice" ? "Invoice" : "Payment receipt")}</button>)}
        </div>
        {data.has_payment_receipt && <a href={`/api/crm/invoices/${encodeURIComponent(id)}/receipt`} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#45665d] hover:bg-[#f2f7f5]"><Download size={14} />{t("Download payment proof")}</a>}
      </>}
      <PrintLangPicker value={lang} onChange={setPickedLang} title={t("Print language")} />
    </>}
  >
    {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      : !data ? <SectionLoader message={t("Loading invoice")} />
      : showingReceipt ? <PaidReceiptSheet data={data} lang={lang} /> : <InvoiceSheet data={data} lang={lang} />}
  </PrintFrame>;
}
