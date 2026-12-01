"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api-client";
import { PrintFrame } from "@/components/print/print-frame";
import { BILTY_COPIES, BiltySheets, PrintLangPicker, type Bilty, type PrintLang } from "@/components/print/documents";
import { useLanguage } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { SectionLoader } from "@/components/ui/app-loader";

/** Standalone bilty page (direct links); inside the app the bilty opens in a dialog instead. */
export default function BiltyPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Bilty | null>(null);
  const [error, setError] = useState("");
  const [copies, setCopies] = useState<string[]>(BILTY_COPIES.map((c) => c.key));
  const { locale, t } = useLanguage();
  // Print language follows the app language until the user picks one.
  const [pickedLang, setPickedLang] = useState<PrintLang | null>(null);
  const lang: PrintLang = pickedLang ?? locale;
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Bilty>(`/api/print/bilty/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : tr("Could not load bilty")); } }, 0); return () => clearTimeout(t); }, [id]);
  const toggle = (key: string) => setCopies((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]));
  return <PrintFrame title={data ? t("Bilty {number}", { number: data.consignment_number }) : t("Bilty")} hint={t("Choose copies, then Print or Save as PDF (A4)")}
    controls={<div className="flex flex-wrap gap-2"><PrintLangPicker value={lang} onChange={setPickedLang} title={t("Print language")} />{BILTY_COPIES.map((c) => <label key={c.key} className="flex items-center gap-1.5 rounded-lg border border-[#dce8e3] px-2 py-1.5 text-xs font-bold text-[#45665d]"><input type="checkbox" checked={copies.includes(c.key)} onChange={() => toggle(c.key)} className="accent-[#0f5448]" />{t(c.label)}</label>)}</div>}>
    {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      : !data ? <SectionLoader message={t("Loading bilty")} />
      : !copies.length ? <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">{t("Select at least one copy to print.")}</p>
      : <BiltySheets data={data} copies={copies} lang={lang} />}
  </PrintFrame>;
}
