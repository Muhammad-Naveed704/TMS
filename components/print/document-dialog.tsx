"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, Download, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { printNode } from "@/lib/print-node";
import { SectionLoader } from "@/components/ui/app-loader";
import { useLanguage } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { readUrlParam, setUrlParams } from "@/lib/url-state";
import { BILTY_COPIES, BiltySheets, InvoiceSheet, PaidReceiptSheet, PrintLangPicker, type Bilty, type Invoice, type PrintLang } from "./documents";

type Props = { kind: "bilty" | "invoice"; id: string; onClose: () => void; presentation?: "modal" | "page"; /** open an invoice on its payment receipt (e.g. from a payment row) */ initialView?: "invoice" | "receipt" };

/** Shows a bilty or invoice on the current page, with "Print / Save as PDF" that prints only the document. */
export function DocumentDialog({ kind, id, onClose, presentation = "modal", initialView }: Props) {
  // Read once when the viewer opens (before any effect can change the URL).
  const [remembered] = useState(() => readUrlParam("receipt"));
  const [data, setData] = useState<Bilty | Invoice | null>(null);
  const [error, setError] = useState("");
  const [copies, setCopies] = useState<string[]>(BILTY_COPIES.map((c) => c.key));
  const [invoiceView, setInvoiceView] = useState<"invoice" | "receipt">("invoice");
  const sheetRef = useRef<HTMLDivElement>(null);
  const { locale, t } = useLanguage();
  // Print language is separate from the app language; until the user picks one it follows the app.
  const [pickedLang, setPickedLang] = useState<PrintLang | null>(null);
  const lang: PrintLang = pickedLang ?? locale;

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const document = await api.get<Bilty | Invoice>(`/api/print/${kind}/${id}`);
        setData(document);
        // After a refresh keep the view the user had open (?receipt=1 / ?receipt=0); otherwise paid invoices open on the receipt.
        setInvoiceView(kind === "invoice" && (remembered === "1" || (remembered === null && (initialView ? initialView === "receipt" : (document as Invoice).status === "paid"))) ? "receipt" : "invoice");
      }
      catch (e) { setError(e instanceof Error ? e.message : tr(kind === "bilty" ? "Could not load the bilty" : "Could not load the invoice")); }
    }, 0);
    return () => clearTimeout(t);
  }, [kind, id, remembered, initialView]);
  // Remember Invoice / Payment receipt in the URL while open, so a refresh shows the same one.
  useEffect(() => {
    if (kind !== "invoice" || !data) return;
    setUrlParams({ receipt: invoiceView === "receipt" ? "1" : "0" });
    return () => setUrlParams({ receipt: null });
  }, [kind, data, invoiceView]);

  const number = data ? (kind === "bilty" ? (data as Bilty).consignment_number : (data as Invoice).invoice_number) : "";
  // A receipt exists as soon as any money is received (full or part payment).
  const hasReceipt = kind === "invoice" && Boolean(data) && Number((data as Invoice).amount_paid ?? ((data as Invoice).status === "paid" ? 1 : 0)) > 0;
  const showingReceipt = hasReceipt && invoiceView === "receipt";
  const title = kind === "bilty" ? `Bilty ${number}` : showingReceipt ? `Payment receipt RCPT-${number}` : `Invoice ${number}`;
  const shownTitle = t(kind === "bilty" ? "Bilty {number}" : "Invoice {number}", { number });
  function print() {
    if (!sheetRef.current) return;
    if (kind === "bilty" && !copies.length) return void toast.error(t("Select at least one copy to print"));
    printNode(sheetRef.current, title);
  }

  const heading = !data
    ? t(kind === "bilty" ? "Bilty" : "Invoice")
    : showingReceipt
      ? t("Payment receipt {number}", { number: `RCPT-${number}` })
      : shownTitle;
  const hint = kind === "bilty"
    ? t("Choose copies, then print or save as PDF (A4)")
    : showingReceipt ? t("Print or save the payment receipt (A4)") : t("Print or save as PDF (A4)");
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-[#dce8e3] bg-white px-4 py-3 sm:px-5">
      {/* On a full page the Back button sits before the title, like the other pages. */}
      {presentation === "page" && <button
        type="button"
        aria-label={t("Back")}
        title={t("Back")}
        onClick={onClose}
        className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]"
      >
        <ArrowLeft size={17} className="rtl:rotate-180" />
      </button>}
      <div className="min-w-0 flex-1">
        {presentation === "page"
          ? <h2 className="truncate text-sm font-semibold text-[#153d34]">{heading}</h2>
          : <Dialog.Title className="truncate text-sm font-semibold text-[#153d34]">{heading}</Dialog.Title>}
        {presentation === "page"
          ? <p className="text-[11px] text-[#789088]">{hint}</p>
          : <Dialog.Description className="text-[11px] text-[#789088]">{hint}</Dialog.Description>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <PrintLangPicker value={lang} onChange={setPickedLang} title={t("Print language")} />
        {kind === "bilty" && BILTY_COPIES.map((copy) => (
          <label key={copy.key} className="flex min-h-8 items-center gap-1 rounded-lg border border-[#dce8e3] px-2 text-[11px] font-bold text-[#45665d]">
            <input
              type="checkbox"
              checked={copies.includes(copy.key)}
              onChange={() => setCopies((old) => (old.includes(copy.key) ? old.filter((key) => key !== copy.key) : [...old, copy.key]))}
              className="accent-[#0f5448]"
            />
            {t(copy.label)}
          </label>
        ))}
        {hasReceipt && <>
          <div className="inline-flex rounded-lg border border-[#dce8e3] bg-white p-0.5">
            {(["invoice", "receipt"] as const).map((view) => (
              <button
                type="button"
                key={view}
                aria-pressed={invoiceView === view}
                onClick={() => setInvoiceView(view)}
                className={`rounded-md px-2.5 py-1 text-xs font-bold ${invoiceView === view ? "bg-[#e8f5f1] text-[#0f5448]" : "text-[#54736b] hover:bg-[#f2f7f5]"}`}
              >
                {t(view === "invoice" ? "Invoice" : "Payment receipt")}
              </button>
            ))}
          </div>
          {(data as Invoice).has_payment_receipt && <a
            href={`/api/crm/invoices/${encodeURIComponent(id)}/receipt`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#45665d] hover:bg-[#f2f7f5]"
          >
            <Download size={14} />{t("Download payment proof")}
          </a>}
        </>}
        <button
          disabled={!data}
          onClick={print}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0f5448] px-3 text-xs font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-50"
        >
          <Printer size={14} />{t("Print / Save as PDF")}
        </button>
        {presentation !== "page" && <button
          type="button"
          aria-label={t("Close")}
          onClick={onClose}
          className="grid size-9 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] hover:bg-[#f2f7f5]"
        >
          <X size={16} />
        </button>}
      </div>
    </div>
  );
  const preview = error
    ? <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</p>
    : !data
      ? <SectionLoader message={t(kind === "bilty" ? "Loading bilty" : "Loading invoice")} />
      : kind === "bilty" && !copies.length
        ? <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">{t("Select at least one copy to print.")}</p>
        : <div ref={sheetRef} className="mx-auto w-full max-w-[860px]">{kind === "bilty" ? <BiltySheets data={data as Bilty} copies={copies} lang={lang} /> : showingReceipt ? <PaidReceiptSheet data={data as Invoice} lang={lang} /> : <InvoiceSheet data={data as Invoice} lang={lang} />}</div>;

  if (presentation === "page") {
    return (
      <section className="overflow-hidden rounded-[22px] border border-[#dce8e3] bg-[#e9efec]">
        {toolbar}
        <div className="p-3 sm:p-5">{preview}</div>
      </section>
    );
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/60 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-x-2 top-[3vh] z-50 mx-auto flex max-h-[94vh] max-w-[900px] flex-col overflow-hidden rounded-[22px] bg-[#e9efec] shadow-2xl outline-none sm:inset-x-6">
          {toolbar}
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">{preview}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
