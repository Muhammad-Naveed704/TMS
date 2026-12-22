"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, FileText, Link2Off, Printer, ReceiptText, ShieldCheck, Truck } from "lucide-react";
import { printNode } from "@/lib/print-node";
import { useLanguage } from "@/components/i18n/language-provider";
import { BILTY_COPIES, BiltySheets, InvoiceSheet, PaidReceiptSheet, PrintLangPicker, type Bilty, type Invoice, type PrintLang } from "@/components/print/documents";
import { cn } from "@/lib/utils";

type PublicBilty = Bilty & { id: string };
type PublicInvoice = Invoice & { id: string };
export type PublicBundle = {
  focus: { type: "bilty" | "invoice"; id: string };
  /** Document types the company shares online. */
  kinds: ("bilty" | "invoice" | "receipt")[];
  company: { name: string; address: string | null; phone: string | null; email: string | null } | null;
  bilties: PublicBilty[]; invoices: PublicInvoice[];
};
type Doc = { key: string; kind: "bilty" | "invoice" | "receipt"; number: string; title: string; sub: string; status?: string; data: PublicBilty | PublicInvoice };

const rs = (value: unknown) => `Rs ${new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(Number(value ?? 0))}`;
const hasReceipt = (invoice: Invoice) => Number(invoice.amount_paid ?? (invoice.status === "paid" ? invoice.total_amount : 0)) > 0;
const KIND = {
  bilty: { icon: Truck, tone: "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)", group: "Bilties" },
  invoice: { icon: FileText, tone: "bg-indigo-50 text-indigo-700", group: "Invoices" },
  receipt: { icon: ReceiptText, tone: "bg-emerald-50 text-emerald-700", group: "Payment receipts" },
} as const;
const STATUS_TONE: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-700", delivered: "bg-emerald-50 text-emerald-700", partial: "bg-amber-50 text-amber-700",
  overdue: "bg-rose-50 text-rose-700", sent: "bg-sky-50 text-sky-700", in_transit: "bg-sky-50 text-sky-700", cancelled: "bg-slate-100 text-slate-500", void: "bg-slate-100 text-slate-500",
};

/** Scales an A4 sheet down to fit a phone screen (prints at full size). */
function FitWidth({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null); const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ scale: 1, height: 0 });
  useEffect(() => {
    const o = outer.current; const i = inner.current; if (!o || !i) return;
    const update = () => { const scale = Math.min(1, o.clientWidth / 860); setBox({ scale, height: i.scrollHeight * scale }); };
    const observer = new ResizeObserver(update); observer.observe(o); observer.observe(i); update();
    return () => observer.disconnect();
  }, []);
  return <div ref={outer} className="w-full overflow-hidden" style={{ height: box.height || undefined }}>
    <div ref={inner} className="w-[860px] origin-top-left" style={{ transform: `scale(${box.scale})` }}>{children}</div>
  </div>;
}

export function PublicDocuments({ data, initialView }: { data: PublicBundle; initialView?: string }) {
  const { locale, t } = useLanguage();
  const [pickedLang, setPickedLang] = useState<PrintLang | null>(null);
  const lang: PrintLang = pickedLang ?? locale;
  const [copy, setCopy] = useState<string>(BILTY_COPIES[0].key);
  const sheetRef = useRef<HTMLDivElement>(null);

  const docs = useMemo<Doc[]>(() => [
    ...data.bilties.map((b) => ({ key: `bilty:${b.id}`, kind: "bilty" as const, number: b.consignment_number, title: t("Bilty {number}", { number: b.consignment_number }), sub: `${b.origin_city} → ${b.destination_city} · ${rs(b.freight_amount)}`, status: b.status, data: b })),
    ...data.invoices.filter(() => data.kinds.includes("invoice")).map((i) => ({ key: `invoice:${i.id}`, kind: "invoice" as const, number: i.invoice_number, title: t("Invoice {number}", { number: i.invoice_number }), sub: `${rs(i.total_amount)} · ${t("{count} bilties", { count: i.items?.length ?? 0 })}`, status: i.status, data: i })),
    ...data.invoices.filter((i) => data.kinds.includes("receipt") && hasReceipt(i)).map((i) => ({ key: `receipt:${i.id}`, kind: "receipt" as const, number: `RCPT-${i.invoice_number}`, title: t("Payment receipt {number}", { number: `RCPT-${i.invoice_number}` }), sub: `${t("Received")} ${rs(i.amount_paid ?? i.total_amount)}${Number(i.balance ?? 0) > 0 ? ` · ${t("Left")} ${rs(i.balance)}` : ""}`, status: Number(i.balance ?? 0) > 0 ? "partial" : "paid", data: i })),
  ], [data, t]);
  const has = (key: string) => docs.some((d) => d.key === key);
  // Open what was scanned; an invoice link opens its receipt when asked for (or when invoices are not shared).
  const scannedKey = data.focus.type === "bilty" ? `bilty:${data.focus.id}`
    : (initialView === "receipt" || !has(`invoice:${data.focus.id}`)) && has(`receipt:${data.focus.id}`) ? `receipt:${data.focus.id}` : `invoice:${data.focus.id}`;
  const [selected, setSelected] = useState(scannedKey);
  const doc = docs.find((d) => d.key === selected) ?? docs[0];
  const company = data.company?.name ?? "";

  function print() { if (sheetRef.current && doc) printNode(sheetRef.current, doc.title); }
  function choose(key: string) { setSelected(key); if (window.innerWidth < 1024) document.getElementById("document-view")?.scrollIntoView({ behavior: "smooth", block: "start" }); }

  return <div className="min-h-screen bg-(--fp-bg-eef3f1)">
    {/* header */}
    <header className="bg-gradient-to-r from-(--fp-bg-0b3d34) via-(--fp-bg-0f5448) to-(--fp-bg-147a66) text-white">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-4 px-4 py-5 sm:px-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25"><Truck size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-black uppercase tracking-wide">{company}</p>
          <p className="truncate text-xs text-white/75">{[data.company?.address, data.company?.phone, data.company?.email].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/25"><ShieldCheck size={14} />{t("Verified documents")}</span>
      </div>
    </header>

    <div className="mx-auto grid max-w-[1280px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* document list */}
      <aside className="space-y-4 lg:sticky lg:top-5 lg:self-start">
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <BadgeCheck size={20} className="mt-0.5 shrink-0 text-emerald-700" />
          <p className="text-xs leading-relaxed text-emerald-900">{t("These documents come directly from the {company} records. They show the latest status.", { company })}</p>
        </div>
        {(["bilty", "invoice", "receipt"] as const).map((kind) => {
          const list = docs.filter((d) => d.kind === kind); if (!list.length) return null;
          const Icon = KIND[kind].icon;
          return <section key={kind} className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-2">
            <p className="flex items-center justify-between px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[.12em] text-(--fp-tx-789088)">{t(KIND[kind].group)}<span className="rounded-full bg-(--fp-bg-f2f7f5) px-2 py-0.5 text-[10px] text-(--fp-tx-54736b)">{list.length}</span></p>
            <ul className="space-y-1">{list.map((d) => <li key={d.key}>
              <button type="button" onClick={() => choose(d.key)} aria-current={d.key === doc?.key}
                className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-start transition", d.key === doc?.key ? "bg-(--fp-bg-edf7f4) ring-1 ring-(--fp-ln-bfe0d6)" : "hover:bg-(--fp-bg-f6faf8)")}>
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", KIND[kind].tone)}><Icon size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5"><span className="truncate font-mono text-[13px] font-bold text-(--fp-tx-102d27)">{d.number}</span>{d.key === scannedKey && <span className="shrink-0 rounded bg-(--fp-bg-ef6c3b) px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-white">{t("Scanned")}</span>}</span>
                  <span className="block truncate text-[11px] text-(--fp-tx-789088)" dir="ltr">{d.sub}</span>
                </span>
                {d.status && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize", STATUS_TONE[d.status] ?? "bg-slate-100 text-slate-600")}>{t(d.status.replace(/_/g, " "))}</span>}
              </button>
            </li>)}</ul>
          </section>;
        })}
      </aside>

      {/* selected document */}
      <main id="document-view" className="min-w-0 scroll-mt-4 space-y-3">
        {!doc && <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-10 text-center text-sm text-(--fp-tx-54736b)">{t("No documents to show yet.")}</div>}
        {doc && <>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-3">
            <p className="min-w-0 flex-1 truncate px-1 text-sm font-bold text-(--fp-tx-102d27)">{doc.title}</p>
            {doc.kind === "bilty" && <div className="inline-flex rounded-lg border border-(--fp-ln-dce8e3) p-0.5">{BILTY_COPIES.map((c) => <button key={c.key} type="button" onClick={() => setCopy(c.key)} aria-pressed={copy === c.key} className={cn("rounded-md px-2.5 py-1 text-xs font-bold", copy === c.key ? "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)" : "text-(--fp-tx-54736b) hover:bg-(--fp-bg-f2f7f5)")}>{t(c.label)}</button>)}</div>}
            <PrintLangPicker value={lang} onChange={setPickedLang} title={t("Print language")} />
            <button type="button" onClick={print} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-bold text-white hover:bg-(--fp-bg-0b4239)"><Printer size={16} />{t("Print / Save as PDF")}</button>
          </div>
          <FitWidth>
            <div ref={sheetRef} key={doc.key}>
              {doc.kind === "bilty" ? <BiltySheets data={doc.data as Bilty} copies={[copy]} lang={lang} />
                : doc.kind === "receipt" ? <PaidReceiptSheet data={doc.data as Invoice} lang={lang} />
                : <InvoiceSheet data={doc.data as Invoice} lang={lang} />}
            </div>
          </FitWidth>
        </>}
      </main>
    </div>
    <footer className="pb-8 text-center text-[11px] text-(--fp-tx-91a49f)">{t("Shared by {company} · FleetPulse TMS", { company })}</footer>
  </div>;
}

export function PublicDocumentsUnavailable({ reason }: { reason: "invalid" | "disabled" }) {
  const { t } = useLanguage();
  return <div className="grid min-h-screen place-items-center bg-(--fp-bg-eef3f1) p-6">
    <div className="max-w-md rounded-3xl border border-(--fp-ln-dce8e3) bg-surface p-8 text-center shadow-sm">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-amber-50 text-amber-600"><Link2Off size={24} /></span>
      <h1 className="mt-4 text-xl font-bold text-(--fp-tx-102d27)">{reason === "disabled" ? t("Online documents are switched off") : t("This link is not valid")}</h1>
      <p className="mt-2 text-sm leading-relaxed text-(--fp-tx-54736b)">{reason === "disabled"
        ? t("The transport company has turned off viewing documents by QR code. Please contact them for a copy.")
        : t("The QR code may be old, or the document was changed or deleted. Please contact the transport company for a copy.")}</p>
    </div>
  </div>;
}
