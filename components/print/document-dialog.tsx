"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Printer, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { printNode } from "@/lib/print-node";
import { SectionLoader } from "@/components/ui/app-loader";
import { useLanguage } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { BILTY_COPIES, BiltySheets, InvoiceSheet, PrintLangPicker, type Bilty, type Invoice, type PrintLang } from "./documents";

type Props = { kind: "bilty" | "invoice"; id: string; onClose: () => void };

/** Shows a bilty or invoice on the current page, with "Print / Save as PDF" that prints only the document. */
export function DocumentDialog({ kind, id, onClose }: Props) {
  const [data, setData] = useState<Bilty | Invoice | null>(null);
  const [error, setError] = useState("");
  const [copies, setCopies] = useState<string[]>(BILTY_COPIES.map((c) => c.key));
  const sheetRef = useRef<HTMLDivElement>(null);
  const { locale, t } = useLanguage();
  // Print language is separate from the app language; until the user picks one it follows the app.
  const [pickedLang, setPickedLang] = useState<PrintLang | null>(null);
  const lang: PrintLang = pickedLang ?? locale;

  useEffect(() => {
    const t = setTimeout(async () => {
      try { setData(await api.get<Bilty | Invoice>(`/api/print/${kind}/${id}`)); }
      catch (e) { setError(e instanceof Error ? e.message : tr(kind === "bilty" ? "Could not load the bilty" : "Could not load the invoice")); }
    }, 0);
    return () => clearTimeout(t);
  }, [kind, id]);

  const number = data ? (kind === "bilty" ? (data as Bilty).consignment_number : (data as Invoice).invoice_number) : "";
  const title = kind === "bilty" ? `Bilty ${number}` : `Invoice ${number}`;
  const shownTitle = t(kind === "bilty" ? "Bilty {number}" : "Invoice {number}", { number });
  function print() {
    if (!sheetRef.current) return;
    if (kind === "bilty" && !copies.length) return void toast.error(t("Select at least one copy to print"));
    printNode(sheetRef.current, title);
  }

  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/60 backdrop-blur-sm" />
      <Dialog.Content className="fixed inset-x-2 top-[3vh] z-50 mx-auto flex max-h-[94vh] max-w-[900px] flex-col overflow-hidden rounded-[22px] bg-[#e9efec] shadow-2xl outline-none sm:inset-x-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-[#dce8e3] bg-white px-5 py-3.5">
          <div className="min-w-0">
            <Dialog.Title className="truncate text-base font-black text-[#153d34]">{data ? shownTitle : t(kind === "bilty" ? "Bilty" : "Invoice")}</Dialog.Title>
            <Dialog.Description className="text-xs text-[#789088]">{t(kind === "bilty" ? "Choose copies, then print or save as PDF (A4)" : "Print or save as PDF (A4)")}</Dialog.Description>
          </div>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <PrintLangPicker value={lang} onChange={setPickedLang} title={t("Print language")} />
            {kind === "bilty" && BILTY_COPIES.map((c) => <label key={c.key} className="flex items-center gap-1.5 rounded-lg border border-[#dce8e3] px-2 py-1.5 text-xs font-bold text-[#45665d]">
              <input type="checkbox" checked={copies.includes(c.key)} onChange={() => setCopies((old) => (old.includes(c.key) ? old.filter((k) => k !== c.key) : [...old, c.key]))} className="accent-[#0f5448]" />{t(c.label)}
            </label>)}
            <button disabled={!data} onClick={print} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-black text-white hover:bg-[#0b4239] disabled:opacity-50"><Printer size={16} />{t("Print / Save as PDF")}</button>
            <Dialog.Close aria-label={t("Close")} className="grid size-10 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] hover:bg-[#f2f7f5]"><X size={18} /></Dialog.Close>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
            : !data ? <SectionLoader message={t(kind === "bilty" ? "Loading bilty" : "Loading invoice")} />
            : kind === "bilty" && !copies.length ? <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">{t("Select at least one copy to print.")}</p>
            : <div ref={sheetRef}>{kind === "bilty" ? <BiltySheets data={data as Bilty} copies={copies} lang={lang} /> : <InvoiceSheet data={data as Invoice} lang={lang} />}</div>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
