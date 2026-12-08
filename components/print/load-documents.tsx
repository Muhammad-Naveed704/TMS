"use client";

import { useRef, useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { printNode } from "@/lib/print-node";
import { label } from "@/lib/labels";
import { rupeesInWords } from "@/lib/amount-words";
import { useLanguage } from "@/components/i18n/language-provider";
import { Letterhead } from "./print-frame";
import { PrintLangPicker, printText, type PrintLang } from "./documents";

export type LoadShipmentDetail = {
  id: string; shipment_number: string; consignment_number: string; status: string; progress: number;
  origin_city: string; origin_address: string | null; destination_city: string; destination_address: string | null;
  cargo_description: string; cargo_weight_tons: number; packages: number | null; freight_amount: number; payment_mode: "to_pay" | "paid" | "on_account";
  consignee_name: string | null; consignee_phone: string | null; pickup_at: string | null; eta: string | null; delivered_at: string | null; notes: string | null;
  client_name: string; client_phone: string | null;
};
export type LoadExpense = {
  id: string; expense_number: string; category: string; vendor: string | null; amount: number; status: "paid" | "pending" | "rejected"; liters: number | null;
  incurred_at: string; receipt_number: string | null; notes: string | null;
  created_at: string; updated_at: string | null; approved_at: string | null;
  created_by_name: string | null; updated_by_name: string | null; approved_by_name: string | null; slip_count: number;
};
/** Words for expense categories (codes come from the API). */
export const EXPENSE_LABELS: Record<string, string> = { fuel: "Diesel / fuel", toll: "Toll", driver: "Driver (food / allowance)", parking: "Parking", maintenance: "Repair on the way", challan: "Route challan", insurance: "Insurance", other: "Other" };
export type LoadInvoice = { id: string; invoice_number: string; status: string; total_amount: number; issued_on: string; client_name: string };
export type LoadDetail = {
  id: string; load_number: string; status: "planned" | "in_transit" | "completed" | "cancelled";
  origin_city: string; destination_city: string; planned_departure_at: string | null; departed_at: string | null; completed_at: string | null;
  notes: string | null; created_at: string; updated_at: string;
  driver_advance: number; driver_advance_note: string | null; driver_advance_at: string | null; driver_advance_by_name: string | null;
  vehicle_id: string; registration_number: string; vehicle_make: string; vehicle_model: string; vehicle_type: string; capacity_tons: number; odometer_km: number;
  driver_id: string; driver_name: string; driver_phone: string; driver_cnic: string | null; driver_license: string; driver_code: string;
  company_name: string; company_address: string | null; company_phone: string | null; company_email: string | null; company_ntn: string | null; company_strn: string | null;
  shipments: LoadShipmentDetail[]; expenses: LoadExpense[]; invoices: LoadInvoice[];
};
export type LoadDocKind = "loading_slip" | "trip_sheet" | "trip_summary" | "expense_challan";
export const LOAD_DOCS: Record<LoadDocKind, { title: string; code: string }> = {
  loading_slip: { title: "Loading slip", code: "LS" },
  trip_sheet: { title: "Driver trip sheet", code: "TS" },
  trip_summary: { title: "Trip summary", code: "TR" },
  expense_challan: { title: "Expense challan", code: "EC" },
};

const dt = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(v)) : "—");
const d = (v: string | null) => (v ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(v).length === 10 ? `${v}T00:00:00` : v)) : "—");
const amt = (v: number, dec = 0) => new Intl.NumberFormat("en-PK", { minimumFractionDigits: dec, maximumFractionDigits: 2 }).format(Number(v ?? 0));
const sheet = "print-sheet bg-white p-7 text-[#153d34] shadow-[0_10px_40px_rgba(15,84,72,.12)]";
const th = "border border-[#0f5448] px-2 py-1.5 text-[10px] uppercase tracking-wider";
const td = "border border-[#cfdcd7] px-2 py-1.5 align-top";
const active = (l: LoadDetail) => l.shipments.filter((s) => s.status !== "cancelled");
const weightOf = (l: LoadDetail) => active(l).reduce((sum, s) => sum + Number(s.cargo_weight_tons), 0);
const freightOf = (l: LoadDetail) => active(l).reduce((sum, s) => sum + Number(s.freight_amount), 0);
const expensesOf = (l: LoadDetail) => l.expenses.filter((e) => e.status !== "rejected").reduce((sum, e) => sum + Number(e.amount), 0);
/** Drop-off order: cities in the order their first shipment was added. */
export const stopsOf = (l: LoadDetail) => [...new Set(active(l).map((s) => s.destination_city))];
const sheetProps = (lang: PrintLang) => ({ dir: lang === "ur" ? "rtl" : "ltr", lang: lang === "ur" ? "ur" : "en" }) as const;

function Info({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return <div className="rounded-md border border-[#e3ece8] px-2 py-1.5"><p className="text-[8px] font-bold uppercase tracking-wider text-[#789088]">{k}</p><p className="mt-0.5 truncate text-[11px] font-bold">{v || "—"}</p></div>;
}
function Signatures({ items, L }: { items: string[]; L: ReturnType<typeof printText>["L"] }) {
  return <section className="mt-8 grid gap-4 text-center text-[11px] text-[#46675e]" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>{items.map((s) => <div key={s}><div className="h-9 border-b border-[#153d34]" /><p className="mt-1 font-semibold">{L(s)}</p></div>)}</section>;
}
function Head({ l, lang, kind, right }: { l: LoadDetail; lang: PrintLang; kind: LoadDocKind; right?: React.ReactNode }) {
  const { L } = printText(lang);
  return <Letterhead company={{ name: l.company_name, address: l.company_address, phone: l.company_phone, email: l.company_email, ntn: l.company_ntn, strn: l.company_strn }}
    docTitle={L(LOAD_DOCS[kind].title)} docNumber={`${LOAD_DOCS[kind].code}-${l.load_number.replace(/^LD-/, "")}`}
    right={<><p className="mt-1 text-xs text-[#46675e]">{L("Load")}: <b>{l.load_number}</b></p><p className="text-xs text-[#46675e]">{L("Printed")}: <b>{dt(new Date().toISOString())}</b></p>{right}</>} />;
}
function TruckDriver({ l, lang }: { l: LoadDetail; lang: PrintLang }) {
  const { L } = printText(lang);
  return <section className="mt-4 grid grid-cols-4 gap-2">
    <Info k={L("Vehicle no.")} v={l.registration_number} /><Info k={L("Vehicle")} v={`${l.vehicle_make} ${l.vehicle_model}`} /><Info k={L("Vehicle type")} v={l.vehicle_type} /><Info k={L("Capacity")} v={`${amt(l.capacity_tons, 2)} t`} />
    <Info k={L("Driver")} v={l.driver_name} /><Info k={L("Driver phone")} v={l.driver_phone} /><Info k={L("Licence no.")} v={l.driver_license} /><Info k={L("CNIC")} v={l.driver_cnic} />
  </section>;
}

/** Given at loading time: what goes on the truck, checked by the loading in-charge and the driver. */
export function LoadingSlipSheet({ l, lang = "en" }: { l: LoadDetail; lang?: PrintLang }) {
  const { L } = printText(lang);
  const rows = active(l); const weight = weightOf(l);
  return <article {...sheetProps(lang)} className={sheet}>
    <Head l={l} lang={lang} kind="loading_slip" />
    <section className="mt-4 grid grid-cols-3 gap-2">
      <Info k={L("Loading at")} v={l.origin_city} /><Info k={L("Drop-off stops")} v={stopsOf(l).join(" → ")} /><Info k={L("Planned departure")} v={dt(l.planned_departure_at)} />
    </section>
    <TruckDriver l={l} lang={lang} />
    <table className="mt-4 w-full border-collapse text-[11px]">
      <thead><tr className="bg-[#0f5448] text-white"><th className={`${th} w-8 text-center`}>#</th><th className={`${th} text-start`}>{L("Bilty / shipment")}</th><th className={`${th} text-start`}>{L("Description of goods")}</th><th className={`${th} text-start`}>{L("Unload at")}</th><th className={`${th} text-center`}>{L("Packages (nag)")}</th><th className={`${th} text-center`}>{L("Weight")}</th><th className={`${th} w-14 text-center`}>{L("Loaded")}</th></tr></thead>
      <tbody>{rows.map((s, i) => <tr key={s.id}>
        <td className={`${td} text-center`}>{i + 1}</td>
        <td className={td}><b>{s.consignment_number}</b><span className="block text-[9px] text-[#54736b]">{s.shipment_number} · {s.client_name}</span></td>
        <td className={td}>{s.cargo_description || "—"}</td>
        <td className={td}><b>{s.destination_city}</b>{s.consignee_name && <span className="block text-[9px] text-[#54736b]">{s.consignee_name}</span>}</td>
        <td className={`${td} text-center`}>{s.packages ?? "—"}</td>
        <td className={`${td} text-center font-bold`}>{amt(s.cargo_weight_tons, 2)} t</td>
        <td className={`${td} text-center`}><span className="inline-block size-4 rounded border-[1.5px] border-[#153d34]" /></td>
      </tr>)}</tbody>
      <tfoot><tr className="bg-[#f2f7f5] font-black"><td className={td} colSpan={4}>{L("Total")}</td><td className={`${td} text-center`}>{rows.reduce((sum, s) => sum + Number(s.packages ?? 0), 0) || "—"}</td><td className={`${td} text-center`}>{amt(weight, 2)} t</td><td className={`${td} text-center text-[10px]`}>{Math.round((weight / Math.max(Number(l.capacity_tons), 0.01)) * 100)}%</td></tr></tfoot>
    </table>
    <section className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-2 text-[9px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Before the truck leaves")}</p>
        {["Goods counted and match the bilties", "Load tied and covered (tarpaulin)", "Weight within truck capacity", "Driver has bilty copies and trip sheet", "Truck papers and licence with driver"].map((c) => <p key={c} className="flex items-center gap-2 py-0.5"><span className="inline-block size-3.5 shrink-0 rounded border-[1.5px] border-[#153d34]" />{L(c)}</p>)}
      </div>
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="mb-2 text-[9px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Remarks")}</p><p className="min-h-[70px] whitespace-pre-wrap text-[11px]">{l.notes || ""}</p></div>
    </section>
    <Signatures L={L} items={["Loading in-charge", "Driver signature", "Gate / security"]} />
  </article>;
}

/** Given to the driver at trip start: stops in order, who receives, phone numbers, cash to collect, blank log. */
export function TripSheet({ l, lang = "en" }: { l: LoadDetail; lang?: PrintLang }) {
  const { L } = printText(lang);
  const rows = active(l);
  const collect = rows.filter((s) => s.payment_mode === "to_pay").reduce((sum, s) => sum + Number(s.freight_amount), 0);
  return <article {...sheetProps(lang)} className={sheet}>
    <Head l={l} lang={lang} kind="trip_sheet" right={collect > 0 ? <p className="mt-1 inline-block rounded border-2 border-[#ef6c3b] px-2 py-0.5 text-[10px] font-black uppercase text-[#ef6c3b]">{L("Collect")}: Rs {amt(collect)}</p> : undefined} />
    <TruckDriver l={l} lang={lang} />
    <section className="mt-3 grid grid-cols-4 gap-2">
      <Info k={L("From")} v={l.origin_city} /><Info k={L("Route")} v={[l.origin_city, ...stopsOf(l)].join(" → ")} /><Info k={L("Left at")} v={dt(l.departed_at ?? l.planned_departure_at)} /><Info k={L("Odometer at start")} v={l.odometer_km ? `${amt(l.odometer_km)} km` : "________"} />
    </section>
    <h3 className="mt-5 text-[11px] font-black uppercase tracking-wider text-[#0f5448]">{L("Drop-off list")}</h3>
    <table className="mt-1.5 w-full border-collapse text-[11px]">
      <thead><tr className="bg-[#0f5448] text-white"><th className={`${th} w-8 text-center`}>#</th><th className={`${th} text-start`}>{L("Deliver to")}</th><th className={`${th} text-start`}>{L("Address")}</th><th className={`${th} text-start`}>{L("Bilty / goods")}</th><th className={`${th} text-end`}>{L("Collect (PKR)")}</th><th className={`${th} w-24 text-center`}>{L("Received by")}</th></tr></thead>
      <tbody>{rows.map((s, i) => <tr key={s.id}>
        <td className={`${td} text-center`}>{i + 1}</td>
        <td className={td}><b>{s.consignee_name || s.client_name}</b><span className="block text-[10px] font-semibold">{s.consignee_phone || s.client_phone || "—"}</span></td>
        <td className={td}><b>{s.destination_city}</b><span className="block text-[9px] text-[#54736b]">{s.destination_address || "—"}</span></td>
        <td className={td}><b>{s.consignment_number}</b><span className="block text-[9px] text-[#54736b]">{s.cargo_description} · {amt(s.cargo_weight_tons, 2)} t{s.packages ? ` · ${s.packages} nag` : ""}</span></td>
        <td className={`${td} text-end font-black`}>{s.payment_mode === "to_pay" ? amt(s.freight_amount) : <span className="text-[9px] font-bold uppercase text-[#789088]">{L(label("payment", s.payment_mode))}</span>}</td>
        <td className={td} />
      </tr>)}</tbody>
      {collect > 0 && <tfoot><tr className="bg-[#fff4ee] font-black"><td className={td} colSpan={4}>{L("Total cash to collect")} <span className="ms-1 text-[9px] font-semibold text-[#46675e]" dir="ltr">({rupeesInWords(collect)})</span></td><td className={`${td} text-end`}>{amt(collect)}</td><td className={td} /></tr></tfoot>}
    </table>
    <h3 className="mt-5 text-[11px] font-black uppercase tracking-wider text-[#0f5448]">{L("Trip expenses (fill on the way)")}</h3>
    <table className="mt-1.5 w-full border-collapse text-[11px]">
      <thead><tr className="bg-[#f2f7f5] text-[#153d34]"><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Date")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Diesel / toll / food / other")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Place")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-end text-[9px] uppercase">{L("Amount")}</th></tr></thead>
      <tbody>{Array.from({ length: 6 }, (_, i) => <tr key={i}>{Array.from({ length: 4 }, (_, j) => <td key={j} className="h-6 border border-[#cfdcd7]" />)}</tr>)}</tbody>
    </table>
    <section className="mt-3 grid grid-cols-3 gap-2"><Info k={L("Odometer at end")} v="________" /><Info k={L("Advance given")} v={Number(l.driver_advance) > 0 ? `Rs ${amt(l.driver_advance)}` : "Rs ________"} /><Info k={L("Office phone")} v={l.company_phone} /></section>
    {l.notes && <p className="mt-3 rounded-lg bg-[#f7faf9] p-2.5 text-[11px]"><b>{L("Remarks:")}</b> {l.notes}</p>}
    <Signatures L={L} items={["Dispatcher", "Driver signature"]} />
  </article>;
}

/**
 * Expense challan (voucher) of one trip: every expense with who entered and approved it, paid / waiting totals,
 * cash advance and settlement lines, and signatures — for accounts and the driver to settle the trip.
 */
export function ExpenseChallanSheet({ l, lang = "en" }: { l: LoadDetail; lang?: PrintLang }) {
  const { L } = printText(lang);
  const sum = (status: string) => l.expenses.filter((e) => e.status === status).reduce((s, e) => s + Number(e.amount), 0);
  const paid = sum("paid"); const pending = sum("pending"); const rejected = sum("rejected");
  const byCat = Object.entries(l.expenses.filter((e) => e.status !== "rejected").reduce<Record<string, number>>((acc, e) => { acc[e.category] = (acc[e.category] ?? 0) + Number(e.amount); return acc; }, {}));
  const fuelLiters = l.expenses.filter((e) => e.category === "fuel" && e.status !== "rejected").reduce((s, e) => s + Number(e.liters ?? 0), 0);
  const statusText = (s: string) => (s === "paid" ? L("Paid") : s === "pending" ? L("Waiting for approval") : L("Rejected"));
  return <article {...sheetProps(lang)} className={sheet}>
    <Head l={l} lang={lang} kind="expense_challan" right={<p className="mt-1 inline-block rounded border border-[#153d34] px-2 py-0.5 text-[10px] font-black uppercase">{L(label("load", l.status) || l.status)}</p>} />
    <section className="mt-4 grid grid-cols-4 gap-2">
      <Info k={L("Vehicle no.")} v={l.registration_number} /><Info k={L("Driver")} v={`${l.driver_name} · ${l.driver_code}`} /><Info k={L("Route")} v={[l.origin_city, ...stopsOf(l)].join(" → ")} /><Info k={L("Trip dates")} v={`${d(l.departed_at ?? l.planned_departure_at)} – ${d(l.completed_at)}`} />
    </section>
    <section className="mt-3 grid grid-cols-4 gap-2 text-center">
      {[[L("Paid"), paid, "text-[#0f5448]"], [L("Waiting for approval"), pending, "text-[#b45309]"], [L("Rejected"), rejected, "text-[#9aaea8]"], [L("Total to settle"), paid + pending, "text-[#153d34]"]].map(([k, v, c], i) => <div key={i} className={`rounded-lg border p-2.5 ${i === 3 ? "border-2 border-[#0f5448]" : "border-[#cfdcd7]"}`}><p className="text-[8.5px] font-bold uppercase tracking-wider text-[#789088]">{k}</p><p className={`mt-0.5 text-base font-black ${c}`}>Rs {amt(Number(v))}</p></div>)}
    </section>
    <table className="mt-4 w-full border-collapse text-[10.5px]">
      <thead><tr className="bg-[#0f5448] text-white"><th className={`${th} w-7 text-center`}>#</th><th className={`${th} text-start`}>{L("Date")}</th><th className={`${th} text-start`}>{L("Expense")}</th><th className={`${th} text-start`}>{L("Paid to / place")}</th><th className={`${th} text-start`}>{L("Slip / challan no.")}</th><th className={`${th} text-start`}>{L("Entered / approved by")}</th><th className={`${th} text-start`}>{L("Status")}</th><th className={`${th} text-end`}>{L("Amount")}</th></tr></thead>
      <tbody>{l.expenses.length ? l.expenses.map((e, i) => <tr key={e.id} className={e.status === "rejected" ? "text-[#9aaea8]" : ""}>
        <td className={`${td} text-center`}>{i + 1}</td>
        <td className={td}>{dt(e.incurred_at)}</td>
        <td className={td}><b className={e.status === "rejected" ? "line-through" : ""}>{L(EXPENSE_LABELS[e.category] ?? e.category)}</b><span className="block text-[9px] text-[#54736b]">{e.expense_number}{e.liters ? ` · ${amt(e.liters)} L` : ""}</span></td>
        <td className={td}>{e.vendor || "—"}</td>
        <td className={td}>{e.receipt_number || "—"}{e.slip_count > 0 && <span className="block text-[9px] font-bold text-[#0f5448]">{e.slip_count} {L("photo(s)")}</span>}</td>
        <td className={td}>{e.created_by_name || "—"}{e.approved_by_name && <span className="block text-[9px] text-[#54736b]">✓ {e.approved_by_name}</span>}</td>
        <td className={td}><span className={`text-[9px] font-black uppercase ${e.status === "paid" ? "text-[#0f5448]" : e.status === "pending" ? "text-[#b45309]" : ""}`}>{statusText(e.status)}</span></td>
        <td className={`${td} text-end font-bold ${e.status === "rejected" ? "line-through" : ""}`}>{amt(e.amount)}</td>
      </tr>) : <tr><td className={`${td} py-4 text-center text-[#789088]`} colSpan={8}>{L("No expenses recorded for this trip.")}</td></tr>}</tbody>
      {l.expenses.length > 0 && <tfoot><tr className="bg-[#f2f7f5] font-black"><td className={td} colSpan={7}>{L("Total (paid + waiting)")} <span className="ms-1 text-[9px] font-semibold text-[#46675e]" dir="ltr">({rupeesInWords(paid + pending)})</span></td><td className={`${td} text-end`}>{amt(paid + pending)}</td></tr></tfoot>}
    </table>
    <section className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
      <div className="rounded-lg border border-[#cfdcd7] p-3">
        <p className="mb-2 text-[9px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("By type")}</p>
        {byCat.length ? byCat.map(([cat, v]) => <p key={cat} className="flex justify-between border-b border-dashed border-[#e3ece8] py-1 last:border-0"><span>{L(EXPENSE_LABELS[cat] ?? cat)}{cat === "fuel" && fuelLiters ? ` (${amt(fuelLiters)} L)` : ""}</span><b>Rs {amt(v)}</b></p>) : <p className="text-[#789088]">—</p>}
      </div>
      <div className="rounded-lg border border-[#cfdcd7] p-3">
        <p className="mb-2 text-[9px] font-black uppercase tracking-wider text-[#ef6c3b]">{L("Driver settlement")}</p>
        {(() => {
          const advance = Number(l.driver_advance ?? 0); const spent = paid + pending; const balance = advance - spent;
          const rows: [string, string][] = [
            ["Advance given to driver", advance > 0 ? `Rs ${amt(advance)}` : "Rs ________"],
            ["Expenses (paid + waiting)", `Rs ${amt(spent)}`],
            [advance > 0 ? (balance >= 0 ? "Driver returns to office" : "Office pays driver") : "Balance (return / pay)", advance > 0 ? `Rs ${amt(Math.abs(balance))}` : "Rs ________"],
          ];
          return rows.map(([k, v], i) => <p key={k} className={`flex justify-between border-b border-dashed border-[#e3ece8] py-1.5 last:border-0 ${i === 2 && advance > 0 ? "font-black text-[#0f5448]" : ""}`}><span>{L(k)}</span><b>{v}</b></p>);
        })()}
        {l.driver_advance_by_name && <p className="mt-1 text-[9px] text-[#789088]">{L("Advance by")} {l.driver_advance_by_name} · {dt(l.driver_advance_at)}{l.driver_advance_note ? ` · ${l.driver_advance_note}` : ""}</p>}
      </div>
    </section>
    <Signatures L={L} items={["Driver signature", "Prepared by", "Approved by (accounts)"]} />
  </article>;
}

/** After the trip: what was delivered, money in, money out, profit. */
export function TripSummarySheet({ l, lang = "en" }: { l: LoadDetail; lang?: PrintLang }) {
  const { L } = printText(lang);
  const rows = l.shipments; const freight = freightOf(l); const expenses = expensesOf(l); const profit = freight - expenses;
  const missing = active(l).filter((s) => Number(s.freight_amount) <= 0).length;
  const hours = l.departed_at && l.completed_at ? Math.max(0, (new Date(l.completed_at).getTime() - new Date(l.departed_at).getTime()) / 3_600_000) : null;
  return <article {...sheetProps(lang)} className={sheet}>
    <Head l={l} lang={lang} kind="trip_summary" right={<p className="mt-1 inline-block rounded border border-[#153d34] px-2 py-0.5 text-[10px] font-black uppercase">{L(label("load", l.status) || l.status)}</p>} />
    <TruckDriver l={l} lang={lang} />
    <section className="mt-3 grid grid-cols-4 gap-2">
      <Info k={L("Route")} v={[l.origin_city, ...stopsOf(l)].join(" → ")} /><Info k={L("Left at")} v={dt(l.departed_at)} /><Info k={L("Completed")} v={dt(l.completed_at)} /><Info k={L("Trip time")} v={hours === null ? "—" : `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m`} />
    </section>
    <section className="mt-4 grid grid-cols-3 gap-2 text-center">
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{L("Charges")}</p><p className="mt-1 text-lg font-black">Rs {amt(freight)}</p></div>
      <div className="rounded-lg border border-[#cfdcd7] p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{L("Expenses")}</p><p className="mt-1 text-lg font-black text-[#df5d2d]">Rs {amt(expenses)}</p></div>
      <div className={`rounded-lg border-2 p-3 ${profit < 0 ? "border-rose-400" : "border-[#0f5448]"}`}><p className="text-[9px] font-bold uppercase tracking-wider text-[#789088]">{profit < 0 ? L("Loss") : L("Profit")}</p><p className={`mt-1 text-lg font-black ${profit < 0 ? "text-rose-600" : "text-[#0f5448]"}`}>Rs {amt(Math.abs(profit))}</p></div>
    </section>
    <h3 className="mt-5 text-[11px] font-black uppercase tracking-wider text-[#0f5448]">{L("Shipments")}</h3>
    <table className="mt-1.5 w-full border-collapse text-[11px]">
      <thead><tr className="bg-[#0f5448] text-white"><th className={`${th} text-start`}>{L("Bilty")}</th><th className={`${th} text-start`}>{L("Client")}</th><th className={`${th} text-start`}>{L("To")}</th><th className={`${th} text-center`}>{L("Weight")}</th><th className={`${th} text-start`}>{L("Status")}</th><th className={`${th} text-start`}>{L("Delivered")}</th><th className={`${th} text-end`}>{L("Charges")}</th></tr></thead>
      <tbody>{rows.map((s) => <tr key={s.id} className={s.status === "cancelled" ? "text-[#9aaea8] line-through" : ""}>
        <td className={td}><b>{s.consignment_number}</b></td><td className={td}>{s.client_name}</td><td className={td}>{s.destination_city}</td>
        <td className={`${td} text-center`}>{amt(s.cargo_weight_tons, 2)} t</td><td className={td}>{L(label("shipment", s.status))}</td><td className={td}>{dt(s.delivered_at)}</td><td className={`${td} text-end font-bold`}>{Number(s.freight_amount) > 0 || s.status === "cancelled" ? amt(s.freight_amount) : <span className="text-[9px] font-black uppercase text-[#c2531f]">{L("Not entered")}</span>}</td>
      </tr>)}</tbody>
    </table>
    {missing > 0 && <p className="mt-2 rounded-lg border border-[#f3c9ad] bg-[#fff6f0] px-2.5 py-1.5 text-[10px] font-semibold text-[#9a3d12]">{L("Charges were not entered for {count} bilty, so the totals above are incomplete.", { count: missing })}</p>}
    <h3 className="mt-5 text-[11px] font-black uppercase tracking-wider text-[#0f5448]">{L("Trip expenses")}</h3>
    {l.expenses.length ? <table className="mt-1.5 w-full border-collapse text-[11px]">
      <thead><tr className="bg-[#f2f7f5]"><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Date")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Expense no.")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Type")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Vendor")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-start text-[9px] uppercase">{L("Status")}</th><th className="border border-[#cfdcd7] px-2 py-1 text-end text-[9px] uppercase">{L("Amount")}</th></tr></thead>
      <tbody>{l.expenses.map((e) => <tr key={e.id} className={e.status === "rejected" ? "text-[#9aaea8] line-through" : ""}><td className={td}>{d(e.incurred_at)}</td><td className={td}>{e.expense_number}</td><td className={td}>{e.category}{e.liters ? ` · ${amt(e.liters)} L` : ""}</td><td className={td}>{e.vendor || "—"}</td><td className={td}>{e.status}</td><td className={`${td} text-end font-bold`}>{amt(e.amount)}</td></tr>)}</tbody>
    </table> : <p className="mt-1.5 rounded-lg bg-[#f7faf9] p-2.5 text-[11px] text-[#789088]">{L("No expenses recorded for this trip.")}</p>}
    {l.invoices.length > 0 && <p className="mt-3 text-[11px] text-[#46675e]"><b>{L("Invoices")}:</b> {l.invoices.map((i) => `${i.invoice_number} (${i.client_name})`).join(", ")}</p>}
    <Signatures L={L} items={["Prepared by", "Checked by", "Driver signature"]} />
  </article>;
}

/** Full-page viewer for one load document with language switch and Print / Save as PDF. */
export function LoadDocumentView({ kind, load, onClose }: { kind: LoadDocKind; load: LoadDetail; onClose: () => void }) {
  const { locale, t } = useLanguage();
  const [picked, setPicked] = useState<PrintLang | null>(null);
  const lang: PrintLang = picked ?? locale;
  const ref = useRef<HTMLDivElement>(null);
  const title = `${t(LOAD_DOCS[kind].title)} ${load.load_number}`;
  return <section className="overflow-hidden rounded-[22px] border border-[#dce8e3] bg-[#e9efec]">
    <div className="flex flex-wrap items-center gap-2.5 border-b border-[#dce8e3] bg-white px-4 py-3 sm:px-5">
      <button type="button" aria-label={t("Back")} title={t("Back")} onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]"><ArrowLeft size={17} className="rtl:rotate-180" /></button>
      <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold text-[#153d34]">{title}</h2><p className="text-[11px] text-[#789088]">{t("Print or save as PDF (A4)")}</p></div>
      <div className="flex flex-wrap items-center gap-1.5">
        <PrintLangPicker value={lang} onChange={setPicked} title={t("Print language")} />
        <button onClick={() => ref.current && printNode(ref.current, title)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0f5448] px-3 text-xs font-semibold text-white transition hover:bg-[#0b4239]"><Printer size={14} />{t("Print / Save as PDF")}</button>
      </div>
    </div>
    <div className="p-3 sm:p-5"><div ref={ref} className="mx-auto w-full max-w-[860px]">
      {kind === "loading_slip" ? <LoadingSlipSheet l={load} lang={lang} /> : kind === "trip_sheet" ? <TripSheet l={load} lang={lang} /> : kind === "expense_challan" ? <ExpenseChallanSheet l={load} lang={lang} /> : <TripSummarySheet l={load} lang={lang} />}
    </div></div>
  </section>;
}
