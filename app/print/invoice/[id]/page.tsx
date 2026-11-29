"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";
import { rupeesInWords } from "@/lib/amount-words";
import { Letterhead, PrintFrame } from "@/components/print/print-frame";

type Invoice = {
  invoice_number: string; subtotal: number; tax_amount: number; total_amount: number; status: string; issued_on: string; due_on: string; paid_at: string | null;
  shipment_number: string; consignment_number: string; origin_city: string; destination_city: string; cargo_description: string; cargo_weight_tons: number; packages: number | null;
  delivered_at: string | null; pickup_at: string | null; registration_number: string | null;
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null; client_email: string | null; payment_terms_days: number;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
};
const date = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(v).length === 10 ? `${v}T00:00:00` : v)) : "—");
const money = (v: number) => new Intl.NumberFormat("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v));

export default function InvoicePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Invoice>(`/api/print/invoice/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load invoice"); } }, 0); return () => clearTimeout(t); }, [id]);
  const taxRate = data && Number(data.subtotal) ? Math.round((Number(data.tax_amount) / Number(data.subtotal)) * 1000) / 10 : 0;

  return <PrintFrame title={data ? `Invoice ${data.invoice_number}` : "Invoice"} hint="Print or Save as PDF (A4)">
    {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      : !data ? <p className="flex items-center gap-2 p-6 text-sm text-[#789088]"><RefreshCw size={16} className="animate-spin" />Loading invoice…</p>
      : <article className="print-sheet bg-white p-8 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]">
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
            <td className="border border-[#cfdcd7] px-3 py-3 text-right font-semibold">{money(data.subtotal)}</td>
          </tr></tbody>
        </table>

        <div className="mt-4 flex justify-end"><table className="w-72 text-sm"><tbody>
          <tr><td className="py-1 text-[#46675e]">Subtotal</td><td className="py-1 text-right font-semibold">{money(data.subtotal)}</td></tr>
          <tr><td className="py-1 text-[#46675e]">Sales tax{taxRate ? ` (${taxRate}%)` : ""}</td><td className="py-1 text-right font-semibold">{money(data.tax_amount)}</td></tr>
          <tr className="border-t-2 border-[#0f5448]"><td className="py-2 font-black">Total payable</td><td className="py-2 text-right text-lg font-black text-[#0f5448]">PKR {money(data.total_amount)}</td></tr>
        </tbody></table></div>
        <p className="mt-2 rounded-lg bg-[#f7faf9] px-3 py-2 text-xs">Amount in words: <b>{rupeesInWords(data.total_amount)}</b></p>

        <section className="mt-6 grid grid-cols-2 gap-6 text-xs text-[#46675e]">
          <div><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">Payment terms</p><p>Payable within {data.payment_terms_days} days of the issue date (by {date(data.due_on)}). Please quote invoice no. <b>{data.invoice_number}</b> with your payment.</p><p className="mt-2">Bank: ____________________ &nbsp; Account title: {data.company_name}</p><p>Account / IBAN: ________________________________</p></div>
          <div className="flex flex-col justify-end text-center"><div className="h-12 border-b border-[#153d34]" /><p className="mt-1.5 font-semibold">Authorised signature & stamp</p></div>
        </section>
        <p className="mt-6 border-t border-[#dce8e3] pt-3 text-[10px] text-[#789088]">Computer-generated invoice by {data.company_name}. Tax figures are shown as recorded; confirm the applicable provincial sales tax on services (PRA / SRB / KPRA / BRA) with your tax advisor.</p>
      </article>}
  </PrintFrame>;
}
