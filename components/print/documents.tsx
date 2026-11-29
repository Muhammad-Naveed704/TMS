"use client";

import { rupeesInWords } from "@/lib/amount-words";
import { Letterhead } from "./print-frame";

export type Bilty = {
  shipment_number: string; consignment_number: string; origin_city: string; origin_address: string | null; destination_city: string; destination_address: string | null;
  cargo_description: string; cargo_weight_tons: number; freight_amount: number; status: string; pickup_at: string | null; eta: string | null; notes: string | null; created_at: string;
  consignee_name: string | null; consignee_phone: string | null; packages: number | null; payment_mode: "to_pay" | "paid" | "on_account";
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null;
  registration_number: string | null; vehicle_type: string | null; driver_name: string | null; driver_phone: string | null; driver_license: string | null; load_number: string | null;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
};
export type Invoice = {
  invoice_number: string; subtotal: number; tax_amount: number; total_amount: number; status: string; issued_on: string; due_on: string; paid_at: string | null;
  shipment_number: string; consignment_number: string; origin_city: string; destination_city: string; cargo_description: string; cargo_weight_tons: number; packages: number | null;
  delivered_at: string | null; pickup_at: string | null; registration_number: string | null;
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null; client_email: string | null; payment_terms_days: number;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
};

export const BILTY_COPIES = [{ key: "consignor", label: "Consignor copy" }, { key: "consignee", label: "Consignee copy" }, { key: "office", label: "Office / driver copy" }] as const;
const PAYMENT = { to_pay: "TO PAY", paid: "PAID", on_account: "ON ACCOUNT" };
const date = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(v).length === 10 ? `${v}T00:00:00` : v)) : "—");
const amount = (v: number, decimals = 0) => new Intl.NumberFormat("en-PK", { minimumFractionDigits: decimals, maximumFractionDigits: 2 }).format(Number(v));
const sheet = "print-sheet bg-white p-8 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]";

/** One A4 page per selected copy. */
export function BiltySheets({ data, copies }: { data: Bilty; copies: string[] }) {
  const selected = BILTY_COPIES.filter((c) => copies.includes(c.key));
  return <>{selected.map((copy, index) => <article key={copy.key} className={`${sheet} mb-6 ${index < selected.length - 1 ? "page-break" : ""}`}>
    <Letterhead company={{ name: data.company_name, address: data.company_address, phone: data.company_phone, email: data.company_email, ntn: data.company_ntn, strn: data.company_strn }} docTitle="Bilty / Consignment Note" docNumber={data.consignment_number}
      right={<><p className="mt-1 text-xs text-[#46675e]">Date: <b>{date(data.created_at)}</b></p><p className="mt-1 inline-block rounded border border-[#153d34] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider">{copy.label}</p></>} />
    <section className="mt-5 grid grid-cols-2 gap-4 text-sm">
      <Box title="From (origin)"><p className="text-base font-black">{data.origin_city}</p><p className="text-xs text-[#46675e]">{data.origin_address ?? "—"}</p></Box>
      <Box title="To (destination)"><p className="text-base font-black">{data.destination_city}</p><p className="text-xs text-[#46675e]">{data.destination_address ?? "—"}</p></Box>
      <Box title="Consignor (sender)"><p className="font-black">{data.client_name}</p><p className="text-xs text-[#46675e]">{[data.client_code, data.client_contact, data.client_phone].filter(Boolean).join(" · ")}</p></Box>
      <Box title="Consignee (receiver)"><p className="font-black">{data.consignee_name ?? "As per consignor instructions"}</p><p className="text-xs text-[#46675e]">{data.consignee_phone ?? "—"}</p></Box>
    </section>
    <table className="mt-5 w-full border-collapse text-sm">
      <thead><tr className="bg-[#0f5448] text-left text-[11px] uppercase tracking-wider text-white"><th className="border border-[#0f5448] px-3 py-2">Description of goods</th><th className="border border-[#0f5448] px-3 py-2 text-center">Packages (nag)</th><th className="border border-[#0f5448] px-3 py-2 text-center">Weight</th><th className="border border-[#0f5448] px-3 py-2 text-right">Freight (PKR)</th></tr></thead>
      <tbody><tr><td className="border border-[#cfdcd7] px-3 py-3 font-semibold">{data.cargo_description}</td><td className="border border-[#cfdcd7] px-3 py-3 text-center">{data.packages ?? "—"}</td><td className="border border-[#cfdcd7] px-3 py-3 text-center">{Number(data.cargo_weight_tons)} t</td><td className="border border-[#cfdcd7] px-3 py-3 text-right font-black">{amount(data.freight_amount)}</td></tr></tbody>
    </table>
    <div className="mt-2 flex items-center justify-between gap-4 text-xs"><p className="text-[#46675e]">In words: <b className="text-[#153d34]">{rupeesInWords(data.freight_amount)}</b></p><p className="shrink-0 rounded-md border-2 border-[#ef6c3b] px-3 py-1 text-sm font-black text-[#ef6c3b]">{PAYMENT[data.payment_mode] ?? "ON ACCOUNT"}</p></div>
    <section className="mt-5 grid grid-cols-4 gap-3 text-xs">
      <Field label="Vehicle no." value={data.registration_number} /><Field label="Vehicle type" value={data.vehicle_type} /><Field label="Driver" value={data.driver_name} /><Field label="Driver phone" value={data.driver_phone} />
      <Field label="Order no." value={data.shipment_number} /><Field label="Load / trip" value={data.load_number} /><Field label="Pickup" value={date(data.pickup_at)} /><Field label="Expected delivery" value={date(data.eta)} />
    </section>
    {data.notes && <p className="mt-4 rounded-lg bg-[#f7faf9] p-3 text-xs"><b>Remarks:</b> {data.notes}</p>}
    <section className="mt-10 grid grid-cols-3 gap-6 text-center text-xs text-[#46675e]">{["Consignor signature", "Driver signature", "Receiver signature & stamp"].map((s) => <div key={s}><div className="h-12 border-b border-[#153d34]" /><p className="mt-1.5 font-semibold">{s}</p></div>)}</section>
    <p className="mt-6 border-t border-[#dce8e3] pt-3 text-[10px] leading-relaxed text-[#789088]">Goods are carried at owner&apos;s risk unless insured. The company is not responsible for leakage, breakage or loss due to improper packing. Please check goods at the time of delivery; claims are not accepted after the receiver signs. Computer-generated consignment note — {data.company_name}.</p>
  </article>)}</>;
}

/** A4 freight / sales-tax invoice. */
export function InvoiceSheet({ data }: { data: Invoice }) {
  const taxRate = Number(data.subtotal) ? Math.round((Number(data.tax_amount) / Number(data.subtotal)) * 1000) / 10 : 0;
  return <article className={sheet}>
    <Letterhead company={{ name: data.company_name, address: data.company_address, phone: data.company_phone, email: data.company_email, ntn: data.company_ntn, strn: data.company_strn }} docTitle={Number(data.tax_amount) > 0 ? "Sales Tax Invoice" : "Invoice"} docNumber={data.invoice_number}
      right={<div className="mt-1 space-y-0.5 text-xs text-[#46675e]"><p>Issue date: <b>{date(data.issued_on)}</b></p><p>Due date: <b>{date(data.due_on)}</b></p>{data.status === "paid" && <p className="mt-1 inline-block rounded border-2 border-emerald-600 px-2 py-0.5 text-[11px] font-black uppercase text-emerald-700">Paid {data.paid_at ? date(data.paid_at) : ""}</p>}{data.status === "void" && <p className="mt-1 inline-block rounded border-2 border-rose-600 px-2 py-0.5 text-[11px] font-black uppercase text-rose-700">Void</p>}</div>} />
    <section className="mt-5 grid grid-cols-2 gap-4 text-sm">
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">Bill to</p><p className="font-black">{data.client_name}</p><p className="text-xs text-[#46675e]">Customer code: {data.client_code}</p><p className="text-xs text-[#46675e]">{[data.client_contact, data.client_phone, data.client_email].filter(Boolean).join(" · ")}</p></div>
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">Shipment</p><p className="font-black">{data.origin_city} → {data.destination_city}</p><p className="text-xs text-[#46675e]">Bilty {data.consignment_number} · Order {data.shipment_number}</p><p className="text-xs text-[#46675e]">Vehicle {data.registration_number ?? "—"} · Delivered {date(data.delivered_at)}</p></div>
    </section>
    <table className="mt-5 w-full border-collapse text-sm">
      <thead><tr className="bg-[#0f5448] text-left text-[11px] uppercase tracking-wider text-white"><th className="border border-[#0f5448] px-3 py-2">#</th><th className="border border-[#0f5448] px-3 py-2">Description</th><th className="border border-[#0f5448] px-3 py-2 text-center">Qty / weight</th><th className="border border-[#0f5448] px-3 py-2 text-right">Amount (PKR)</th></tr></thead>
      <tbody><tr>
        <td className="border border-[#cfdcd7] px-3 py-3">1</td>
        <td className="border border-[#cfdcd7] px-3 py-3"><p className="font-semibold">Freight charges — {data.origin_city} to {data.destination_city}</p><p className="text-xs text-[#46675e]">{data.cargo_description}</p></td>
        <td className="border border-[#cfdcd7] px-3 py-3 text-center">{data.packages ? `${data.packages} pkgs · ` : ""}{Number(data.cargo_weight_tons)} t</td>
        <td className="border border-[#cfdcd7] px-3 py-3 text-right font-semibold">{amount(data.subtotal, 2)}</td>
      </tr></tbody>
    </table>
    <div className="mt-4 flex justify-end"><table className="w-72 text-sm"><tbody>
      <tr><td className="py-1 text-[#46675e]">Subtotal</td><td className="py-1 text-right font-semibold">{amount(data.subtotal, 2)}</td></tr>
      <tr><td className="py-1 text-[#46675e]">Sales tax{taxRate ? ` (${taxRate}%)` : ""}</td><td className="py-1 text-right font-semibold">{amount(data.tax_amount, 2)}</td></tr>
      <tr className="border-t-2 border-[#0f5448]"><td className="py-2 font-black">Total payable</td><td className="py-2 text-right text-lg font-black text-[#0f5448]">PKR {amount(data.total_amount, 2)}</td></tr>
    </tbody></table></div>
    <p className="mt-2 rounded-lg bg-[#f7faf9] px-3 py-2 text-xs">Amount in words: <b>{rupeesInWords(data.total_amount)}</b></p>
    <section className="mt-6 grid grid-cols-2 gap-6 text-xs text-[#46675e]">
      <div><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">Payment terms</p><p>Payable within {data.payment_terms_days} days of the issue date (by {date(data.due_on)}). Please quote invoice no. <b>{data.invoice_number}</b> with your payment.</p><p className="mt-2">Bank: ____________________ &nbsp; Account title: {data.company_name}</p><p>Account / IBAN: ________________________________</p></div>
      <div className="flex flex-col justify-end text-center"><div className="h-12 border-b border-[#153d34]" /><p className="mt-1.5 font-semibold">Authorised signature & stamp</p></div>
    </section>
    <p className="mt-6 border-t border-[#dce8e3] pt-3 text-[10px] text-[#789088]">Computer-generated invoice by {data.company_name}. Tax figures are shown as recorded; confirm the applicable provincial sales tax on services (PRA / SRB / KPRA / BRA) with your tax advisor.</p>
  </article>;
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{title}</p>{children}</div>;
}
function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return <div className="rounded-md border border-[#e3ece8] px-2.5 py-2"><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{label}</p><p className="mt-0.5 truncate font-bold">{value || "—"}</p></div>;
}
