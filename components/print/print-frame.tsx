"use client";

import { ArrowLeft, Printer } from "lucide-react";
import { useT } from "@/components/i18n/language-provider";

/** Screen toolbar + A4 print setup shared by the bilty and invoice pages. Toolbar is hidden when printing. */
export function PrintFrame({ title, hint, controls, children }: { title: string; hint?: string; controls?: React.ReactNode; children: React.ReactNode }) {
  const t = useT();
  return <div className="min-h-screen bg-[#e9efec] print:bg-white">
    <style>{`@page { size: A4; margin: 10mm; } @media print { html, body { background: #fff !important; } .print-sheet { box-shadow: none !important; margin: 0 !important; } .page-break { break-after: page; } }`}</style>
    <div className="sticky top-0 z-10 border-b border-[#dce8e3] bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-[860px] flex-wrap items-center gap-3 px-4 py-3">
        <button onClick={() => (window.history.length > 1 ? window.history.back() : window.close())} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-sm font-bold text-[#45665d]"><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back")}</button>
        <div className="min-w-0"><p className="truncate text-sm font-black text-[#153d34]">{title}</p>{hint && <p className="truncate text-xs text-[#789088]">{hint}</p>}</div>
        <div className="ms-auto flex flex-wrap items-center gap-2">{controls}
          <button onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-black text-white hover:bg-[#0b4239]"><Printer size={16} />{t("Print / Save as PDF")}</button>
        </div>
      </div>
    </div>
    <div className="mx-auto max-w-[860px] p-4 print:max-w-none print:p-0">{children}</div>
  </div>;
}

/** Company letterhead used at the top of printed documents. */
export function Letterhead({ company, docTitle, docNumber, right }: { company: { name: string; address?: string | null; phone?: string | null; email?: string | null; ntn?: string | null; strn?: string | null }; docTitle: React.ReactNode; docNumber: string; right?: React.ReactNode }) {
  return <header className="flex items-start justify-between gap-6 border-b-2 border-[#0f5448] pb-4">
    <div className="min-w-0">
      <p className="text-2xl font-black tracking-tight text-[#0f5448]">{company.name}</p>
      {company.address && <p className="mt-1 text-xs text-[#46675e]">{company.address}</p>}
      <p className="mt-0.5 text-xs text-[#46675e]">{[company.phone, company.email].filter(Boolean).join(" · ")}</p>
      {(company.ntn || company.strn) && <p className="mt-0.5 text-xs font-semibold text-[#46675e]">{[company.ntn && `NTN: ${company.ntn}`, company.strn && `STRN: ${company.strn}`].filter(Boolean).join(" · ")}</p>}
    </div>
    <div className="shrink-0 text-end">
      <p className="text-xl font-black uppercase tracking-wide text-[#153d34]">{docTitle}</p>
      <p className="mt-1 font-mono text-sm font-bold text-[#ef6c3b]">{docNumber}</p>
      {right}
    </div>
  </header>;
}
