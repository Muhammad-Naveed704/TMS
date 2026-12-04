"use client";

import { Fragment } from "react";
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
};
/** One bilty billed on an invoice. */
export type InvoiceLine = {
  shipment_number: string; consignment_number: string; origin_city: string; destination_city: string; cargo_description: string; cargo_weight_tons: number; packages: number | null;
  delivered_at: string | null; pickup_at: string | null; created_at: string; registration_number: string | null; amount: number;
};
export type InvoicePaymentLine = { id: string; receipt_number: string; amount: number | string; paid_at: string; method: string | null; bank_name: string | null; reference: string | null };
export type Invoice = {
  invoice_number: string; subtotal: number; tax_amount: number; total_amount: number; amount_paid?: number | string; balance?: number | string; payments?: InvoicePaymentLine[]; status: string; issued_on: string; due_on: string; paid_at: string | null;
  payment_bank_name: string | null; payer_account_number: string | null; payer_iban: string | null; payment_reference: string | null; has_payment_receipt: boolean;
  items: InvoiceLine[];
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null; client_email: string | null; payment_terms_days: number;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
};

export const BILTY_COPIES = [{ key: "consignor", label: "Sender copy" }, { key: "consignee", label: "Receiver copy" }, { key: "office", label: "Office / driver copy" }] as const;
const date = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(v).length === 10 ? `${v}T00:00:00` : v)) : "—");
const amount = (v: number, decimals = 0) => new Intl.NumberFormat("en-PK", { minimumFractionDigits: decimals, maximumFractionDigits: 2 }).format(Number(v));
const sheet = "print-sheet bg-white p-8 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]";
const biltySheet = "print-sheet bg-white p-6 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]";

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

/** One A4 page per selected copy. */
export function BiltySheets({ data, copies, lang = "en" }: { data: Bilty; copies: string[]; lang?: PrintLang }) {
  const { L, S } = printText(lang);
  const selected = BILTY_COPIES.filter((c) => copies.includes(c.key));
  return <>{selected.map((copy, index) => <article key={copy.key} {...sheetProps(lang)} className={`${biltySheet} mb-4 ${index < selected.length - 1 ? "page-break" : ""}`}>
    <Letterhead company={{ name: data.company_name, address: data.company_address, phone: data.company_phone, email: data.company_email, ntn: data.company_ntn, strn: data.company_strn }} docTitle={L("Bilty")} docNumber={data.consignment_number}
      right={<><p className="mt-1 text-xs text-[#46675e]">{L("Date:")} <b>{date(data.created_at)}</b></p><p className="mt-1 inline-block rounded border border-[#153d34] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider">{L(copy.label)}</p></>} />
    <section className="mt-4 grid grid-cols-2 gap-3 text-xs">
      <Box title={L("From")}><p className="text-sm font-black">{data.origin_city}</p><p className="text-[11px] text-[#46675e]">{data.origin_address ?? "—"}</p></Box>
      <Box title={L("To")}><p className="text-sm font-black">{data.destination_city}</p><p className="text-[11px] text-[#46675e]">{data.destination_address ?? "—"}</p></Box>
      <Box title={L("Sender")}><p className="text-sm font-black">{data.client_name}</p><p className="text-[11px] text-[#46675e]">{[data.client_code, data.client_contact, data.client_phone].filter(Boolean).join(" · ")}</p></Box>
      <Box title={L("Receiver")}><p className="text-sm font-black">{data.consignee_name ?? L("As told by sender")}</p><p className="text-[11px] text-[#46675e]">{data.consignee_phone ?? "—"}</p></Box>
    </section>
    <table className="mt-4 w-full border-collapse text-xs">
      <thead><tr className="bg-[#0f5448] text-start text-[10px] uppercase tracking-wider text-white"><th className="border border-[#0f5448] px-2 py-1.5 text-start">{L("Description of goods")}</th><th className="border border-[#0f5448] px-2 py-1.5 text-center">{L("Packages (nag)")}</th><th className="border border-[#0f5448] px-2 py-1.5 text-center">{L("Weight")}</th><th className="border border-[#0f5448] px-2 py-1.5 text-end">{L("Transport charges (PKR)")}</th></tr></thead>
      <tbody>{data.cargo_manifest?.length ? data.cargo_manifest.map((item, itemIndex) => <tr key={`${item.id}-${itemIndex}`}>
        <td className="border border-[#cfdcd7] px-2 py-2 font-semibold">{item.description}<span className="block text-[10px] font-normal text-[#54736b]">{data.route_stops?.find((stop) => stop.id === item.station_id)?.city ?? data.destination_city}</span></td>
        <td className="border border-[#cfdcd7] px-2 py-2 text-center">{item.quantity !== undefined ? `${item.quantity}${item.unit ? ` ${item.unit}` : ""}` : data.cargo_manifest?.length === 1 && data.cargo_quantities?.length ? data.cargo_quantities.map((row) => `${row.quantity} ${row.unit}`).join(" · ") : "—"}</td>
        <td className="border border-[#cfdcd7] px-2 py-2 text-center">{amount(item.weight_tons, 2)} t</td>
        <td className="border border-[#cfdcd7] px-2 py-2 text-end font-black">{itemIndex === 0 ? amount(data.freight_amount) : ""}</td>
      </tr>) : <tr><td className="border border-[#cfdcd7] px-2 py-2 font-semibold">{data.cargo_description || "—"}</td><td className="border border-[#cfdcd7] px-2 py-2 text-center">{data.packages ?? data.cargo_quantities?.find((row) => row.unit === "nag")?.quantity ?? "—"}</td><td className="border border-[#cfdcd7] px-2 py-2 text-center">{data.cargo_quantities?.length ? data.cargo_quantities.map((row) => `${row.quantity} ${row.unit}`).join(" · ") : Number(data.cargo_weight_tons) > 0 ? S("{weight} t", { weight: Number(data.cargo_weight_tons) }) : "—"}</td><td className="border border-[#cfdcd7] px-2 py-2 text-end font-black">{amount(data.freight_amount)}</td></tr>}</tbody>
    </table>
    <div className="mt-2 flex items-center justify-between gap-3 text-[11px]"><p className="text-[#46675e]">{L("In words:")} <b className="text-[#153d34]" dir="ltr">{rupeesInWords(data.freight_amount)}</b></p><p className="shrink-0 rounded-md border-2 border-[#ef6c3b] px-2 py-0.5 text-xs font-black uppercase text-[#ef6c3b]">{L(label("payment", data.payment_mode) || label("payment", "on_account"))}</p></div>
    <section className="mt-4 grid grid-cols-4 gap-2 text-[11px]">
      <Field label={L("Vehicle no.")} value={data.registration_number} /><Field label={L("Vehicle type")} value={data.vehicle_type} /><Field label={L("Driver")} value={data.driver_name} /><Field label={L("Driver phone")} value={data.driver_phone} />
      <Field label={L("Order no.")} value={data.group_number ?? data.shipment_number} /><Field label={L("Load / trip")} value={data.load_number} /><Field label={L("Pickup")} value={date(data.pickup_at)} /><Field label={L("Expected delivery")} value={date(data.eta)} />
    </section>
    {data.notes && <p className="mt-3 rounded-lg bg-[#f7faf9] p-2.5 text-[11px]"><b>{L("Remarks:")}</b> {data.notes}</p>}
    <section className="mt-7 grid grid-cols-3 gap-4 text-center text-[11px] text-[#46675e]">{["Sender signature", "Driver signature", "Receiver signature & stamp"].map((s) => <div key={s}><div className="h-9 border-b border-[#153d34]" /><p className="mt-1 font-semibold">{L(s)}</p></div>)}</section>
    <p className="mt-4 border-t border-[#dce8e3] pt-2 text-[9px] leading-relaxed text-[#789088]">{L("Goods are carried at owner's risk unless insured. The company is not responsible for leakage, breakage or loss due to improper packing. Please check goods at the time of delivery; claims are not accepted after the receiver signs. Computer-made bilty — {company}.", { company: data.company_name }, true)}</p>
  </article>)}</>;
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
      right={<div className="mt-1 space-y-0.5 text-xs text-[#46675e]"><p>{L("Invoice date:")} <b>{date(data.issued_on)}</b></p><p>{L("Due date:")} <b>{date(data.due_on)}</b></p>{data.status === "paid" && <p className="mt-1 inline-block rounded border-2 border-emerald-600 px-2 py-0.5 text-[11px] font-black uppercase text-emerald-700">{L("Paid")} {data.paid_at ? date(data.paid_at) : ""}</p>}{data.status === "overdue" && <p className="mt-1 inline-block rounded border-2 border-[#ef6c3b] px-2 py-0.5 text-[11px] font-black uppercase text-[#ef6c3b]">{L("Overdue")}</p>}{data.status === "void" && <p className="mt-1 inline-block rounded border-2 border-rose-600 px-2 py-0.5 text-[11px] font-black uppercase text-rose-700">{L("Cancelled")}</p>}</div>} />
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
  const left = Math.max(0, Number(data.balance ?? Number(data.total_amount) - received));
  const lastPaid = payments.length ? payments[payments.length - 1].paid_at : data.paid_at;
  const full = left <= 0;
  return <article {...sheetProps(lang)} className={sheet}>
    <Letterhead company={{ name: data.company_name, address: data.company_address, phone: data.company_phone, email: data.company_email, ntn: data.company_ntn, strn: data.company_strn }} docTitle={L("Payment receipt")} docNumber={payments.length === 1 ? payments[0].receipt_number : `RCPT-${data.invoice_number}`}
      right={<div className="mt-1 space-y-1 text-xs text-[#46675e]"><p>{L("Receipt date:")} <b>{date(lastPaid)}</b></p><p>{L("Invoice no.:")} <b>{data.invoice_number}</b></p><p className={full ? "inline-block rounded border-2 border-emerald-600 px-2 py-0.5 text-[11px] font-black uppercase text-emerald-700" : "inline-block rounded border-2 border-amber-500 px-2 py-0.5 text-[11px] font-black uppercase text-amber-700"}>{full ? L("Paid in full") : L("Part paid")}</p></div>} />
    <section className="mt-6 grid grid-cols-2 gap-4 text-sm">
      <div className="rounded-lg border border-[#cfdcd7] p-4">
        <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Received from")}</p>
        <p className="font-black">{data.client_name}</p>
        <p className="text-xs text-[#46675e]">{[data.client_code, data.client_contact, data.client_phone, data.client_email].filter(Boolean).join(" · ") || "—"}</p>
      </div>
      <div className="rounded-lg border border-[#cfdcd7] p-4">
        <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Amount received")}</p>
        <p className="text-xl font-black text-[#0f5448]" dir="ltr">PKR {amount(received, 2)}</p>
        <p className="mt-1 text-xs text-[#46675e]">{L("Invoice")} {data.invoice_number} · {L("Total")} <span dir="ltr">PKR {amount(data.total_amount, 2)}</span></p>
        {!full && <p className="mt-0.5 text-xs font-bold text-amber-700">{L("Left to pay")} <span dir="ltr">PKR {amount(left, 2)}</span></p>}
      </div>
    </section>
    <p className="mt-4 rounded-lg bg-[#f7faf9] px-4 py-3 text-sm">{L("Amount in words:")} <b dir="ltr">{rupeesInWords(received)}</b></p>
    {payments.length > 1 && <section className="mt-6 rounded-lg border border-[#cfdcd7] p-4 text-sm">
      <h2 className="mb-3 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Payments received")}</h2>
      <table className="w-full text-start text-xs">
        <thead><tr className="border-b border-[#dce8e3] text-[9px] font-black uppercase tracking-wider text-[#789088]"><th className="py-1.5 text-start">{L("Receipt no.")}</th><th className="py-1.5 text-start">{L("Payment date")}</th><th className="py-1.5 text-start">{L("How paid")}</th><th className="py-1.5 text-start">{L("Reference")}</th><th className="py-1.5 text-end">{L("Amount")}</th></tr></thead>
        <tbody className="divide-y divide-[#edf2ef]">{payments.map((p) => <tr key={p.id}><td className="py-1.5 font-bold">{p.receipt_number}</td><td className="py-1.5">{date(p.paid_at)}</td><td className="py-1.5">{p.method ? L(label("payMethod", p.method)) : "—"}</td><td className="py-1.5">{[p.bank_name, p.reference].filter(Boolean).join(" · ") || "—"}</td><td className="py-1.5 text-end font-bold" dir="ltr">{amount(Number(p.amount), 2)}</td></tr>)}</tbody>
      </table>
    </section>}
    {payments.length <= 1 && <section className="mt-6 rounded-lg border border-[#cfdcd7] p-4 text-sm">
      <h2 className="mb-3 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Payment details")}</h2>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
        <ReceiptDetail label={L("Payment date")} value={date(data.paid_at)} />
        <ReceiptDetail label={L("Payer bank")} value={data.payment_bank_name} />
        <ReceiptDetail label={L("Payer account number")} value={data.payer_account_number} />
        <ReceiptDetail label={L("Payer IBAN")} value={data.payer_iban} />
        <ReceiptDetail label={L("Payment reference / transaction ID")} value={data.payment_reference} />
      </dl>
    </section>}
    <section className="mt-12 grid grid-cols-2 gap-8 text-center text-xs text-[#46675e]">
      <div><div className="h-10 border-b border-[#153d34]" /><p className="mt-2 font-semibold">{L("Received by")}</p></div>
      <div><div className="h-10 border-b border-[#153d34]" /><p className="mt-2 font-semibold">{L("Authorised signature & stamp")}</p></div>
    </section>
    <p className="mt-8 border-t border-[#dce8e3] pt-3 text-[10px] text-[#789088]">{L("Computer-made payment receipt by {company}.", { company: data.company_name }, true)}</p>
  </article>;
}

function ReceiptDetail({ label, value }: { label: React.ReactNode; value: string | null | undefined }) {
  return <div><dt className="text-[10px] font-bold uppercase tracking-wide text-[#789088]">{label}</dt><dd className="mt-1 break-all font-semibold text-[#153d34]">{value || "—"}</dd></div>;
}

function Box({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return <div className="rounded-lg border border-[#cfdcd7] p-2.5"><p className="mb-1 text-[9px] font-black uppercase tracking-wider text-[#ef6c3b]">{title}</p>{children}</div>;
}
function Field({ label, value }: { label: React.ReactNode; value: string | null | undefined }) {
  return <div className="rounded-md border border-[#e3ece8] px-2 py-1.5"><p className="text-[8px] font-bold uppercase tracking-wider text-[#789088]">{label}</p><p className="mt-0.5 truncate text-[10px] font-bold">{value || "—"}</p></div>;
}
