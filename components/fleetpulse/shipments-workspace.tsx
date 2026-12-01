"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { Ban, Check, ChevronRight, Pencil, Printer, MapPin, PackageCheck, RefreshCw, Route, Search, Send, Truck, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { BookingDialog } from "./booking-dialog";
import { confirmToast } from "@/lib/confirm-toast";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { DocumentDialog } from "@/components/print/document-dialog";
import { Pagination, type Paged } from "@/components/ui/pagination";
import { PageLoader } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";

type Stats = { active: number; transit: number; pending: number; month_value: number };

type Shipment = { id: string; shipment_number: string; consignment_number: string; client_name: string; origin_city: string; destination_city: string; status: string; progress: number; freight_amount: number; driver_name: string | null; registration_number: string | null; eta: string | null; load_number?: string | null; load_id?: string | null; cargo_weight_tons?: number | string | null };
type FreeTruck = { id: string; registration_number: string; make: string; model: string; capacity_tons: number | string };
type FreeDriver = { id: string; name: string; employee_code: string };
type PlannedTrip = { id: string; load_number: string; origin_city: string; destination_city: string; registration_number: string; driver_name: string; capacity_tons: number | string; used_tons: number | string; shipment_count: number };
type AssignOptions = { shipment: { cargo_weight_tons: number | string }; trucks: FreeTruck[]; drivers: FreeDriver[]; planned_trips: PlannedTrip[] };
type TripSummary = { id: string; load_number: string; status: string; shipments: { id: string; shipment_number: string; status: string }[] };

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value);
const tons = (value: number | string | null | undefined) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
const tone = (status: string) => status === "delivered" ? "success" : status === "delayed" ? "danger" : status === "pending" ? "warning" : "info";
/** Put bold values into a translated sentence: "Booking weight {weight} of …" → text with <b> parts. */
const rich = (text: string, parts: Record<string, React.ReactNode>) => text.split(/(\{\w+\})/).map((piece, index) => { const key = piece.match(/^\{(\w+)\}$/)?.[1]; return key && key in parts ? <b key={index} className="text-[#153d34]">{parts[key]}</b> : piece; });

export function ShipmentsWorkspace() {
  return <Suspense fallback={null}><ShipmentsFromUrl /></Suspense>;
}
function ShipmentsFromUrl() {
  const params = useSearchParams();
  return <ShipmentsView key={params.toString()} initialQuery={params.get("q") ?? ""} initialStatus={params.get("status") ?? ""} />;
}

function ShipmentsView({ initialQuery, initialStatus }: { initialQuery: string; initialStatus: string }) {
  const t = useT();
  const [rows, setRows] = useState<Shipment[]>([]); const [query, setQuery] = useState(initialQuery); const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [statusFilter, setStatusFilter] = useState(initialStatus); const [biltyId, setBiltyId] = useState<string | null>(null); const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10); const [total, setTotal] = useState(0); const [stats, setStats] = useState<Stats>({ active: 0, transit: 0, pending: 0, month_value: 0 });
  const [assigning, setAssigning] = useState<Shipment | null>(null); const [options, setOptions] = useState<AssignOptions | null>(null); const [mode, setMode] = useState<"new" | "trip">("new");
  const [driverId, setDriverId] = useState(""); const [vehicleId, setVehicleId] = useState(""); const [tripId, setTripId] = useState(""); const [saving, setSaving] = useState(false); const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Shipment | null>(null);
  const load = useCallback(async () => { setLoading(true); try { const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) }); if (query) params.set("q", query); if (statusFilter) params.set("status", statusFilter); const result = await api.get<Paged<Shipment> & { stats: Stats }>(`/api/shipments?${params}`); setRows(result.rows); setTotal(result.total); setStats(result.stats); } catch (error) { toast.error(error instanceof Error ? error.message : tr("Could not load shipments")); } finally { setLoading(false); setReady(true); } }, [query, statusFilter, page, pageSize]);
  useEffect(() => { const timer = setTimeout(load, 220); return () => clearTimeout(timer); }, [load]);
  async function openAssignment(shipment: Shipment) {
    setAssigning(shipment); setOptions(null); setMode("new"); setDriverId(""); setVehicleId(""); setTripId("");
    try {
      const result = await api.get<AssignOptions>(`/api/shipments/${shipment.id}/assign`);
      const bookingWeight = Number(result.shipment.cargo_weight_tons ?? 0);
      const tripFits = result.planned_trips.some((trip) => Number(trip.used_tons) + bookingWeight <= Number(trip.capacity_tons));
      setOptions(result); setMode(!result.trucks.length && tripFits ? "trip" : "new");
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load free trucks and drivers")); setAssigning(null); }
  }
  async function assign(event: React.FormEvent) {
    event.preventDefault(); if (!assigning) return; setSaving(true);
    try {
      await api.post(`/api/shipments/${assigning.id}/assign`, mode === "trip" ? { load_id: tripId } : { driver_id: driverId, vehicle_id: vehicleId });
      toast.success(mode === "trip" ? t("Added to the trip") : t("Truck assigned"), { description: assigning.shipment_number }); setAssigning(null); load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not assign")); } finally { setSaving(false); }
  }
  async function advance(shipment: Shipment) {
    const next = shipment.status === "assigned" ? "in_transit" : shipment.status === "in_transit" || shipment.status === "delayed" ? "delivered" : null; if (!next) return;
    const starting = next === "in_transit";
    // Shipments on one trip move together: tell the user how many other shipments this affects.
    let tripNo = shipment.load_number ?? ""; let others: number | null = shipment.load_id ? null : 0;
    if (shipment.load_id) {
      try {
        const trip = await api.get<TripSummary>(`/api/loads/${shipment.load_id}`);
        tripNo = trip.load_number;
        others = trip.shipments.filter((s) => s.id !== shipment.id && (starting ? s.status === "assigned" : !["delivered", "cancelled"].includes(s.status))).length;
      } catch { /* still ask, with a general message */ }
    }
    const plural = (count: number) => count === 1 ? t("{count} shipment", { count }) : t("{count} shipments", { count });
    const title = starting ? (others ? t("Start the whole trip {trip}?", { trip: tripNo }) : t("Start trip for {shipment}?", { shipment: shipment.shipment_number })) : t("Mark {shipment} as delivered?", { shipment: shipment.shipment_number });
    const description = starting
      ? others === null ? t("This booking is on trip {trip}. Starting it starts the whole trip with all its shipments.", { trip: tripNo })
        : others ? t("This starts the whole trip {trip} with {shipments}. All of them will show as On the way.", { trip: tripNo, shipments: plural(others + 1) })
        : t("The truck leaves now. This booking will show as On the way.")
      : others === null ? t("Only this booking is marked delivered. Trip {trip} closes when all its shipments are delivered.", { trip: tripNo })
        : others ? (others === 1 ? t("Only this booking is marked delivered. Trip {trip} stays on the road until its other {shipments} is delivered.", { trip: tripNo, shipments: plural(others) }) : t("Only this booking is marked delivered. Trip {trip} stays on the road until its other {shipments} are delivered.", { trip: tripNo, shipments: plural(others) }))
        : t("This booking will be marked Delivered and the truck and driver will be free again.");
    if (!(await confirmToast(title, { description, confirmLabel: starting ? t("Yes, start") : t("Yes, delivered"), cancelLabel: t("No") }))) return;
    setBusyId(shipment.id);
    try { await api.patch(`/api/shipments/${shipment.id}`, { status: next, progress: next === "delivered" ? 100 : Math.max(shipment.progress, 10), current_location: next === "delivered" ? shipment.destination_city : shipment.origin_city }); toast.success(next === "delivered" ? t("Delivery completed") : t("Trip started"), { description: starting && tripNo ? tripNo : shipment.shipment_number }); load(); } catch (error) { toast.error(error instanceof Error ? error.message : t("Status update failed")); } finally { setBusyId(null); }
  }
  const weight = Number(options?.shipment.cargo_weight_tons ?? 0);
  const pickedTruck = options?.trucks.find((truck) => truck.id === vehicleId);
  const pickedTrip = options?.planned_trips.find((trip) => trip.id === tripId);
  const assignProblem = mode === "new"
    ? pickedTruck && weight > Number(pickedTruck.capacity_tons) ? t("This booking is {weight} but {truck} can carry only {capacity}. Pick a bigger truck.", { weight: tons(weight), truck: pickedTruck.registration_number, capacity: tons(pickedTruck.capacity_tons) }) : null
    : pickedTrip && Number(pickedTrip.used_tons) + weight > Number(pickedTrip.capacity_tons) ? t("Not enough space on {trip}: only {left} left for {weight}.", { trip: pickedTrip.load_number, left: tons(Math.max(0, Number(pickedTrip.capacity_tons) - Number(pickedTrip.used_tons))), weight: tons(weight) }) : null;
  const canAssign = Boolean(options) && !assignProblem && (mode === "new" ? Boolean(driverId && vehicleId) : Boolean(tripId));
  async function cancelBooking(shipment: Shipment) {
    const yes = await confirmToast(t("Cancel booking {shipment}?", { shipment: shipment.shipment_number }), { description: shipment.status === "assigned" ? t("The truck will be taken off this booking. This cannot be undone.") : t("This cannot be undone."), confirmLabel: t("Yes, cancel it"), cancelLabel: t("No") });
    if (!yes) return;
    try { await api.patch(`/api/shipments/${shipment.id}`, { status: "cancelled" }); toast.success(t("Booking cancelled"), { description: shipment.shipment_number }); load(); } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not cancel booking")); }
  }

  if (!ready) return <PageLoader message={t("Loading bookings")} />;
  return <div><div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{t("Bookings")}</h2><p className="mt-1 text-sm text-[#789088]">{t("Assign truck, start trip, mark delivered.")}</p></div><BookingDialog onSaved={() => load()} /></div><div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[{ label: "Open orders", value: stats.active, icon: PackageCheck, color: "bg-emerald-50 text-emerald-700" }, { label: "On the way", value: stats.transit, icon: Truck, color: "bg-indigo-50 text-indigo-700" }, { label: "Waiting for truck", value: stats.pending, icon: UserRound, color: "bg-amber-50 text-amber-700" }, { label: "Booked this month", value: money(stats.month_value), icon: Route, color: "bg-orange-50 text-[#df5d2d]" }].map(({ label, value, icon: Icon, color }, index) => <motion.div key={label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .06 }} className="rounded-[20px] border border-[#dce8e3] bg-white p-4 shadow-[0_8px_28px_rgba(17,70,59,.05)]"><div className={cn("grid size-10 place-items-center rounded-xl", color)}><Icon size={19} /></div><p className="mt-4 text-xs font-bold text-[#789088]">{t(label)}</p><p className="mt-1 text-2xl font-black tracking-tight text-[#153d34]">{value}</p></motion.div>)}</div><Card className="overflow-hidden border-[#dce8e3]"><div className="flex gap-3 border-b border-[#edf2ef] p-4"><label className="relative flex-1"><Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={t("Search order, bilty no., customer or route...")} className="h-11 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-10 pe-3 text-sm outline-none focus:border-[#66a595] focus:ring-4 focus:ring-emerald-50" /></label><CustomSelect variant="compact" aria-label={t("Status filter")} value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }} options={[{ value: "", label: t("All statuses") }, ...["pending", "assigned", "in_transit", "delayed", "delivered", "cancelled"].map((s) => ({ value: s, label: t(label("shipment", s)) }))]} containerClassName="w-auto" className="h-11 min-w-[150px] text-sm capitalize" /><button onClick={load} className="grid size-11 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button></div><div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-start"><thead><tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]"><th className="px-5 py-3.5">{t("Order & bilty")}</th><th className="px-4 py-3.5">{t("Customer & route")}</th><th className="px-4 py-3.5">{t("Truck & driver")}</th><th className="px-4 py-3.5">{t("Progress")}</th><th className="px-4 py-3.5">{t("Charges")}</th><th className="px-4 py-3.5">{t("Status")}</th><th className="px-5 py-3.5 text-end">{t("Action")}</th></tr></thead><tbody className="divide-y divide-[#edf2ef]">{rows.map((shipment) => <tr key={shipment.id} className="hover:bg-[#f8fbfa]"><td className="px-5 py-4"><p className="text-sm font-black text-[#153d34]">{shipment.shipment_number}</p><p className="mt-1 text-xs text-[#89a099]">{shipment.consignment_number}</p></td><td className="px-4 py-4"><p className="text-[13px] font-bold text-[#46675e]">{shipment.client_name}</p><p className="mt-1 flex items-center gap-1.5 text-xs text-[#849b94]"><MapPin size={13} className="text-[#ef6c3b]" />{shipment.origin_city} → {shipment.destination_city}</p></td><td className="px-4 py-4"><p className="text-[13px] font-bold text-[#46675e]">{shipment.registration_number ?? t("No truck yet")}</p><p className="mt-1 text-xs text-[#849b94]">{shipment.driver_name ?? t("No driver")}{shipment.load_number ? ` · ${shipment.load_number}` : ""}</p></td><td className="px-4 py-4"><div className="flex items-center gap-2"><div className="h-2 w-24 rounded-full bg-[#edf3f1]"><div className="h-full rounded-full bg-[#0f5448]" style={{ width: `${shipment.progress}%` }} /></div><span className="text-xs font-black text-[#54736b]">{shipment.progress}%</span></div></td><td className="px-4 py-4 text-sm font-black text-[#153d34]">{money(shipment.freight_amount)}</td><td className="px-4 py-4"><Badge tone={tone(shipment.status)}>{t(label("shipment", shipment.status))}</Badge></td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => setBiltyId(shipment.id)} title={t("View / print bilty")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-xs font-black text-[#45665d] hover:bg-[#f2f7f5]"><Printer size={14} />{t("Bilty")}</button>{["pending", "assigned"].includes(shipment.status) && <><button type="button" onClick={() => setEditing(shipment)} title={t("Change booking details")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-xs font-black text-[#45665d] hover:bg-[#f2f7f5]"><Pencil size={14} />{t("Edit")}</button><button type="button" onClick={() => cancelBooking(shipment)} title={t("Cancel this booking")} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-black text-rose-700 hover:bg-rose-50"><Ban size={14} />{t("Cancel")}</button></>}{shipment.status === "pending" && <button onClick={() => openAssignment(shipment)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#ef6c3b] px-3 text-xs font-black text-white"><Send size={14} />{t("Assign truck")}</button>}{["assigned", "in_transit", "delayed"].includes(shipment.status) && <button onClick={() => advance(shipment)} disabled={busyId === shipment.id} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0f5448] px-3 text-xs font-black text-white disabled:opacity-50">{shipment.status === "assigned" ? t("Start trip") : t("Complete")}<ChevronRight size={14} className="rtl:rotate-180" /></button>}</div></td></tr>)}{!loading && !rows.length && <tr><td colSpan={7} className="py-16 text-center text-sm font-semibold text-[#789088]">{t("No shipments found.")}</td></tr>}</tbody></table></div><Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} /></Card>
    <Dialog.Root open={Boolean(assigning)} onOpenChange={(value) => !value && setAssigning(null)}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-white shadow-2xl outline-none"><div className="flex items-center justify-between bg-[#0f5448] px-6 py-5 text-white"><div><Dialog.Title className="text-lg font-black">{t("Assign truck & driver")}</Dialog.Title><Dialog.Description className="mt-1 text-xs text-emerald-100/65">{assigning?.shipment_number} · {assigning?.origin_city} → {assigning?.destination_city}{options ? ` · ${tons(weight)}` : ""}</Dialog.Description></div><Dialog.Close className="grid size-9 place-items-center rounded-xl bg-white/10"><X size={18} /></Dialog.Close></div><form onSubmit={assign} className="space-y-4 p-6">
      {!options ? <p className="flex items-center justify-center gap-2 py-8 text-sm font-semibold text-[#789088]"><RefreshCw size={16} className="animate-spin" />{t("Loading free trucks and drivers…")}</p> : <>
        <div role="radiogroup" aria-label={t("How to send this booking")} className="grid grid-cols-2 gap-1 rounded-xl bg-[#f1f6f4] p-1">{([["new", "New trip"], ["trip", "Add to a planned trip"]] as const).map(([value, text]) => <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} className={cn("h-10 rounded-lg px-2 text-sm font-black transition", mode === value ? "bg-white text-[#0f5448] shadow-sm" : "text-[#6b847c] hover:text-[#0f5448]")}>{t(text)}</button>)}</div>
        {mode === "new" ? <>
          <CustomSelect required label={t("Free truck")} placeholder={options.trucks.length ? t("Select a truck") : t("No free truck right now")} disabled={!options.trucks.length} value={vehicleId} onValueChange={setVehicleId} options={options.trucks.map((truck) => { const small = weight > Number(truck.capacity_tons); return { value: truck.id, label: `${truck.registration_number} · ${tons(truck.capacity_tons)}`, description: small ? t("Too small for {weight}", { weight: tons(weight) }) : `${truck.make} ${truck.model}`.trim(), disabled: small }; })} />
          <CustomSelect required label={t("Free driver")} placeholder={options.drivers.length ? t("Select a driver") : t("No free driver right now")} disabled={!options.drivers.length} value={driverId} onValueChange={setDriverId} options={options.drivers.map((driver) => ({ value: driver.id, label: `${driver.name} · ${driver.employee_code}` }))} />
          {(!options.trucks.length || !options.drivers.length) && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{!options.trucks.length ? t("All trucks are busy.") : t("All drivers are busy.")}{options.planned_trips.length ? ` ${t("You can add this booking to a planned trip instead.")}` : ""}</p>}
          {pickedTruck && !assignProblem && <p className="rounded-xl border border-[#dce8e3] bg-[#f7faf9] px-3 py-2 text-xs font-semibold text-[#54736b]">{rich(t("Booking weight {weight} of {capacity} truck capacity."), { weight: tons(weight), capacity: tons(pickedTruck.capacity_tons) })}</p>}
        </> : <>
          <CustomSelect required label={t("Planned trip")} placeholder={options.planned_trips.length ? t("Select a planned trip") : t("No planned trip yet")} disabled={!options.planned_trips.length} value={tripId} onValueChange={setTripId} options={options.planned_trips.map((trip) => { const left = Number(trip.capacity_tons) - Number(trip.used_tons); const fits = weight <= left; return { value: trip.id, label: `${trip.load_number} · ${trip.registration_number} · ${trip.driver_name} · ${trip.origin_city} → ${trip.destination_city} · ${Number(trip.used_tons).toLocaleString("en-PK", { maximumFractionDigits: 2 })}/${tons(trip.capacity_tons)}`, description: fits ? (trip.shipment_count === 1 ? t("{left} space left · {count} shipment on it", { left: tons(left), count: trip.shipment_count }) : t("{left} space left · {count} shipments on it", { left: tons(left), count: trip.shipment_count })) : t("Not enough space: only {left} left", { left: tons(Math.max(0, left)) }), disabled: !fits }; })} />
          {!options.planned_trips.length && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{t("There is no planned trip yet. Choose \"New trip\" to send this booking on its own truck.")}</p>}
        </>}
        {assignProblem && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{assignProblem}</p>}
      </>}
      <div className="flex justify-end gap-2 pt-3"><Dialog.Close asChild><Button type="button" variant="secondary">{t("Cancel")}</Button></Dialog.Close><button disabled={saving || !canAssign} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-5 text-sm font-black text-white transition hover:bg-[#db5729] disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{mode === "trip" ? t("Add to trip") : t("Assign")}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
    {biltyId && <DocumentDialog kind="bilty" id={biltyId} onClose={() => setBiltyId(null)} />}
    <BookingDialog shipment={editing} open={Boolean(editing)} onOpenChange={(value) => !value && setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
  </div>;
}
