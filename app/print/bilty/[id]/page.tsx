"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";
import { rupeesInWords } from "@/lib/amount-words";
import { Letterhead, PrintFrame } from "@/components/print/print-frame";

type Bilty = {
  shipment_number: string; consignment_number: string; origin_city: string; origin_address: string | null; destination_city: string; destination_address: string | null;
  cargo_description: string; cargo_weight_tons: number; freight_amount: number; status: string; pickup_at: string | null; eta: string | null; notes: string | null; created_at: string;
  consignee_name: string | null; consignee_phone: string | null; packages: number | null; payment_mode: "to_pay" | "paid" | "on_account";
  client_name: string; client_code: string; client_contact: string | null; client_phone: string | null;
  registration_number: string | null; vehicle_type: string | null; driver_name: string | null; driver_phone: string | null; driver_license: string | null; load_number: string | null;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
};
const COPIES = [{ key: "consignor", label: "Consignor copy" }, { key: "consignee", label: "Consignee copy" }, { key: "office", label: "Office / driver copy" }] as const;
const PAYMENT = { to_pay: "TO PAY", paid: "PAID", on_account: "ON ACCOUNT" };
const date = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v)) : "—");
const money = (v: number) => new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(Number(v));

export default function BiltyPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Bilty | null>(null);
  const [error, setError] = useState("");
  const [copies, setCopies] = useState<string[]>(COPIES.map((c) => c.key));
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Bilty>(`/api/print/bilty/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load bilty"); } }, 0); return () => clearTimeout(t); }, [id]);

  const toggle = (key: string) => setCopies((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]));
  const selected = COPIES.filter((c) => copies.includes(c.key));
  return <PrintFrame title={data ? `Bilty ${data.consignment_number}` : "Bilty"} hint="Choose copies, then Print or Save as PDF (A4)"
    controls={<div className="flex flex-wrap gap-2">{COPIES.map((c) => <label key={c.key} className="flex items-center gap-1.5 rounded-lg border border-[#dce8e3] px-2 py-1.5 text-xs font-bold text-[#45665d]"><input type="checkbox" checked={copies.includes(c.key)} onChange={() => toggle(c.key)} className="accent-[#0f5448]" />{c.label}</label>)}</div>}>
    {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      : !data ? <p className="flex items-center gap-2 p-6 text-sm text-[#789088]"><RefreshCw size={16} className="animate-spin" />Loading bilty…</p>
      : !selected.length ? <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">Select at least one copy to print.</p>
      : selected.map((copy, index) => <article key={copy.key} className={`print-sheet mb-6 bg-white p-8 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)] ${index < selected.length - 1 ? "page-break" : ""}`}>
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
          <tbody><tr><td className="border border-[#cfdcd7] px-3 py-3 font-semibold">{data.cargo_description}</td><td className="border border-[#cfdcd7] px-3 py-3 text-center">{data.packages ?? "—"}</td><td className="border border-[#cfdcd7] px-3 py-3 text-center">{Number(data.cargo_weight_tons)} t</td><td className="border border-[#cfdcd7] px-3 py-3 text-right font-black">{money(data.freight_amount)}</td></tr></tbody>
        </table>
        <div className="mt-2 flex items-center justify-between gap-4 text-xs"><p className="text-[#46675e]">In words: <b className="text-[#153d34]">{rupeesInWords(data.freight_amount)}</b></p><p className="shrink-0 rounded-md border-2 border-[#ef6c3b] px-3 py-1 text-sm font-black text-[#ef6c3b]">{PAYMENT[data.payment_mode] ?? "ON ACCOUNT"}</p></div>

        <section className="mt-5 grid grid-cols-4 gap-3 text-xs">
          <Field label="Vehicle no." value={data.registration_number} /><Field label="Vehicle type" value={data.vehicle_type} /><Field label="Driver" value={data.driver_name} /><Field label="Driver phone" value={data.driver_phone} />
          <Field label="Order no." value={data.shipment_number} /><Field label="Load / trip" value={data.load_number} /><Field label="Pickup" value={date(data.pickup_at)} /><Field label="Expected delivery" value={date(data.eta)} />
        </section>
        {data.notes && <p className="mt-4 rounded-lg bg-[#f7faf9] p-3 text-xs"><b>Remarks:</b> {data.notes}</p>}

        <section className="mt-10 grid grid-cols-3 gap-6 text-center text-xs text-[#46675e]">{["Consignor signature", "Driver signature", "Receiver signature & stamp"].map((s) => <div key={s}><div className="h-12 border-b border-[#153d34]" /><p className="mt-1.5 font-semibold">{s}</p></div>)}</section>
        <p className="mt-6 border-t border-[#dce8e3] pt-3 text-[10px] leading-relaxed text-[#789088]">Goods are carried at owner&apos;s risk unless insured. The company is not responsible for leakage, breakage or loss due to improper packing. Please check goods at the time of delivery; claims are not accepted after the receiver signs. Computer-generated consignment note — {data.company_name}.</p>
      </article>)}
  </PrintFrame>;
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#ef6c3b]">{title}</p>{children}</div>;
}
function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return <div className="rounded-md border border-[#e3ece8] px-2.5 py-2"><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{label}</p><p className="mt-0.5 truncate font-bold">{value || "—"}</p></div>;
}
