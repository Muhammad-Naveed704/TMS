"use client";

import { useEffect, useState } from "react";
import { Check, EyeOff, FileText, Globe2, QrCode, ReceiptText, RefreshCw, ShieldAlert, Truck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToastEn } from "@/lib/confirm-toast";
import { cn } from "@/lib/utils";

type Kind = "bilty" | "invoice" | "receipt";
type Status = { enabled: boolean; kinds: Record<Kind, boolean>; changed_at: string | null };
const ALL_ON: Record<Kind, boolean> = { bilty: true, invoice: true, receipt: true };
const KINDS: { key: Kind; label: string; help: string; icon: typeof Truck }[] = [
  { key: "bilty", label: "Bilty", help: "Consignment note: route, goods, sender, receiver, truck and driver.", icon: Truck },
  { key: "invoice", label: "Invoice", help: "Freight invoice with all its bilties, tax and total.", icon: FileText },
  { key: "receipt", label: "Payment receipt", help: "Money received, amount left and payment details.", icon: ReceiptText },
];

function Toggle({ on, label, disabled, onChange, small }: { on: boolean; label: string; disabled?: boolean; onChange: (value: boolean) => void; small?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
    className={cn("relative shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50", small ? "h-5 w-9" : "h-6 w-11", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448)" : "border-(--fp-ln-cbdad5) bg-(--fp-bg-dfe9e6)")}>
    <span className={cn("absolute top-0.5 rounded-full bg-surface shadow transition-all", small ? "size-[14px]" : "size-[18px]", on ? (small ? "start-[18px]" : "start-[22px]") : "start-0.5")} />
  </button>;
}

/**
 * Settings → Company: "Open documents by QR scan".
 * On: the QR on every bilty, invoice and payment receipt opens a web page with that document
 * and everything linked to it (no login). Off: the QR shows plain text and old links stop working.
 */
export function PublicDocumentsPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    api.get<Status>("/api/settings/public-documents").then((s) => { if (alive) setStatus({ ...s, kinds: { ...ALL_ON, ...s.kinds } }); }).catch(() => { if (alive) setStatus({ enabled: false, kinds: ALL_ON, changed_at: null }); });
    return () => { alive = false; };
  }, []);

  async function save(enabled: boolean, renew = false) {
    if (enabled && !status?.enabled && !(await confirmToastEn("Let anyone with the QR code open documents?", {
      description: "Anyone who scans a bilty, invoice or receipt QR can see that document and the documents linked to it, without logging in. Bank account numbers and driver licence numbers are partly hidden.",
      confirmLabel: "Turn on", cancelLabel: "Cancel",
    }))) return;
    if (renew && !(await confirmToastEn("Make new links?", {
      description: "Every QR code printed before stops working. Print documents again to get the new QR.",
      confirmLabel: "Make new links", cancelLabel: "Cancel", danger: true,
    }))) return;
    setSaving(true);
    try {
      const next = await api.patch<Status>("/api/settings/public-documents", { enabled, renew });
      setStatus({ ...next, kinds: { ...ALL_ON, ...next.kinds } });
      toast.success(renew ? "New links made. Old QR codes no longer work." : enabled ? "Documents now open by QR scan." : "QR links switched off.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save"); }
    finally { setSaving(false); }
  }

  async function saveKind(kind: Kind, value: boolean) {
    if (!status) return;
    const previous = status;
    setStatus({ ...status, kinds: { ...status.kinds, [kind]: value } }); // flip right away
    try {
      const next = await api.patch<Status>("/api/settings/public-documents", { kinds: { [kind]: value } });
      setStatus({ ...next, kinds: { ...ALL_ON, ...next.kinds } });
      const name = KINDS.find((k) => k.key === kind)?.label ?? kind;
      toast.success(value ? `${name} is shown when scanned.` : `${name} is hidden. Its QR shows text only.`);
    } catch (error) { setStatus(previous); toast.error(error instanceof Error ? error.message : "Could not save"); }
  }

  const on = Boolean(status?.enabled);
  const kinds = status?.kinds ?? ALL_ON;
  const shownCount = KINDS.filter((k) => kinds[k.key]).length;
  return <section className="overflow-hidden rounded-[16px] border border-(--fp-ln-d8e5e0) bg-surface">
    <header className="flex items-start justify-between gap-4 border-b border-(--fp-ln-e8f0ed) px-5 py-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><QrCode size={18} /></span>
        <div>
          <h3 className="font-semibold text-(--fp-tx-153d34)">Open documents by QR scan</h3>
          <p className="mt-1 text-xs text-(--fp-tx-789088)">Scanning the QR on a bilty, invoice or payment receipt opens it on the web, with all linked documents.</p>
        </div>
      </div>
      <div className="mt-1"><Toggle on={on} label="Open documents by QR scan" disabled={!status || saving} onChange={(value) => save(value)} /></div>
    </header>

    {/* one switch per document type */}
    <div className="border-b border-(--fp-ln-e8f0ed) px-5 py-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-(--fp-tx-31584f)">Which documents to show</p>
        <p className="text-[11px] text-(--fp-tx-91a49f)">{on ? `${shownCount} of ${KINDS.length} shown` : "Turn on the main switch first"}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {KINDS.map(({ key, label, help, icon: Icon }) => {
          const shown = on && kinds[key];
          return <div key={key} className={cn("flex items-start gap-3 rounded-xl border p-3.5 transition", shown ? "border-(--fp-ln-bfe0d6) bg-(--fp-bg-f3faf7)" : "border-(--fp-ln-e3ece8) bg-surface", !on && "opacity-60")}>
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", shown ? "bg-(--fp-bg-0f5448) text-white" : "bg-(--fp-bg-eef3f1) text-(--fp-tx-789088)")}><Icon size={16} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-(--fp-tx-153d34)">{label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-(--fp-tx-789088)">{help}</p>
              <p className={cn("mt-1.5 text-[10px] font-bold uppercase tracking-wider", shown ? "text-emerald-700" : "text-(--fp-tx-91a49f)")}>{shown ? "Shown when scanned" : "Hidden"}</p>
            </div>
            <Toggle small on={kinds[key]} label={`Show ${label}`} disabled={!on || saving} onChange={(value) => void saveKind(key, value)} />
          </div>;
        })}
      </div>
      {on && shownCount === 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">All document types are hidden, so every QR shows text only.</p>}
      {on && kinds.receipt && !kinds.invoice && <p className="mt-3 text-[11px] text-(--fp-tx-91a49f)">The receipt QR still works with invoices hidden: it shows only the receipt.</p>}
    </div>

    <div className="grid gap-4 p-5 md:grid-cols-2">
      <div className="rounded-xl border border-(--fp-ln-e3ece8) bg-(--fp-bg-f8fbfa) p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-(--fp-tx-31584f)"><Globe2 size={15} className="text-(--fp-tx-0f5448)" />What the person who scans sees</p>
        <ul className="mt-2.5 space-y-1.5 text-xs text-(--fp-tx-54736b)">
          {["The scanned document, if its type is shown", "Linked documents of the shown types (invoices of a bilty, bilties of an invoice, receipts)", "Payment receipts with amount received and amount left", "Print or save each one as PDF"].map((line) => <li key={line} className="flex gap-2"><Check size={13} className="mt-0.5 shrink-0 text-emerald-600" />{line}</li>)}
        </ul>
      </div>
      <div className="rounded-xl border border-(--fp-ln-e3ece8) bg-(--fp-bg-f8fbfa) p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-(--fp-tx-31584f)"><EyeOff size={15} className="text-(--fp-tx-0f5448)" />Kept private</p>
        <ul className="mt-2.5 space-y-1.5 text-xs text-(--fp-tx-54736b)">
          {["Bank account, IBAN and payment reference: only the last 4 digits", "Driver licence number: only the last 4 digits", "Payment proof images (cheque / slip) are never shown", "Links cannot be guessed; each QR works for its own documents only"].map((line) => <li key={line} className="flex gap-2"><Check size={13} className="mt-0.5 shrink-0 text-emerald-600" />{line}</li>)}
        </ul>
      </div>
    </div>

    <footer className="flex flex-wrap items-center gap-3 border-t border-(--fp-ln-e8f0ed) px-5 py-4">
      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600")}>
        <span className={cn("size-1.5 rounded-full", on ? "bg-emerald-500" : "bg-slate-400")} />{!status ? "Loading…" : on ? (shownCount ? `On: ${KINDS.filter((k) => kinds[k.key]).map((k) => k.label.toLowerCase()).join(", ")} open online` : "On, but all types hidden") : "Off: QR codes show text only"}
      </span>
      {status?.changed_at && <span className="text-[11px] text-(--fp-tx-91a49f)">Changed {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(status.changed_at))}</span>}
      <span className="flex-1" />
      {on && <button type="button" disabled={saving} onClick={() => save(true, true)} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-(--fp-ln-dce8e3) px-3 text-xs font-semibold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-60">
        {saving ? <RefreshCw size={14} className="animate-spin" /> : <ShieldAlert size={14} />}Make new links (old QR codes stop working)
      </button>}
    </footer>
    <p className="border-t border-(--fp-ln-e8f0ed) bg-(--fp-bg-fbfcfc) px-5 py-3 text-[11px] text-(--fp-tx-91a49f)">The QR uses this website address. Print documents from your live website (not localhost) so customers can open them on their phones.</p>
  </section>;
}
