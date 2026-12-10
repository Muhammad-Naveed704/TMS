"use client";

import { Fragment, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import { rupeesInWords } from "@/lib/amount-words";
import { label } from "@/lib/labels";
import { translate } from "@/lib/i18n";
import { Letterhead } from "./print-frame";
import type { CargoQuantity } from "@/lib/cargo-quantities";

export type Bilty = {
  shipment_number: string; consignment_number: string; origin_city: string; origin_address: string | null; destination_city: string; destination_address: string | null;
  cargo_description: string; cargo_weight_tons: number; cargo_quantities?: CargoQuantity[]; cargo_manifest?: { id: string; description: string; station_id: string; weight_tons: number; quantity?: number; unit?: string }[]; route_stops?: { id: string; city: string }[]; group_number?: string | null; freight_amount: number; status: string; pickup_at: string | null; eta: string | null; notes: string | null; created_at: string;
  consignee_name: string | null; consignee_phone: string | null; packages: number | null; payment_mode: "to_pay" | "paid" | "on_account";
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null;
  registration_number: string | null; vehicle_type: string | null; driver_name: string | null; driver_phone: string | null; driver_license: string | null; load_number: string | null;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
  /** Set when the company has public QR links on: the QR then opens this document online. */
  public_token?: string | null;
  /** Document types the company shares online ("bilty" | "invoice" | "receipt"). */
  public_kinds?: string[];
};
/** One bilty billed on an invoice. */
export type InvoiceLine = {
  shipment_id?: string; shipment_number: string; consignment_number: string; origin_city: string; destination_city: string; cargo_description: string; cargo_weight_tons: number; packages: number | null;
  delivered_at: string | null; pickup_at: string | null; created_at: string; registration_number: string | null; amount: number;
};
export type InvoicePaymentLine = { id: string; receipt_number: string; amount: number | string; paid_at: string; method: string | null; bank_name: string | null; reference: string | null };
export type Invoice = {
  invoice_number: string; subtotal: number; tax_amount: number; total_amount: number; amount_paid?: number | string; balance?: number | string; payments?: InvoicePaymentLine[]; status: string; issued_on: string; due_on: string; paid_at: string | null;
  payment_bank_name: string | null; payer_account_number: string | null; payer_iban: string | null; payment_reference: string | null; has_payment_receipt: boolean;
  items: InvoiceLine[];
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null; client_email: string | null; payment_terms_days: number;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
  public_token?: string | null;
  public_kinds?: string[];
};
/** Link for the QR only when this document type is shared online. */
const shared = (data: { public_token?: string | null; public_kinds?: string[] }, kind: "bilty" | "invoice" | "receipt") => (data.public_kinds?.includes(kind) ? data.public_token : null);

export const BILTY_COPIES = [{ key: "consignor", label: "Sender copy" }, { key: "consignee", label: "Receiver copy" }, { key: "office", label: "Office / driver copy" }] as const;
const date = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(v).length === 10 ? `${v}T00:00:00` : v)) : "—");
const amount = (v: number, decimals = 0) => new Intl.NumberFormat("en-PK", { minimumFractionDigits: decimals, maximumFractionDigits: 2 }).format(Number(v));
const sheet = "print-sheet bg-white p-8 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]";

/**
 * Print language of a document. It is chosen separately from the app language:
 * "en" = English, "ur" = Urdu (right-to-left sheet), "both" = English with the Urdu after it.
 */
export type PrintLang = "en" | "ur" | "both";
export const PRINT_LANGS: { key: PrintLang; label: string }[] = [{ key: "en", label: "English" }, { key: "ur", label: "اردو" }, { key: "both", label: "دونوں" }];

type NodeVars = Record<string, React.ReactNode>;
/** Nastaleeq for Urdu text on the sheet. Letter-spacing / upper-case would break the joined Urdu letters. */
const URDU_STYLE: React.CSSProperties = { fontFamily: "'FP Urdu', var(--font-urdu), var(--font-sans), ui-sans-serif, sans-serif", letterSpacing: 0, textTransform: "none", lineHeight: 1.9, fontSize: "1.08em" };

function fillNodes(template: string, vars?: NodeVars): React.ReactNode {
  if (!vars) return template;
  return template.split(/\{(\w+)\}/).map((part, index) => (index % 2 ? <Fragment key={index}>{vars[part] ?? `{${part}}`}</Fragment> : part));
}
const urduSpan = (node: React.ReactNode, block = false) => <span lang="ur" dir="rtl" className="urdu" style={block ? { ...URDU_STYLE, display: "block" } : URDU_STYLE}>{node}</span>;

/**
 * Builds the label helpers for one print language.
 * - `L(text, vars, block)`: English, Urdu, or "English / اردو". With `block`, the Urdu goes on its own line (long paragraphs).
 * - `S(text, vars)`: short bits (units, small sub-lines) — English or Urdu only, never both, so the sheet doesn't repeat itself.
 * Data values (names, cities, numbers) are passed in `vars` and never translated.
 */
export function printText(lang: PrintLang) {
  const L = (text: string, vars?: NodeVars, block = false): React.ReactNode => {
    if (lang === "en") return fillNodes(text, vars);
    const urdu = translate("ur", text);
    if (lang === "ur") return urduSpan(fillNodes(urdu, vars));
    if (urdu === text) return fillNodes(text, vars);
    return <>{fillNodes(text, vars)}{block ? null : " / "}{urduSpan(fillNodes(urdu, vars), block)}</>;
  };
  const S = (text: string, vars?: NodeVars): React.ReactNode => (lang === "ur" ? L(text, vars) : fillNodes(text, vars));
  return { L, S };
}
/** dir / lang / font for the whole sheet. */
const sheetProps = (lang: PrintLang) => ({ dir: lang === "ur" ? "rtl" : "ltr", lang: lang === "ur" ? "ur" : "en" }) as const;

/** Small "English / اردو / دونوں" switch for the print language. */
export function PrintLangPicker({ value, onChange, title }: { value: PrintLang; onChange: (lang: PrintLang) => void; title?: string }) {
  return <div role="radiogroup" aria-label={title} title={title} className="inline-flex rounded-lg border border-[#dce8e3] bg-white p-0.5">
    {PRINT_LANGS.map((option) => <button key={option.key} type="button" role="radio" aria-checked={value === option.key} onClick={() => onChange(option.key)}
      lang={option.key === "en" ? "en" : "ur"} style={option.key === "en" ? undefined : { fontFamily: "'FP Urdu', var(--font-urdu), var(--font-sans), sans-serif" }}
      className={`rounded-md px-2.5 py-1 text-xs font-bold ${value === option.key ? "bg-[#0f5448] text-white" : "text-[#45665d] hover:bg-[#f2f7f5]"}`}>{option.label}</button>)}
  </div>;
}

/** Colour of each bilty copy, so the sender / receiver / office copies are told apart at a glance. */
const COPY_TONE: Record<string, { band: string; text: string; soft: string }> = {
  consignor: { band: "#0f5448", text: "#0f5448", soft: "#e8f5f1" },
  consignee: { band: "#1d5fa8", text: "#1d5fa8", soft: "#e8f0fb" },
  office: { band: "#c2531f", text: "#c2531f", soft: "#fdf0e8" },
};
const PAYMENT_TONE: Record<string, string> = { to_pay: "#c2531f", paid: "#15803d", on_account: "#1d5fa8" };

/** Scannable QR (plain text: bilty no., parties, route, amount) drawn as crisp SVG. */
function BiltyQr({ text, size = 64 }: { text: string; size?: number }) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "L" });
  const n = modules.size; let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} width={size} height={size} shapeRendering="crispEdges" role="img" aria-label="QR"><rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" /><path d={d} fill="#0b2a24" /></svg>;
}

const noSubscribe = () => () => {};
/** Site address, known only in the browser (the first server render has none). */
function useOrigin() { return useSyncExternalStore(noSubscribe, () => window.location.origin, () => ""); }
/**
 * QR on a document. With public links on it holds the web address of the document
 * (scan → bilty, invoice and receipts online); otherwise the plain-text summary.
 */
function DocumentQr({ token, text, size = 70, caption, view }: { token?: string | null; text: string; size?: number; caption: React.ReactNode; view?: "receipt" }) {
  const origin = useOrigin();
  const link = token && origin ? `${origin}/d/${token}${view ? `?v=${view}` : ""}` : null;
  return <div className="flex flex-col items-center">
    <BiltyQr text={link ?? text} size={size} />
    {link && <p className="mt-0.5 max-w-[78px] text-center text-[7px] font-bold uppercase leading-tight tracking-wider text-[#789088]">{caption}</p>}
  </div>;
}

/** One A4 page per selected copy. */
export function BiltySheets({ data, copies, lang = "en" }: { data: Bilty; copies: string[]; lang?: PrintLang }) {
  const { L, S } = printText(lang);
  const selected = BILTY_COPIES.filter((c) => copies.includes(c.key));
  const payTone = PAYMENT_TONE[data.payment_mode] ?? PAYMENT_TONE.on_account;
  const packages = data.cargo_manifest?.length
    ? data.cargo_manifest.reduce((sum, item) => sum + (item.unit === "nag" || !item.unit ? Number(item.quantity ?? 0) : 0), 0) || null
    : data.packages ?? data.cargo_quantities?.find((row) => row.unit === "nag")?.quantity ?? null;
  const weight = data.cargo_manifest?.length ? data.cargo_manifest.reduce((sum, item) => sum + Number(item.weight_tons), 0) : Number(data.cargo_weight_tons);
  const qr = [`BILTY ${data.consignment_number}`, data.company_name, `${data.origin_city} -> ${data.destination_city}`, `From: ${data.client_name}`, `To: ${data.consignee_name ?? "-"}`, `Rs ${amount(data.freight_amount)} (${label("payment", data.payment_mode)})`, data.registration_number ? `Truck: ${data.registration_number}` : ""].filter(Boolean).join("\n");
  const cell = "border-b border-[#e3ece8] px-3 py-2";

  return <>{selected.map((copy, index) => { const tone = COPY_TONE[copy.key] ?? COPY_TONE.consignor; return <article key={copy.key} {...sheetProps(lang)} className={`print-sheet relative mb-4 overflow-hidden bg-white text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)] ${index < selected.length - 1 ? "page-break" : ""}`} style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
    {/* coloured copy band */}
    <div className="h-2" style={{ background: tone.band }} />
    <div className="px-7 pb-6 pt-5">
      {/* header */}
      <header className="flex items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[26px] font-black uppercase leading-none tracking-tight" style={{ color: tone.text }}>{data.company_name}</p>
          <p className="mt-1.5 text-[10px] font-bold uppercase tracking-[.2em] text-[#789088]">{L("Goods transport & logistics")}</p>
          {data.company_address && <p className="mt-2 text-[11px] text-[#46675e]">{data.company_address}</p>}
          <p className="mt-0.5 text-[11px] text-[#46675e]">{[data.company_phone, data.company_email].filter(Boolean).join("  ·  ")}</p>
          {(data.company_ntn || data.company_strn) && <p className="mt-0.5 text-[10px] font-bold text-[#46675e]">{[data.company_ntn && `NTN ${data.company_ntn}`, data.company_strn && `STRN ${data.company_strn}`].filter(Boolean).join("  ·  ")}</p>}
        </div>
        <div className="flex shrink-0 items-start gap-3">
          <div className="text-end">
            <p className="text-[22px] font-black uppercase leading-none tracking-wide text-[#102d27]">{L("Bilty")}</p>
            <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[.16em] text-[#789088]">{L("Goods consignment note")}</p>
            <div className="mt-2 inline-block rounded-lg border-2 px-3 py-1 text-end" style={{ borderColor: tone.band }}>
              <p className="text-[8px] font-bold uppercase tracking-wider text-[#789088]">{L("Bilty no.")}</p>
              <p className="font-mono text-[15px] font-black leading-tight" style={{ color: tone.text }}>{data.consignment_number}</p>
            </div>
            <p className="mt-1.5 text-[11px] text-[#46675e]">{L("Date:")} <b className="text-[#153d34]">{date(data.created_at)}</b></p>
          </div>
          <DocumentQr token={shared(data, "bilty")} text={qr} caption={L("Scan to view online")} />
        </div>
      </header>

      {/* copy label strip */}
      <div className="mt-4 flex items-center justify-between rounded-lg px-3 py-1.5" style={{ background: tone.soft }}>
        <p className="text-[11px] font-black uppercase tracking-[.18em]" style={{ color: tone.text }}>{L(copy.label)}</p>
        <p className="text-[10px] font-semibold text-[#46675e]">{L("Order no.")} <b className="text-[#153d34]">{data.group_number ?? data.shipment_number}</b>{data.load_number && <> · {L("Load / trip")} <b className="text-[#153d34]">{data.load_number}</b></>}</p>
      </div>

      {/* route */}
      <section className="mt-4 grid grid-cols-[1fr_auto_1fr] items-stretch overflow-hidden rounded-xl border border-[#cfdcd7]">
        <div className="p-3">
          <p className="text-[9px] font-black uppercase tracking-[.16em] text-[#789088]">{L("From")}</p>
          <p className="mt-0.5 text-lg font-black leading-tight">{data.origin_city}</p>
          <p className="mt-0.5 text-[10.5px] text-[#46675e]">{data.origin_address || "—"}</p>
          <p className="mt-1 text-[10px] text-[#789088]">{L("Pickup")}: <b className="text-[#153d34]">{date(data.pickup_at)}</b></p>
        </div>
        <div className="flex w-28 flex-col items-center justify-center border-x border-dashed border-[#cfdcd7] px-2" style={{ background: tone.soft }}>
          <svg width="72" height="22" viewBox="0 0 72 22" aria-hidden="true"><path d="M2 11h58" stroke={tone.band} strokeWidth="2" strokeDasharray="4 3" /><path d="M58 5l9 6-9 6z" fill={tone.band} /><circle cx="4" cy="11" r="3.5" fill="#fff" stroke={tone.band} strokeWidth="2" /></svg>
          <p className="mt-1 text-center font-mono text-[10px] font-black">{data.registration_number || "—"}</p>
          <p className="text-center text-[9px] text-[#46675e]">{data.vehicle_type || ""}</p>
        </div>
        <div className="p-3 text-end">
          <p className="text-[9px] font-black uppercase tracking-[.16em] text-[#789088]">{L("To")}</p>
          <p className="mt-0.5 text-lg font-black leading-tight">{data.destination_city}</p>
          <p className="mt-0.5 text-[10.5px] text-[#46675e]">{data.destination_address || "—"}</p>
          <p className="mt-1 text-[10px] text-[#789088]">{L("Expected delivery")}: <b className="text-[#153d34]">{date(data.eta)}</b></p>
        </div>
      </section>

      {/* parties */}
      <section className="mt-3 grid grid-cols-2 gap-3">
        {[
          { title: L("Sender"), name: data.client_name, rows: [[L("Code"), data.client_code], [L("Contact"), data.client_contact], [L("Phone"), data.client_phone]] },
          { title: L("Receiver"), name: data.consignee_name ?? L("As told by sender"), rows: [[L("Phone"), data.consignee_phone], [L("City"), data.destination_city]] },
        ].map((party, i) => <div key={i} className="rounded-xl border border-[#cfdcd7]">
          <p className="rounded-t-xl border-b border-[#cfdcd7] bg-[#f6faf8] px-3 py-1.5 text-[9px] font-black uppercase tracking-[.16em]" style={{ color: tone.text }}>{party.title}</p>
          <div className="px-3 py-2">
            <p className="text-[13px] font-black">{party.name}</p>
            <dl className="mt-1 space-y-0.5 text-[10.5px]">{party.rows.map(([k, v], j) => <div key={j} className="flex gap-2"><dt className="w-14 shrink-0 text-[#789088]">{k}</dt><dd className="font-semibold">{v || "—"}</dd></div>)}</dl>
          </div>
        </div>)}
      </section>

      {/* goods */}
      <table className="mt-4 w-full overflow-hidden rounded-xl text-[11.5px]" style={{ borderCollapse: "separate", borderSpacing: 0, border: "1px solid #cfdcd7" }}>
        <thead><tr className="text-[9.5px] uppercase tracking-wider text-white" style={{ background: tone.band }}>
          <th className="w-8 px-3 py-2 text-center">#</th><th className="px-3 py-2 text-start">{L("Description of goods")}</th><th className="px-3 py-2 text-center">{L("Packages (nag)")}</th><th className="px-3 py-2 text-center">{L("Weight")}</th><th className="px-3 py-2 text-end">{L("Transport charges (PKR)")}</th>
        </tr></thead>
        <tbody>{data.cargo_manifest?.length ? data.cargo_manifest.map((item, itemIndex) => <tr key={`${item.id}-${itemIndex}`} className={itemIndex % 2 ? "bg-[#fafcfb]" : ""}>
          <td className={`${cell} text-center text-[#789088]`}>{itemIndex + 1}</td>
          <td className={`${cell} font-bold`}>{item.description}<span className="block text-[9.5px] font-normal text-[#54736b]">{L("Unload at")}: {data.route_stops?.find((stop) => stop.id === item.station_id)?.city ?? data.destination_city}</span></td>
          <td className={`${cell} text-center`}>{item.quantity !== undefined ? `${item.quantity}${item.unit ? ` ${item.unit}` : ""}` : data.cargo_manifest?.length === 1 && data.cargo_quantities?.length ? data.cargo_quantities.map((row) => `${row.quantity} ${row.unit}`).join(" · ") : "—"}</td>
          <td className={`${cell} text-center`}>{amount(item.weight_tons, 2)} t</td>
          <td className={`${cell} text-end font-black`}>{itemIndex === 0 ? amount(data.freight_amount) : ""}</td>
        </tr>) : <tr>
          <td className={`${cell} text-center text-[#789088]`}>1</td>
          <td className={`${cell} font-bold`}>{data.cargo_description || "—"}</td>
          <td className={`${cell} text-center`}>{data.packages ?? data.cargo_quantities?.find((row) => row.unit === "nag")?.quantity ?? "—"}</td>
          <td className={`${cell} text-center`}>{data.cargo_quantities?.length ? data.cargo_quantities.map((row) => `${row.quantity} ${row.unit}`).join(" · ") : Number(data.cargo_weight_tons) > 0 ? S("{weight} t", { weight: Number(data.cargo_weight_tons) }) : "—"}</td>
          <td className={`${cell} text-end font-black`}>{amount(data.freight_amount)}</td>
        </tr>}</tbody>
        <tfoot><tr className="bg-[#f2f7f5] text-[11.5px] font-black">
          <td className="px-3 py-2" colSpan={2}>{L("Total")}</td>
          <td className="px-3 py-2 text-center">{packages ?? "—"}</td>
          <td className="px-3 py-2 text-center">{weight > 0 ? `${amount(weight, 2)} t` : "—"}</td>
          <td className="px-3 py-2 text-end text-[13px]" style={{ color: tone.text }}>Rs {amount(data.freight_amount)}</td>
        </tr></tfoot>
      </table>

      {/* amount + payment stamp */}
      <section className="mt-3 grid grid-cols-[1fr_auto] items-center gap-4">
        <div className="rounded-xl border border-dashed border-[#cfdcd7] px-3 py-2">
          <p className="text-[9px] font-black uppercase tracking-[.16em] text-[#789088]">{L("In words:")}</p>
          <p className="mt-0.5 text-[12px] font-bold" dir="ltr">{rupeesInWords(data.freight_amount)}</p>
        </div>
        <div className="-rotate-6 rounded-lg border-[3px] border-double px-3 py-1.5 text-center" style={{ borderColor: payTone, color: payTone }}>
          <p className="text-[8px] font-black uppercase tracking-[.2em] opacity-80">{L("Payment")}</p>
          <p className="text-[13px] font-black uppercase leading-tight">{L(label("payment", data.payment_mode) || label("payment", "on_account"))}</p>
        </div>
      </section>

      {/* driver details */}
      <section className="mt-3 grid grid-cols-4 overflow-hidden rounded-xl border border-[#cfdcd7] text-[10.5px]">
        {[[L("Vehicle no."), data.registration_number], [L("Vehicle type"), data.vehicle_type], [L("Driver"), data.driver_name], [L("Driver phone"), data.driver_phone]].map(([k, v], i) => <div key={i} className={`px-3 py-2 ${i ? "border-s border-[#e3ece8]" : ""}`}>
          <p className="text-[8.5px] font-bold uppercase tracking-wider text-[#789088]">{k}</p><p className="mt-0.5 truncate font-black">{v || "—"}</p>
        </div>)}
      </section>

      {data.notes && <p className="mt-3 rounded-xl border-s-4 bg-[#f7faf9] px-3 py-2 text-[11px]" style={{ borderColor: tone.band }}><b>{L("Remarks:")}</b> {data.notes}</p>}

      {/* signatures */}
      <section className="mt-8 grid grid-cols-3 gap-6 text-center text-[10.5px] text-[#46675e]">
        {["Sender signature", "Driver signature", "Receiver signature & stamp"].map((s, i) => <div key={s}>
          <div className="relative h-12 border-b-[1.5px] border-[#153d34]">{i === 2 && <span className="absolute end-2 top-0 grid size-11 place-items-center rounded-full border border-dashed border-[#b8cec7] text-[7px] font-bold uppercase text-[#a9bbb5]">{L("Stamp")}</span>}</div>
          <p className="mt-1.5 font-bold">{L(s)}</p>
        </div>)}
      </section>

      {/* terms */}
      <footer className="mt-5 grid grid-cols-[1fr_auto] items-end gap-4 border-t border-[#dce8e3] pt-2.5">
        <p className="text-[8.5px] leading-relaxed text-[#789088]">{L("Goods are carried at owner's risk unless insured. The company is not responsible for leakage, breakage or loss due to improper packing. Please check goods at the time of delivery; claims are not accepted after the receiver signs. Computer-made bilty — {company}.", { company: data.company_name }, true)}</p>
        <p className="whitespace-nowrap text-[8.5px] font-bold uppercase tracking-wider" style={{ color: tone.text }}>{L(copy.label)}</p>
      </footer>
    </div>
  </article>; })}</>;
}

/** A4 freight / sales-tax invoice. */
export function InvoiceSheet({ data, lang = "en" }: { data: Invoice; lang?: PrintLang }) {
  const { L, S } = printText(lang);
  const lines = data.items ?? [];
  const routes = [...new Set(lines.map((line) => `${line.origin_city} → ${line.destination_city}`))].slice(0, 3);
  const totalWeight = lines.reduce((sum, line) => sum + Number(line.cargo_weight_tons || 0), 0);
  const taxRate = Number(data.subtotal) ? Math.round((Number(data.tax_amount) / Number(data.subtotal)) * 1000) / 10 : 0;
  return <article {...sheetProps(lang)} className={sheet}>
    <Letterhead company={{ name: data.company_name, address: data.company_address, phone: data.company_phone, email: data.company_email, ntn: data.company_ntn, strn: data.company_strn }} docTitle={L(Number(data.tax_amount) > 0 ? "Sales Tax Invoice" : "Invoice")} docNumber={data.invoice_number}
      right={<div className="mt-1 space-y-0.5 text-xs text-[#46675e]">{shared(data, "invoice") && <div className="mb-1 flex justify-end"><DocumentQr token={shared(data, "invoice")} text={data.invoice_number} size={62} caption={L("Scan to view online")} /></div>}<p>{L("Invoice date:")} <b>{date(data.issued_on)}</b></p><p>{L("Due date:")} <b>{date(data.due_on)}</b></p>{data.status === "paid" && <p className="mt-1 inline-block rounded border-2 border-emerald-600 px-2 py-0.5 text-[11px] font-black uppercase text-emerald-700">{L("Paid")} {data.paid_at ? date(data.paid_at) : ""}</p>}{data.status === "overdue" && <p className="mt-1 inline-block rounded border-2 border-[#ef6c3b] px-2 py-0.5 text-[11px] font-black uppercase text-[#ef6c3b]">{L("Overdue")}</p>}{data.status === "void" && <p className="mt-1 inline-block rounded border-2 border-rose-600 px-2 py-0.5 text-[11px] font-black uppercase text-rose-700">{L("Cancelled")}</p>}</div>} />
    <section className="mt-5 grid grid-cols-2 gap-4 text-sm">
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Bill to")}</p><p className="font-black">{data.client_name}</p><p className="text-xs text-[#46675e]">{L("Customer code:")} {data.client_code}</p><p className="text-xs text-[#46675e]">{[data.client_contact, data.client_phone, data.client_email].filter(Boolean).join(" · ")}</p></div>
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Bilties")}</p><p className="font-black">{S(lines.length === 1 ? "{count} bilty" : "{count} bilties", { count: lines.length })}</p><p className="text-xs text-[#46675e]" dir="ltr">{routes.join(" · ") || "—"}</p><p className="text-xs text-[#46675e]">{S("Total weight {weight} t", { weight: amount(totalWeight, 2) })}</p></div>
    </section>
    <table className="mt-5 w-full border-collapse text-sm">
      <thead><tr className="bg-[#0f5448] text-start text-[11px] uppercase tracking-wider text-white"><th className="border border-[#0f5448] px-2 py-2 text-start">#</th><th className="border border-[#0f5448] px-2 py-2 text-start">{L("Bilty no.")}</th><th className="border border-[#0f5448] px-2 py-2 text-start">{L("Date")}</th><th className="border border-[#0f5448] px-2 py-2 text-start">{L("Route")}</th><th className="border border-[#0f5448] px-2 py-2 text-start">{L("Goods")}</th><th className="border border-[#0f5448] px-2 py-2 text-center">{L("Weight")}</th><th className="border border-[#0f5448] px-2 py-2 text-end">{L("Transport charges (PKR)")}</th></tr></thead>
      <tbody>{lines.map((line, index) => <tr key={`${line.consignment_number}-${index}`}>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top">{index + 1}</td>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top"><p className="font-semibold">{line.consignment_number}</p><p className="text-[10px] text-[#46675e]">{S("Order {number}", { number: line.shipment_number })}{line.registration_number ? ` · ${line.registration_number}` : ""}</p></td>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top whitespace-nowrap">{date(line.delivered_at ?? line.pickup_at ?? line.created_at)}</td>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top"><span dir="ltr">{line.origin_city} → {line.destination_city}</span></td>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top text-xs">{line.cargo_description}</td>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top text-center whitespace-nowrap">{line.packages ? <>{S("{count} pkgs", { count: line.packages })} · </> : ""}{S("{weight} t", { weight: Number(line.cargo_weight_tons) })}</td>
        <td className="border border-[#cfdcd7] px-2 py-2 align-top text-end font-semibold">{amount(line.amount, 2)}</td>
      </tr>)}
      {!lines.length && <tr><td colSpan={7} className="border border-[#cfdcd7] px-3 py-3 text-center text-xs text-[#789088]">{L("No bilties on this invoice")}</td></tr>}</tbody>
    </table>
    <div className="mt-4 flex justify-end"><table className="w-72 text-sm"><tbody>
      <tr><td className="py-1 text-[#46675e]">{L("Amount before tax")}</td><td className="py-1 text-end font-semibold">{amount(data.subtotal, 2)}</td></tr>
      <tr><td className="py-1 text-[#46675e]">{L("Sales tax")}{taxRate ? <span dir="ltr">{` (${taxRate}%)`}</span> : ""}</td><td className="py-1 text-end font-semibold">{amount(data.tax_amount, 2)}</td></tr>
      <tr className="border-t-2 border-[#0f5448]"><td className="py-2 font-black">{L("Total payable")}</td><td className="py-2 text-end text-lg font-black text-[#0f5448]" dir="ltr">PKR {amount(data.total_amount, 2)}</td></tr>
    </tbody></table></div>
    <p className="mt-2 rounded-lg bg-[#f7faf9] px-3 py-2 text-xs">{L("Amount in words:")} <b dir="ltr">{rupeesInWords(data.total_amount)}</b></p>
    <section className="mt-6 grid grid-cols-2 gap-6 text-xs text-[#46675e]">
      {data.status === "paid" ? <div className="rounded-lg border border-[#cfdcd7] p-3">
        <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Payment details")}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <ReceiptDetail label={L("Payment date")} value={date(data.paid_at)} />
          <ReceiptDetail label={L("Payer bank")} value={data.payment_bank_name} />
          <ReceiptDetail label={L("Payer account number")} value={data.payer_account_number} />
          <ReceiptDetail label={L("Payer IBAN")} value={data.payer_iban} />
          <ReceiptDetail label={L("Payment reference / transaction ID")} value={data.payment_reference} />
        </dl>
      </div> : <div>
        <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Credit days")}</p>
        <p>{L("Pay within {days} days of the invoice date (by {date}). Please quote invoice no. {number} with your payment.", { days: data.payment_terms_days, date: date(data.due_on), number: <b>{data.invoice_number}</b> }, true)}</p>
        <p className="mt-2">{L("Bank:")} ____________________ &nbsp; {L("Account title:")} {data.company_name}</p>
        <p>{L("Account / IBAN:")} ________________________________</p>
      </div>}
      <div className="flex flex-col justify-end text-center"><div className="h-12 border-b border-[#153d34]" /><p className="mt-1.5 font-semibold">{L("Authorised signature & stamp")}</p></div>
    </section>
    <p className="mt-6 border-t border-[#dce8e3] pt-3 text-[10px] text-[#789088]">{L("Computer-made invoice by {company}. Check provincial sales tax with your tax advisor.", { company: data.company_name }, true)}</p>
  </article>;
}

/** A printable proof of the money received on an invoice: every instalment, the total received and what is left. */
export function PaidReceiptSheet({ data, lang = "en" }: { data: Invoice; lang?: PrintLang }) {
  const { L } = printText(lang);
  const payments = data.payments ?? [];
  const received = Number(data.amount_paid ?? data.total_amount);
  const total = Number(data.total_amount);
  const left = Math.max(0, Number(data.balance ?? total - received));
  const lastPaid = payments.length ? payments[payments.length - 1].paid_at : data.paid_at;
  const full = left <= 0;
  const receiptNo = payments.length === 1 ? payments[0].receipt_number : `RCPT-${data.invoice_number}`;
  const tone = full ? "#15803d" : "#c2531f";
  const paidPct = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 100;
  // One payment saved before instalments existed: show it from the invoice's own fields.
  const rows = payments.length ? payments : [{ id: "single", receipt_number: receiptNo, amount: received, paid_at: data.paid_at ?? lastPaid ?? data.issued_on, method: null, bank_name: data.payment_bank_name, reference: data.payment_reference }];
  const qr = [`RECEIPT ${receiptNo}`, data.company_name, `From: ${data.client_name}`, `Invoice: ${data.invoice_number}`, `Received: Rs ${amount(received)}`, full ? "Paid in full" : `Left: Rs ${amount(left)}`].join("\n");
  const cell = "border-b border-[#e3ece8] px-3 py-2";

  return <article {...sheetProps(lang)} className="print-sheet relative overflow-hidden bg-white text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
    <div className="h-2" style={{ background: "#0f5448" }} />
    <div className="px-8 pb-7 pt-6">
      {/* header */}
      <header className="flex items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[26px] font-black uppercase leading-none tracking-tight text-[#0f5448]">{data.company_name}</p>
          <p className="mt-1.5 text-[10px] font-bold uppercase tracking-[.2em] text-[#789088]">{L("Goods transport & logistics")}</p>
          {data.company_address && <p className="mt-2 text-[11px] text-[#46675e]">{data.company_address}</p>}
          <p className="mt-0.5 text-[11px] text-[#46675e]">{[data.company_phone, data.company_email].filter(Boolean).join("  ·  ")}</p>
          {(data.company_ntn || data.company_strn) && <p className="mt-0.5 text-[10px] font-bold text-[#46675e]">{[data.company_ntn && `NTN ${data.company_ntn}`, data.company_strn && `STRN ${data.company_strn}`].filter(Boolean).join("  ·  ")}</p>}
        </div>
        <div className="flex shrink-0 items-start gap-3">
          <div className="text-end">
            <p className="text-[22px] font-black uppercase leading-none tracking-wide text-[#102d27]">{L("Payment receipt")}</p>
            <div className="mt-2 inline-block rounded-lg border-2 border-[#0f5448] px-3 py-1 text-end">
              <p className="text-[8px] font-bold uppercase tracking-wider text-[#789088]">{L("Receipt no.")}</p>
              <p className="font-mono text-[15px] font-black leading-tight text-[#0f5448]">{receiptNo}</p>
            </div>
            <p className="mt-1.5 text-[11px] text-[#46675e]">{L("Receipt date:")} <b className="text-[#153d34]">{date(lastPaid)}</b></p>
            <p className="text-[11px] text-[#46675e]">{L("Invoice no.:")} <b className="text-[#153d34]">{data.invoice_number}</b></p>
          </div>
          <DocumentQr token={shared(data, "receipt")} text={qr} caption={L("Scan to view online")} view="receipt" />
        </div>
      </header>

      {/* amount hero */}
      <section className="relative mt-6 overflow-hidden rounded-2xl border border-[#cfdcd7]">
        <div className="grid grid-cols-[1.3fr_1fr]">
          <div className="p-5">
            <p className="text-[9px] font-black uppercase tracking-[.18em] text-[#789088]">{L("Received from")}</p>
            <p className="mt-1 text-lg font-black">{data.client_name}</p>
            <p className="text-[11px] text-[#46675e]">{[data.client_code, data.client_contact, data.client_phone].filter(Boolean).join(" · ") || "—"}</p>
            {data.client_email && <p className="text-[11px] text-[#46675e]">{data.client_email}</p>}
          </div>
          <div className="border-s border-dashed border-[#cfdcd7] bg-[#f4f9f7] p-5 text-end">
            <p className="text-[9px] font-black uppercase tracking-[.18em] text-[#789088]">{L("Amount received")}</p>
            <p className="mt-1 text-[28px] font-black leading-none text-[#0f5448]" dir="ltr">Rs {amount(received, 0)}</p>
            <p className="mt-1.5 text-[10.5px] font-semibold text-[#46675e]" dir="ltr">{rupeesInWords(received)}</p>
          </div>
        </div>
        {/* tilted stamp */}
        <div className="pointer-events-none absolute start-[52%] top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-lg border-[3px] border-double px-3 py-1 text-center opacity-80" style={{ borderColor: tone, color: tone }}>
          <p className="text-[15px] font-black uppercase leading-tight tracking-wider">{full ? L("Paid in full") : L("Part paid")}</p>
        </div>
      </section>

      {/* invoice balance */}
      <section className="mt-4 rounded-xl border border-[#cfdcd7] p-4">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{L("Invoice total")}</p><p className="mt-0.5 text-base font-black" dir="ltr">Rs {amount(total)}</p></div>
          <div><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{L("Received")}</p><p className="mt-0.5 text-base font-black text-[#15803d]" dir="ltr">Rs {amount(received)}</p></div>
          <div><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{L("Left to pay")}</p><p className="mt-0.5 text-base font-black" style={{ color: full ? "#15803d" : "#c2531f" }} dir="ltr">{full ? L("Nil") : `Rs ${amount(left)}`}</p></div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#edf3f1]"><div className="h-full rounded-full" style={{ width: `${paidPct}%`, background: tone }} /></div>
        <p className="mt-1 text-end text-[10px] font-semibold text-[#789088]">{paidPct}% {L("paid")} · {L("Invoice date:")} {date(data.issued_on)} · {L("Due")} {date(data.due_on)}</p>
      </section>

      {/* payments */}
      <h3 className="mt-5 text-[10px] font-black uppercase tracking-[.16em] text-[#0f5448]">{rows.length > 1 ? L("Payments received") : L("Payment details")}</h3>
      <table className="mt-1.5 w-full overflow-hidden rounded-xl text-[11px]" style={{ borderCollapse: "separate", borderSpacing: 0, border: "1px solid #cfdcd7" }}>
        <thead><tr className="bg-[#0f5448] text-[9px] uppercase tracking-wider text-white">
          <th className="px-3 py-2 text-start">{L("Receipt no.")}</th><th className="px-3 py-2 text-start">{L("Payment date")}</th><th className="px-3 py-2 text-start">{L("How paid")}</th><th className="px-3 py-2 text-start">{L("Bank / reference")}</th><th className="px-3 py-2 text-end">{L("Amount")}</th>
        </tr></thead>
        <tbody>{rows.map((p, i) => <tr key={p.id} className={i % 2 ? "bg-[#fafcfb]" : ""}>
          <td className={`${cell} font-mono font-bold`}>{p.receipt_number}</td>
          <td className={cell}>{date(p.paid_at)}</td>
          <td className={cell}>{p.method ? L(label("payMethod", p.method)) : "—"}</td>
          <td className={cell}>{[p.bank_name, p.reference].filter(Boolean).join(" · ") || "—"}</td>
          <td className={`${cell} text-end font-black`} dir="ltr">{amount(Number(p.amount), 0)}</td>
        </tr>)}</tbody>
        <tfoot><tr className="bg-[#f2f7f5] font-black"><td className="px-3 py-2" colSpan={4}>{L("Total received")}</td><td className="px-3 py-2 text-end text-[13px] text-[#0f5448]" dir="ltr">Rs {amount(received)}</td></tr></tfoot>
      </table>
      {rows.length === 1 && (data.payer_account_number || data.payer_iban) && <p className="mt-2 text-[10.5px] text-[#46675e]">{data.payer_account_number && <>{L("Payer account number")}: <b className="text-[#153d34]">{data.payer_account_number}</b></>}{data.payer_account_number && data.payer_iban ? "  ·  " : ""}{data.payer_iban && <>{L("Payer IBAN")}: <b className="text-[#153d34]">{data.payer_iban}</b></>}</p>}

      {/* signatures */}
      <section className="mt-12 grid grid-cols-2 gap-10 text-center text-[11px] text-[#46675e]">
        <div><div className="h-12 border-b-[1.5px] border-[#153d34]" /><p className="mt-1.5 font-bold">{L("Received by")}</p></div>
        <div><div className="relative h-12 border-b-[1.5px] border-[#153d34]"><span className="absolute end-3 top-0 grid size-11 place-items-center rounded-full border border-dashed border-[#b8cec7] text-[7px] font-bold uppercase text-[#a9bbb5]">{L("Stamp")}</span></div><p className="mt-1.5 font-bold">{L("Authorised signature & stamp")}</p></div>
      </section>
      <footer className="mt-6 flex items-end justify-between gap-4 border-t border-[#dce8e3] pt-2.5 text-[9px] text-[#789088]">
        <p>{L("Computer-made payment receipt by {company}.", { company: data.company_name }, true)} {L("Thank you for your payment.")}</p>
        <p className="whitespace-nowrap font-bold uppercase tracking-wider text-[#0f5448]">{receiptNo}</p>
      </footer>
    </div>
  </article>;
}



function ReceiptDetail({ label, value }: { label: React.ReactNode; value: string | null | undefined }) {
  return <div><dt className="text-[10px] font-bold uppercase tracking-wide text-[#789088]">{label}</dt><dd className="mt-1 break-all font-semibold text-[#153d34]">{value || "—"}</dd></div>;
}
