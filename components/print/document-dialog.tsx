"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Printer, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { printNode } from "@/lib/print-node";
import { SectionLoader } from "@/components/ui/app-loader";
import { BILTY_COPIES, BiltySheets, InvoiceSheet, type Bilty, type Invoice } from "./documents";

type Props = { kind: "bilty" | "invoice"; id: string; onClose: () => void };

/** Shows a bilty or invoice on the current page, with "Print / Save as PDF" that prints only the document. */
export function DocumentDialog({ kind, id, onClose }: Props) {
  const [data, setData] = useState<Bilty | Invoice | null>(null);
  const [error, setError] = useState("");
  const [copies, setCopies] = useState<string[]>(BILTY_COPIES.map((c) => c.key));
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      try { setData(await api.get<Bilty | Invoice>(`/api/print/${kind}/${id}`)); }
      catch (e) { setError(e instanceof Error ? e.message : `Could not load the ${kind}`); }
    }, 0);
    return () => clearTimeout(t);
  }, [kind, id]);

  const number = data ? (kind === "bilty" ? (data as Bilty).consignment_number : (data as Invoice).invoice_number) : "";
  const title = kind === "bilty" ? `Bilty ${number}` : `Invoice ${number}`;
  function print() {
    if (!sheetRef.current) return;
    if (kind === "bilty" && !copies.length) return void toast.error("Select at least one copy to print");
    printNode(sheetRef.current, title);
  }

  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/60 backdrop-blur-sm" />
      <Dialog.Content className="fixed inset-x-2 top-[3vh] z-50 mx-auto flex max-h-[94vh] max-w-[900px] flex-col overflow-hidden rounded-[22px] bg-[#e9efec] shadow-2xl outline-none sm:inset-x-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-[#dce8e3] bg-white px-5 py-3.5">
          <div className="min-w-0">
            <Dialog.Title className="truncate text-base font-black text-[#153d34]">{data ? title : kind === "bilty" ? "Bilty" : "Invoice"}</Dialog.Title>
            <Dialog.Description className="text-xs text-[#789088]">{kind === "bilty" ? "Choose copies, then print or save as PDF (A4)" : "Print or save as PDF (A4)"}</Dialog.Description>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {kind === "bilty" && BILTY_COPIES.map((c) => <label key={c.key} className="flex items-center gap-1.5 rounded-lg border border-[#dce8e3] px-2 py-1.5 text-xs font-bold text-[#45665d]">
              <input type="checkbox" checked={copies.includes(c.key)} onChange={() => setCopies((old) => (old.includes(c.key) ? old.filter((k) => k !== c.key) : [...old, c.key]))} className="accent-[#0f5448]" />{c.label}
            </label>)}
            <button disabled={!data} onClick={print} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-black text-white hover:bg-[#0b4239] disabled:opacity-50"><Printer size={16} />Print / Save as PDF</button>
            <Dialog.Close aria-label="Close" className="grid size-10 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] hover:bg-[#f2f7f5]"><X size={18} /></Dialog.Close>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
            : !data ? <SectionLoader message={`Loading ${kind}`} />
            : kind === "bilty" && !copies.length ? <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">Select at least one copy to print.</p>
            : <div ref={sheetRef}>{kind === "bilty" ? <BiltySheets data={data as Bilty} copies={copies} /> : <InvoiceSheet data={data as Invoice} />}</div>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
