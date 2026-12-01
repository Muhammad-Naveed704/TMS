"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api-client";
import { PrintFrame } from "@/components/print/print-frame";
import { InvoiceSheet, PrintLangPicker, type Invoice, type PrintLang } from "@/components/print/documents";
import { useLanguage } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { SectionLoader } from "@/components/ui/app-loader";

/** Standalone invoice page (direct links); inside the app the invoice opens in a dialog instead. */
export default function InvoicePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const { locale, t } = useLanguage();
  // Print language follows the app language until the user picks one.
  const [pickedLang, setPickedLang] = useState<PrintLang | null>(null);
  const lang: PrintLang = pickedLang ?? locale;
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Invoice>(`/api/print/invoice/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : tr("Could not load invoice")); } }, 0); return () => clearTimeout(t); }, [id]);
  return <PrintFrame title={data ? t("Invoice {number}", { number: data.invoice_number }) : t("Invoice")} hint={t("Print or Save as PDF (A4)")} controls={<PrintLangPicker value={lang} onChange={setPickedLang} title={t("Print language")} />}>
    {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      : !data ? <SectionLoader message={t("Loading invoice")} />
      : <InvoiceSheet data={data} lang={lang} />}
  </PrintFrame>;
}
