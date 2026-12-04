"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, Ban, Check, ChevronRight, Pencil, Plus, Printer, MapPin, PackageCheck, RefreshCw, Route, Search, Send, Truck, UserRound, X, FilePlus2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { BookingDialog } from "./booking-dialog";
import { confirmToast } from "@/lib/confirm-toast";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput } from "@/components/ui/floating-input";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { DocumentDialog } from "@/components/print/document-dialog";
import type { Paged } from "@/components/ui/pagination";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { useAuth } from "@/components/auth/auth-provider";
import { InvoiceForm } from "./crm-resource-page";
import { ActivityHistory } from "./activity-history";

type Stats = { active: number; transit: number; pending: number; month_value: number };

type Shipment = { id: string; client_id: string; vehicle_id: string | null; invoice_id: string | null; shipment_number: string; consignment_number: string; client_name: string; origin_city: string; destination_city: string; status: string; progress: number; freight_amount: number; driver_name: string | null; registration_number: string | null; eta: string | null; load_number?: string | null; load_id?: string | null; cargo_weight_tons?: number | string | null; shipment_group_id?: string | null; group_number?: string | null };
type ShipmentEvent = { id: string; event_type: string; title: string; description: string | null; location: string | null; occurred_at: string };
export type ShipmentDetail = Shipment & { cargo_description: string | null; cargo_quantities?: { unit: string; quantity: number }[]; cargo_manifest?: { id: string; description: string; station_id: string; weight_tons: number; quantity?: number; unit?: string }[]; group_number?: string | null; group_weight_tons?: number | string | null; route_stops?: { id: string; city: string; address?: string }[]; sibling_bilties?: { id: string; shipment_number: string; consignment_number: string; status: string; cargo_weight_tons: number | string; registration_number: string | null }[]; origin_address: string | null; destination_address: string | null; current_location: string | null; pickup_at: string | null; created_at: string; delivered_at: string | null; packages: number | null; payment_mode: string; consignee_name: string | null; consignee_phone: string | null; notes: string | null; events: ShipmentEvent[] };
type FreeTruck = { id: string; registration_number: string; make: string; model: string; capacity_tons: number | string };
type FreeDriver = { id: string; name: string; employee_code: string };
type PlannedTrip = { id: string; load_number: string; origin_city: string; destination_city: string; registration_number: string; driver_name: string; capacity_tons: number | string; used_tons: number | string; shipment_count: number };
type AssignOptions = { shipment: { cargo_weight_tons: number | string; cargo_manifest?: { id: string; description: string; weight_tons: number | string; station_id: string }[] }; trucks: FreeTruck[]; drivers: FreeDriver[]; planned_trips: PlannedTrip[] };
type TripSummary = { id: string; load_number: string; status: string; shipments: { id: string; shipment_number: string; status: string }[] };

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value);
const tons = (value: number | string | null | undefined) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
// Status dot colour on the dark detail header (the pill itself stays quiet).
const statusDot: Record<string, string> = {
  pending: "bg-amber-300",
  assigned: "bg-white/70",
  in_transit: "bg-sky-300",
  delayed: "bg-rose-400",
  delivered: "bg-emerald-300",
  cancelled: "bg-white/40",
};
const heroButton = "inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40";
const tone = (status: string) => status === "delivered" ? "success" : status === "delayed" ? "danger" : status === "pending" ? "warning" : status === "in_transit" ? "info" : "neutral";
const PAGE_SIZE = 50;
const dateTime = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
const localDate = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
/** Put bold values into a translated sentence: "Booking weight {weight} of …" → text with <b> parts. */
const rich = (text: string, parts: Record<string, React.ReactNode>) => text.split(/(\{\w+\})/).map((piece, index) => { const key = piece.match(/^\{(\w+)\}$/)?.[1]; return key && key in parts ? <b key={index} className="text-[#153d34]">{parts[key]}</b> : piece; });

export function ShipmentsWorkspace() {
  return <Suspense fallback={null}><ShipmentsFromUrl /></Suspense>;
}
function ShipmentsFromUrl() {
  const params = useSearchParams();
  return <ShipmentsView key={`${params.get("q") ?? ""}|${params.get("status") ?? ""}`} initialQuery={params.get("q") ?? ""} initialStatus={params.get("status") ?? ""} initialCreate={params.get("create") === "1"} />;
}

function ShipmentsView({ initialQuery, initialStatus, initialCreate }: { initialQuery: string; initialStatus: string; initialCreate: boolean }) {
  const t = useT();
  const router = useRouter();
  const { can } = useAuth();
  const [rows, setRows] = useState<Shipment[]>([]); const [query, setQuery] = useState(initialQuery); const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [statusFilter, setStatusFilter] = useState(initialStatus); const [biltyId, setBiltyId] = useState<string | null>(null); const [total, setTotal] = useState(0); const [stats, setStats] = useState<Stats>({ active: 0, transit: 0, pending: 0, month_value: 0 });
  const [loadingMore, setLoadingMore] = useState(false); const loadingMoreRef = useRef(false); const loadMoreRequestRef = useRef(0);
  const [viewingId, setViewingId] = useState<string | null>(null); const [detail, setDetail] = useState<ShipmentDetail | null>(null); const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null); const detailRequestRef = useRef(0);
  const [assigning, setAssigning] = useState<Shipment | null>(null); const [options, setOptions] = useState<AssignOptions | null>(null); const [mode, setMode] = useState<"new" | "trip">("new");
  const [driverId, setDriverId] = useState(""); const [vehicleId, setVehicleId] = useState(""); const [tripId, setTripId] = useState(""); const [saving, setSaving] = useState(false); const [busyId, setBusyId] = useState<string | null>(null);
  const [assignWeight, setAssignWeight] = useState("");
  const [splitByItem, setSplitByItem] = useState(false);
  const [itemWeights, setItemWeights] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Shipment | null>(null);
  const [creating, setCreating] = useState(initialCreate);
  useEffect(() => { setCreating(initialCreate); }, [initialCreate]);
  function showCreate(value: boolean) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("create", "1");
    else url.searchParams.delete("create");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    setCreating(value);
  }
  const [invoiceShipment, setInvoiceShipment] = useState<Shipment | null>(null);
  const [printInvoiceId, setPrintInvoiceId] = useState<string | null>(null);
  const filterKey = JSON.stringify([query, statusFilter]);
  const activeFilterKeyRef = useRef(filterKey);
  const load = useCallback(async () => {
    const requestKey = filterKey;
    loadMoreRequestRef.current += 1;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1", pageSize: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      if (statusFilter) params.set("status", statusFilter);
      const result = await api.get<Paged<Shipment> & { stats: Stats }>(`/api/shipments?${params}`);
      if (activeFilterKeyRef.current !== requestKey) return;
      setRows(result.rows); setTotal(result.total); setStats(result.stats);
    } catch (error) {
      if (activeFilterKeyRef.current === requestKey) toast.error(error instanceof Error ? error.message : tr("Could not load shipments"));
    } finally {
      if (activeFilterKeyRef.current === requestKey) { setLoading(false); setReady(true); }
    }
  }, [filterKey, query, statusFilter]);
  useEffect(() => {
    activeFilterKeyRef.current = filterKey;
    const timer = setTimeout(load, 220);
    return () => clearTimeout(timer);
  }, [filterKey, load]);
  const loadMore = useCallback(async () => {
    if (loading || loadingMoreRef.current || rows.length >= total) return;
    const requestKey = filterKey;
    const requestId = ++loadMoreRequestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ page: String(Math.floor(rows.length / PAGE_SIZE) + 1), pageSize: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      if (statusFilter) params.set("status", statusFilter);
      const result = await api.get<Paged<Shipment> & { stats: Stats }>(`/api/shipments?${params}`);
      if (activeFilterKeyRef.current === requestKey && loadMoreRequestRef.current === requestId) {
        setRows((current) => [...current, ...result.rows]);
        setTotal(result.total);
      }
    } catch (error) {
      if (activeFilterKeyRef.current === requestKey && loadMoreRequestRef.current === requestId) {
        toast.error(error instanceof Error ? error.message : tr("Could not load shipments"));
      }
    } finally {
      if (loadMoreRequestRef.current === requestId) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [filterKey, loading, query, rows.length, statusFilter, total]);
  async function openShipment(shipment: Shipment) {
    const requestId = ++detailRequestRef.current;
    setViewingId(shipment.id); setDetail(null); setDetailLoadingId(shipment.id);
    try {
      const result = await api.get<ShipmentDetail>(`/api/shipments/${shipment.id}`);
      if (detailRequestRef.current === requestId) setDetail(result);
    } catch (error) {
      if (detailRequestRef.current === requestId) {
        setViewingId(null);
        toast.error(error instanceof Error ? error.message : t("Could not load shipment details"));
      }
    } finally {
      if (detailRequestRef.current === requestId) setDetailLoadingId(null);
    }
  }
  function closeShipment() {
    detailRequestRef.current += 1;
    setViewingId(null); setDetail(null); setDetailLoadingId(null);
  }
  async function openAssignment(shipment: Shipment) {
    setAssigning(shipment); setOptions(null); setMode("new"); setDriverId(""); setVehicleId(""); setTripId(""); setAssignWeight(""); setSplitByItem(false); setItemWeights({});
    try {
      const result = await api.get<AssignOptions>(`/api/shipments/${shipment.id}/assign`);
      const bookingWeight = Number(result.shipment.cargo_weight_tons ?? 0);
      const tripFits = result.planned_trips.some((trip) => Number(trip.used_tons) < Number(trip.capacity_tons) && bookingWeight > 0);
      setOptions(result); setMode(!result.trucks.length && tripFits ? "trip" : "new");
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load free trucks and drivers")); setAssigning(null); }
  }
  async function assign(event: React.FormEvent) {
    event.preventDefault(); if (!assigning) return; setSaving(true);
    try {
      const parts = splitByItem ? { item_weights: Object.entries(itemWeights).filter(([, value]) => Number(value) > 0).map(([item_id, value]) => ({ item_id, weight_tons: Number(value) })) } : {};
      await api.post(`/api/shipments/${assigning.id}/assign`, mode === "trip" ? { load_id: tripId, weight_tons: Number(assignWeight), ...parts } : { driver_id: driverId, vehicle_id: vehicleId, weight_tons: Number(assignWeight), ...parts });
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
    try {
      await api.patch(`/api/shipments/${shipment.id}`, { status: next, progress: next === "delivered" ? 100 : Math.max(shipment.progress, 10), current_location: next === "delivered" ? shipment.destination_city : shipment.origin_city });
      toast.success(next === "delivered" ? t("Delivery completed") : t("Trip started"), {
        description: starting && tripNo ? tripNo : shipment.shipment_number,
        ...(next === "delivered" && can("nav.invoices")
          ? { action: { label: t("Create invoice"), onClick: () => setInvoiceShipment({ ...shipment, status: "delivered" }) } }
          : {}),
      });
      void load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Status update failed")); }
    finally { setBusyId(null); }
  }
  const weight = Number(options?.shipment.cargo_weight_tons ?? 0);
  const allocating = Number(assignWeight);
  const pickedTruck = options?.trucks.find((truck) => truck.id === vehicleId);
  const pickedTrip = options?.planned_trips.find((trip) => trip.id === tripId);
  const assignProblem = mode === "new"
    ? pickedTruck && allocating > Number(pickedTruck.capacity_tons) ? t("This booking is {weight} but {truck} can carry only {capacity}. Pick a bigger truck.", { weight: tons(allocating), truck: pickedTruck.registration_number, capacity: tons(pickedTruck.capacity_tons) }) : null
    : pickedTrip && Number(pickedTrip.used_tons) + allocating > Number(pickedTrip.capacity_tons) ? t("Not enough space on {trip}: only {left} left for {weight}.", { trip: pickedTrip.load_number, left: tons(Math.max(0, Number(pickedTrip.capacity_tons) - Number(pickedTrip.used_tons))), weight: tons(allocating) }) : null;
  const canAssign = Boolean(options) && allocating > 0 && allocating <= weight && !assignProblem && (mode === "new" ? Boolean(driverId && vehicleId) : Boolean(tripId));
  async function cancelBooking(shipment: Shipment) {
    const yes = await confirmToast(t("Cancel booking {shipment}?", { shipment: shipment.shipment_number }), { danger: true, description: shipment.status === "assigned" ? t("The truck will be taken off this booking. This cannot be undone.") : t("This cannot be undone."), confirmLabel: t("Yes, cancel it"), cancelLabel: t("No") });
    if (!yes) return false;
    try { await api.patch(`/api/shipments/${shipment.id}`, { status: "cancelled" }); toast.success(t("Booking cancelled"), { description: shipment.shipment_number }); load(); return true; } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not cancel booking")); return false; }
  }

  if (!ready) return <PageSkeleton message={t("Loading bookings")} />;
  const statCards = [
    { label: "Open orders", value: stats.active, icon: PackageCheck },
    { label: "On the way", value: stats.transit, icon: Truck },
    { label: "Waiting for truck", value: stats.pending, icon: UserRound },
    { label: "Booked this month", value: money(stats.month_value), icon: Route },
  ];

  const iconButton = "grid size-9 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5] disabled:opacity-60";
  const primaryButton = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#cfe0da] bg-white px-3 text-xs font-semibold text-[#0f5448] transition hover:border-[#0f5448] hover:bg-[#f2f7f5] disabled:opacity-50";

  // Row / card opens the booking details on click or Enter.
  const rowOpen = (shipment: Shipment) => ({
    tabIndex: 0,
    title: t("View details"),
    onClick: () => { if (detailLoadingId !== shipment.id) openShipment(shipment); },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (detailLoadingId !== shipment.id) openShipment(shipment); }
    },
  });

  // Same buttons for the table row and the mobile card. In the table, bilty comes first so it lines up under the start-aligned header;
  // on mobile the main step fills the row. Edit and cancel live on the details page (click the row).
  const renderActions = (shipment: Shipment, fill = false) => {
    const canAdvance = ["assigned", "in_transit", "delayed"].includes(shipment.status);
    return (
      // Clicks on these buttons must not also open the row.
      <div
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        className={cn("flex flex-wrap items-center gap-1.5", fill ? "w-full" : "w-max")}
      >
        {shipment.status === "pending" && (
          <button type="button" onClick={() => openAssignment(shipment)} className={cn(primaryButton, fill && "flex-1")}>
            <Send size={14} className="rtl:-scale-x-100" />{t("Assign truck")}
          </button>
        )}
        {canAdvance && (
          <button type="button" onClick={() => advance(shipment)} disabled={busyId === shipment.id} className={cn(primaryButton, fill && "flex-1")}>
            {busyId === shipment.id ? <RefreshCw size={14} className="animate-spin" /> : null}
            {shipment.status === "assigned" ? t("Start trip") : t("Complete")}
            <ChevronRight size={14} className="rtl:rotate-180" />
          </button>
        )}
        {can("nav.invoices") && shipment.status === "delivered" && (
          shipment.invoice_id
            ? <button type="button" onClick={() => setPrintInvoiceId(shipment.invoice_id)} className={cn(primaryButton, fill && "flex-1")}><Printer size={14} />{t("Print invoice")}</button>
            : <button type="button" onClick={() => setInvoiceShipment(shipment)} className={cn(primaryButton, fill && "flex-1")}><FilePlus2 size={14} />{t("Create invoice")}</button>
        )}
        {can("nav.tracking") && shipment.vehicle_id && ["assigned", "in_transit", "delayed"].includes(shipment.status) && (
          <a href={`/tracking?vehicle_id=${encodeURIComponent(shipment.vehicle_id)}`} className={cn(primaryButton, fill && "flex-1")}><MapPin size={14} />{t("Track truck")}</a>
        )}
        {fill && shipment.status !== "pending" && !canAdvance && <span className="flex-1" />}
        <button type="button" onClick={() => setBiltyId(shipment.id)} title={t("View / print bilty")} aria-label={t("View / print bilty")} className={cn(iconButton, !fill && "order-first")}>
          <Printer size={15} />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {printInvoiceId ? (
        <DocumentDialog kind="invoice" id={printInvoiceId} presentation="page" onClose={() => setPrintInvoiceId(null)} />
      ) : biltyId ? (
        <DocumentDialog kind="bilty" id={biltyId} presentation="page" onClose={() => setBiltyId(null)} />
      ) : (
      <>
      <header className={cn("flex flex-col justify-between gap-4 sm:flex-row sm:items-center", (creating || editing) && "relative isolate min-h-[154px] overflow-hidden rounded-[18px] border border-[#c8e3db] bg-[linear-gradient(105deg,#cceae5_0%,#def0ec_46%,#e3f2ee_100%)] px-5 py-6 sm:px-7")}>
        {(creating || editing) && <>
          <Image src="/images/booking-truck-hero.png" alt="" fill sizes="(max-width: 640px) 100vw, 1500px" loading="eager"
            className="pointer-events-none z-0 object-contain object-right max-sm:opacity-65" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-r from-[#d3ebe6]/30 via-[#d3ebe6]/10 to-transparent" />
        </>}
        <div className="relative z-10 flex items-center gap-3">
          {(viewingId || editing || creating || invoiceShipment) && (
            <button
              type="button"
              onClick={() => {
                if (invoiceShipment) setInvoiceShipment(null);
                else if (editing) setEditing(null);
                else if (creating) showCreate(false);
                else closeShipment();
              }}
              aria-label={t("Back to bookings")}
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]"
            >
              <ArrowLeft size={17} className="rtl:rotate-180" />
            </button>
          )}
          {(creating || editing) && <span aria-hidden="true" className="hidden size-10 shrink-0 place-items-center rounded-xl border border-[#b8d9cd] bg-[#0f5448] text-white shadow-sm sm:grid"><Truck size={20} /></span>}
          <div>
            <h2 className="text-2xl font-bold tracking-[-.025em] text-[#102d27]">
              {invoiceShipment ? t("Add invoice") : editing ? t("Edit booking") : creating ? t("Create shipment") : viewingId ? t("Shipment details") : t("Bookings")}
            </h2>
            <p className={cn("mt-1 max-w-xl text-sm", (creating || editing) ? "text-[#436a60]" : "text-[#789088]")}>
              {invoiceShipment ? invoiceShipment.consignment_number
                : editing
                ? editing.shipment_number ?? t("Update booking details")
                : creating
                  ? t("Create a shipment and assign a vehicle now or later.")
                  : viewingId
                    ? detail?.shipment_number ?? t("Loading shipment details…")
                    : t("Assign truck, start trip, mark delivered.")}
            </p>
          </div>
        </div>
        {!viewingId && !editing && !creating && !invoiceShipment && (
          <button
            type="button"
            onClick={() => showCreate(true)}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0b4239]"
          >
            <Plus size={17} />
            {t("New booking")}
          </button>
        )}
      </header>

      {invoiceShipment ? (
        <section className="mx-auto max-w-5xl overflow-hidden rounded-[24px] border border-[#dce8e3] bg-white">
          <InvoiceForm editing={null} defaults={{ invoice_number: "", issued_on: localDate() }}
            initialClientId={invoiceShipment.client_id} initialShipmentId={invoiceShipment.id}
            onCancel={() => setInvoiceShipment(null)}
            onSaved={(invoiceId) => { setInvoiceShipment(null); closeShipment(); void load(); if (invoiceId) setPrintInvoiceId(invoiceId); }} />
        </section>
      ) : editing || creating ? (
        <BookingDialog
          shipment={editing}
          open={Boolean(editing) || creating}
          presentation="page"
          printAfterCreate={false}
          onOpenChange={(value) => {
            if (!value) {
              setEditing(null);
              showCreate(false);
            }
          }}
          onSaved={(record, saveMode) => {
            setEditing(null);
            showCreate(false);
            load();
            if (saveMode === "create") setBiltyId(record.id);
          }}
        />
      ) : viewingId ? (
        detail ? (
          <ShipmentDetailPage
            shipment={detail}
            onPrint={() => setBiltyId(detail.id)}
            onInvoice={can("nav.invoices") && detail.status === "delivered"
              ? () => detail.invoice_id ? setPrintInvoiceId(detail.invoice_id) : setInvoiceShipment(detail)
              : undefined}
            invoiceExists={Boolean(detail.invoice_id)}
            onViewBilty={(id) => openShipment({ id } as Shipment)}
            onTrack={can("nav.tracking") && detail.vehicle_id && ["assigned", "in_transit", "delayed"].includes(detail.status)
              ? () => { router.push(`/tracking?vehicle_id=${encodeURIComponent(detail.vehicle_id!)}`); }
              : undefined}
            onEdit={detail.shipment_group_id && ((detail.sibling_bilties?.length ?? 0) > 1 || detail.status !== "pending") ? undefined : () => { setEditing(detail); closeShipment(); }}
            onCancel={async () => { if (await cancelBooking(detail)) closeShipment(); }}
          />
        ) : (
          <div className="grid min-h-64 place-items-center rounded-[24px] border border-[#dce8e3] bg-white text-sm font-semibold text-[#789088]">
            <span className="flex items-center gap-2"><RefreshCw size={17} className="animate-spin" />{t("Loading shipment details…")}</span>
          </div>
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {statCards.map(({ label: title, value, icon: Icon }) => (
              <div key={title} className="flex min-w-0 items-center gap-3 rounded-[18px] border border-[#dce8e3] bg-white p-3 sm:p-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f2f6f4] text-[#5f7e75]"><Icon size={19} /></div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[#789088]">{t(title)}</p>
                  <p className="mt-0.5 truncate text-lg font-bold tracking-tight text-[#153d34] tabular-nums sm:text-2xl">{value}</p>
                </div>
              </div>
            ))}
          </div>

          <Card className="overflow-hidden border-[#dce8e3]">
            <div className="flex flex-col gap-2 border-b border-[#edf2ef] p-3 sm:flex-row sm:gap-3 sm:p-4">
              <label className="relative min-w-0 flex-1">
                {loading
                  ? <RefreshCw size={17} className="absolute start-3 top-1/2 -translate-y-1/2 animate-spin text-[#0f5448]" />
                  : <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" />}
                <input
                  value={query}
                  onChange={(event) => { setQuery(event.target.value); setLoading(true); }}
                  placeholder={t("Search order, bilty no., customer or route...")}
                  className="h-11 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-10 pe-3 text-sm outline-none transition focus:border-[#66a595] focus:ring-4 focus:ring-emerald-50"
                />
              </label>
              <div className="flex gap-2 sm:gap-3">
                <CustomSelect
                  variant="compact"
                  aria-label={t("Status filter")}
                  value={statusFilter}
                  onValueChange={(value) => { setStatusFilter(value); setLoading(true); }}
                  options={[
                    { value: "", label: t("All statuses") },
                    ...["pending", "assigned", "in_transit", "delayed", "delivered", "cancelled"].map((status) => ({
                      value: status,
                      label: t(label("shipment", status)),
                    })),
                  ]}
                  containerClassName="min-w-0 flex-1 sm:w-auto sm:flex-none"
                  className="h-11 w-full text-sm sm:min-w-[170px]"
                />
                <button
                  type="button"
                  onClick={load}
                  aria-label={t("Refresh shipments")}
                  className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] transition hover:bg-[#f2f7f5]"
                >
                  <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            {loading && (
              <div role="status" className="flex items-center gap-2 border-b border-[#edf2ef] px-5 py-2.5 text-xs font-semibold text-[#54736b]">
                <RefreshCw size={14} className="animate-spin" />
                {query.trim() ? t("Searching shipments…") : t("Refreshing shipments…")}
              </div>
            )}

            <div
              className="max-h-[65vh] overflow-y-auto overflow-x-hidden"
              onScroll={(event) => {
                const element = event.currentTarget;
                if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) {
                  void loadMore();
                }
              }}
            >
              {/* Compact screens: one card per booking */}
              <ul className="divide-y divide-[#edf2ef] 2xl:hidden">
                {rows.map((shipment) => (
                  <li key={shipment.id} {...rowOpen(shipment)} className="cursor-pointer space-y-3 px-4 py-4 outline-none transition hover:bg-[#f8fbfa] focus-visible:bg-[#f2f7f5] active:bg-[#f2f7f5]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-[#153d34]">{shipment.shipment_number}{detailLoadingId === shipment.id && <RefreshCw size={13} className="shrink-0 animate-spin text-[#0f5448]" />}</p>
                        <p className="mt-0.5 truncate text-xs text-[#89a099]">{shipment.consignment_number}{shipment.group_number ? ` · ${shipment.group_number}` : ""}</p>
                      </div>
                      <Badge tone={tone(shipment.status)}>{t(label("shipment", shipment.status))}</Badge>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[#46675e]">{shipment.client_name}</p>
                      <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-[#849b94]">
                        <MapPin size={13} className="shrink-0 text-[#9fb2ac]" />
                        <span className="truncate">{shipment.origin_city} → {shipment.destination_city}</span>
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="flex min-w-0 items-center gap-1.5 text-[#54736b]">
                        <Truck size={13} className="shrink-0" />
                        <span className="truncate">{shipment.registration_number ?? t("No truck yet")} · {shipment.driver_name ?? t("No driver")}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-[#153d34] tabular-nums">{money(shipment.freight_amount)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#edf3f1]">
                        <div className="h-full rounded-full bg-[#0f5448]" style={{ width: `${shipment.progress}%` }} />
                      </div>
                      <span className="w-9 text-end text-xs font-medium text-[#6b847c] tabular-nums">{shipment.progress}%</span>
                    </div>
                    {renderActions(shipment, true)}
                  </li>
                ))}
                {!loading && !rows.length && <li className="py-16 text-center text-sm font-semibold text-[#789088]">{t("No shipments found.")}</li>}
                {loadingMore && <li className="py-4 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more shipments…")}</span></li>}
              </ul>

              {/* Wide screens: fixed columns so every row lines up */}
              <table className="hidden w-full table-fixed text-start 2xl:table">
                <colgroup>
                  <col className="w-[13%]" />
                  <col className="w-[18%]" />
                  <col className="w-[15%]" />
                  <col className="w-[10%]" />
                  <col className="w-[10%]" />
                  <col className="w-[12%]" />
                  <col className="w-[22%]" />
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-[#e6eeeb] bg-[#f9fbfa] text-[11px] font-semibold uppercase tracking-[.06em] text-[#89a099]">
                    <th className="px-4 py-3.5 text-start align-middle lg:px-5">{t("Order & bilty")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Customer & route")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Truck & driver")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Progress")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Charges")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Status")}</th>
                    <th className="px-4 py-3.5 text-start align-middle lg:px-5">{t("Action")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {rows.map((shipment) => (
                    <tr key={shipment.id} {...rowOpen(shipment)} className="group cursor-pointer outline-none transition hover:bg-[#f7faf9] focus-visible:bg-[#f2f7f5]">
                      <td className="px-4 py-3.5 align-middle lg:px-5">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-[#153d34] group-hover:text-[#0f5448]" title={shipment.shipment_number}><span className="truncate group-hover:underline">{shipment.shipment_number}</span>{detailLoadingId === shipment.id && <RefreshCw size={13} className="shrink-0 animate-spin" />}</p>
                        <p className="mt-1 truncate text-xs text-[#89a099]" title={shipment.consignment_number}>{shipment.consignment_number}{shipment.group_number ? ` · ${shipment.group_number}` : ""}</p>
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <p className="truncate text-[13px] font-medium text-[#46675e]" title={shipment.client_name}>{shipment.client_name}</p>
                        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-[#849b94]">
                          <MapPin size={13} className="shrink-0 text-[#9fb2ac]" />
                          <span className="truncate" title={`${shipment.origin_city} → ${shipment.destination_city}`}>{shipment.origin_city} → {shipment.destination_city}</span>
                        </p>
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <p className="truncate text-[13px] font-medium text-[#46675e]">{shipment.registration_number ?? t("No truck yet")}</p>
                        <p className="mt-1 truncate text-xs text-[#849b94]">
                          {shipment.driver_name ?? t("No driver")}{shipment.load_number ? ` · ${shipment.load_number}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#edf3f1]">
                            <div className="h-full rounded-full bg-[#0f5448]" style={{ width: `${shipment.progress}%` }} />
                          </div>
                          <span className="w-9 shrink-0 text-end text-xs font-medium text-[#6b847c] tabular-nums">{shipment.progress}%</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-start align-middle text-sm font-semibold text-[#153d34] tabular-nums">{money(shipment.freight_amount)}</td>
                      <td className="px-3 py-3.5 align-middle"><Badge tone={tone(shipment.status)}>{t(label("shipment", shipment.status))}</Badge></td>
                      <td className="px-4 py-3.5 align-middle lg:px-5">{renderActions(shipment)}</td>
                    </tr>
                  ))}
                  {!loading && !rows.length && (
                    <tr><td colSpan={7} className="py-16 text-center text-sm font-semibold text-[#789088]">{t("No shipments found.")}</td></tr>
                  )}
                  {loadingMore && (
                    <tr><td colSpan={7} className="py-4 text-center text-xs font-semibold text-[#789088]"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more shipments…")}</span></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[#edf2ef] px-4 py-3 text-xs text-[#789088] sm:px-5">
              <span>{t("Showing {count} of {total} shipments", { count: rows.length, total })}</span>
              {rows.length < total && <span>{t("Scroll to load more")}</span>}
            </div>
          </Card>
        </>
      )}
      </>
      )}
    <Dialog.Root open={Boolean(assigning)} onOpenChange={(value) => !value && setAssigning(null)}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" /><Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-white shadow-2xl outline-none"><div className="flex items-center justify-between bg-[#0f5448] px-6 py-5 text-white"><div><Dialog.Title className="text-lg font-bold">{t("Assign truck & driver")}</Dialog.Title><Dialog.Description className="mt-1 text-xs text-emerald-100/65">{assigning?.shipment_number} · {assigning?.origin_city} → {assigning?.destination_city}{options ? ` · ${tons(weight)}` : ""}</Dialog.Description></div><Dialog.Close className="grid size-9 place-items-center rounded-xl bg-white/10"><X size={18} /></Dialog.Close></div><form onSubmit={assign} className="space-y-4 p-6">
      {!options ? <p className="flex items-center justify-center gap-2 py-8 text-sm font-semibold text-[#789088]"><RefreshCw size={16} className="animate-spin" />{t("Loading free trucks and drivers…")}</p> : <>
        <div role="radiogroup" aria-label={t("How to send this booking")} className="grid grid-cols-2 gap-1 rounded-xl bg-[#f1f6f4] p-1">{([["new", "New trip"], ["trip", "Add to a planned trip"]] as const).map(([value, text]) => <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} className={cn("h-10 rounded-lg px-2 text-sm font-semibold transition", mode === value ? "bg-white text-[#0f5448] shadow-sm" : "text-[#6b847c] hover:text-[#0f5448]")}>{t(text)}</button>)}</div>
        {mode === "new" ? <>
          <CustomSelect required label={t("Free truck")} placeholder={options.trucks.length ? t("Select a truck") : t("No free truck right now")} disabled={!options.trucks.length} value={vehicleId} onValueChange={(value) => { setVehicleId(value); setAssignWeight(String(Math.min(weight, Number(options.trucks.find((truck) => truck.id === value)?.capacity_tons ?? 0)))); }} options={options.trucks.map((truck) => ({ value: truck.id, label: `${truck.registration_number} · ${tons(truck.capacity_tons)}`, description: `${truck.make} ${truck.model}`.trim() }))} />
          <CustomSelect required label={t("Free driver")} placeholder={options.drivers.length ? t("Select a driver") : t("No free driver right now")} disabled={!options.drivers.length} value={driverId} onValueChange={setDriverId} options={options.drivers.map((driver) => ({ value: driver.id, label: `${driver.name} · ${driver.employee_code}` }))} />
          {(!options.trucks.length || !options.drivers.length) && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{!options.trucks.length ? t("All trucks are busy.") : t("All drivers are busy.")}{options.planned_trips.length ? ` ${t("You can add this booking to a planned trip instead.")}` : ""}</p>}
          {pickedTruck && !assignProblem && <p className="rounded-xl border border-[#dce8e3] bg-[#f7faf9] px-3 py-2 text-xs font-semibold text-[#54736b]">{rich(t("Booking weight {weight} of {capacity} truck capacity."), { weight: tons(allocating), capacity: tons(pickedTruck.capacity_tons) })}</p>}
        </> : <>
          <CustomSelect required label={t("Planned trip")} placeholder={options.planned_trips.length ? t("Select a planned trip") : t("No planned trip yet")} disabled={!options.planned_trips.length} value={tripId} onValueChange={(value) => { setTripId(value); const trip = options.planned_trips.find((row) => row.id === value); setAssignWeight(String(Math.min(weight, Math.max(0, Number(trip?.capacity_tons ?? 0) - Number(trip?.used_tons ?? 0))))); }} options={options.planned_trips.map((trip) => { const left = Number(trip.capacity_tons) - Number(trip.used_tons); return { value: trip.id, label: `${trip.load_number} · ${trip.registration_number} · ${trip.driver_name} · ${trip.origin_city} → ${trip.destination_city} · ${Number(trip.used_tons).toLocaleString("en-PK", { maximumFractionDigits: 2 })}/${tons(trip.capacity_tons)}`, description: t("{left} space left · {count} shipments on it", { left: tons(left), count: trip.shipment_count }), disabled: left <= 0 }; })} />
          {!options.planned_trips.length && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{t("There is no planned trip yet. Choose \"New trip\" to send this booking on its own truck.")}</p>}
        </>}
        <FloatingInput required type="number" min="0.000001" max={weight} step="any" label="Weight for this vehicle (ton)" value={assignWeight} readOnly={splitByItem} onChange={(event) => setAssignWeight(event.target.value)} />
        {(options.shipment.cargo_manifest?.length ?? 0) > 1 && <div className="rounded-xl border border-[#dce8e3] bg-[#f8fbfa] p-3"><label className="flex items-center gap-2 text-xs font-bold text-[#0f5448]"><input type="checkbox" checked={splitByItem} onChange={(event) => { setSplitByItem(event.target.checked); setItemWeights({}); setAssignWeight(event.target.checked ? "" : String(Math.min(weight, mode === "new" ? Number(pickedTruck?.capacity_tons ?? weight) : Math.max(0, Number(pickedTrip?.capacity_tons ?? weight) - Number(pickedTrip?.used_tons ?? 0))))); }} className="size-4 accent-[#0f5448]" /> Allocate by item & station</label>{splitByItem && <div className="mt-3 grid gap-2 sm:grid-cols-2">{options.shipment.cargo_manifest?.map((item) => <FloatingInput key={item.id} type="number" min="0" max={Number(item.weight_tons)} step="any" label={`${item.description} · ${tons(item.weight_tons)} available`} value={itemWeights[item.id] ?? ""} onChange={(event) => { const next = { ...itemWeights, [item.id]: event.target.value }; setItemWeights(next); setAssignWeight(String(Object.values(next).reduce((sum, value) => sum + Number(value || 0), 0))); }} />)}</div>}</div>}
        <p className="text-xs text-[#68857c]">Remaining after assignment: {tons(Math.max(0, weight - allocating))}. It can be assigned to another truck later.</p>
        {assignProblem && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{assignProblem}</p>}
      </>}
      <div className="flex justify-end gap-2 pt-3"><Dialog.Close asChild><Button type="button" variant="secondary">{t("Cancel")}</Button></Dialog.Close><button disabled={saving || !canAssign} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{mode === "trip" ? t("Add to trip") : t("Assign")}</button></div></form></Dialog.Content></Dialog.Portal></Dialog.Root>
    </div>
  );
}

export function ShipmentDetailPage({
  shipment,
  onPrint,
  onInvoice,
  invoiceExists,
  onTrack,
  onEdit,
  onCancel,
  onViewBilty,
}: {
  shipment: ShipmentDetail;
  onPrint: () => void;
  onInvoice?: () => void;
  invoiceExists?: boolean;
  onTrack?: () => void;
  onEdit?: () => void;
  onCancel?: () => void;
  onViewBilty?: (id: string) => void;
}) {
  const t = useT();
  const cards = [
    {
      title: "Route details",
      fields: [
        { label: "Customer", value: shipment.client_name },
        { label: "From", value: shipment.origin_city },
        { label: "Origin address", value: shipment.origin_address },
        { label: "To", value: shipment.destination_city },
        { label: "Destination address", value: shipment.destination_address },
        { label: "Current location", value: shipment.current_location },
      ],
    },
    {
      title: "Cargo details",
      fields: [
        { label: "Cargo", value: shipment.cargo_description },
        { label: "Weight", value: Number(shipment.cargo_weight_tons) > 0 ? tons(shipment.cargo_weight_tons) : null },
        { label: "Quantities", value: shipment.cargo_quantities?.length ? shipment.cargo_quantities.map((row) => `${row.quantity} ${row.unit}`).join(" · ") : null },
        { label: "Packages", value: shipment.packages?.toLocaleString("en-PK") },
        { label: "Consignee", value: shipment.consignee_name },
        { label: "Consignee phone", value: shipment.consignee_phone },
      ],
    },
    {
      title: "Trip & charges",
      fields: [
        { label: "Truck", value: shipment.registration_number },
        { label: "Driver", value: shipment.driver_name },
        { label: "Trip", value: shipment.load_number },
        { label: "Freight charges", value: money(shipment.freight_amount) },
        { label: "Payment mode", value: shipment.payment_mode ? t(shipment.payment_mode.replaceAll("_", " ")) : null },
      ],
    },
    {
      title: "Schedule",
      fields: [
        { label: "Booked on", value: dateTime(shipment.created_at) },
        { label: "Pickup", value: dateTime(shipment.pickup_at) },
        { label: "Expected delivery", value: dateTime(shipment.eta) },
        { label: "Delivered on", value: dateTime(shipment.delivered_at) },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-[22px] border border-[#dce8e3] bg-white">
        <div className="bg-[#0f5448] p-6 text-white sm:p-8">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs font-medium uppercase tracking-[.1em] text-emerald-100/70">{t("Shipment route")}</p>
                <span className="inline-flex h-7 items-center gap-2 rounded-full bg-white/12 px-3 text-xs font-semibold text-white ring-1 ring-inset ring-white/20">
                  <span className="relative flex size-2">
                    {["in_transit", "delayed"].includes(shipment.status) && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", statusDot[shipment.status])} />}
                    <span className={cn("relative inline-flex size-2 rounded-full", statusDot[shipment.status] ?? statusDot.assigned)} />
                  </span>
                  {t(label("shipment", shipment.status))}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
                <span>{shipment.origin_city}</span>
                <ChevronRight size={22} className="rtl:rotate-180" />
                <span>{shipment.destination_city}</span>
              </div>
              <p className="mt-2 text-sm text-emerald-50/80">
                {shipment.shipment_number} <span className="mx-1">·</span> {shipment.consignment_number}
                {shipment.load_number && <> <span className="mx-1">·</span> {shipment.load_number}</>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={onPrint} className={cn(heroButton, "border border-white/30 text-white hover:bg-white/10")}>
                <Printer size={16} />{t("Print bilty")}
              </button>
              {onInvoice && <button type="button" onClick={onInvoice} className={cn(heroButton, "bg-white text-[#0f5448] hover:bg-emerald-50")}>
                {invoiceExists ? <Printer size={16} /> : <FilePlus2 size={16} />}{t(invoiceExists ? "Print invoice" : "Create invoice")}
              </button>}
              {onTrack && <button type="button" onClick={onTrack} className={cn(heroButton, "border border-white/30 text-white hover:bg-white/10")}><MapPin size={16} />{t("Track truck")}</button>}
              {onEdit && ["pending", "assigned"].includes(shipment.status) && (
                <button type="button" onClick={onEdit} className={cn(heroButton, "bg-white text-[#0f5448] hover:bg-emerald-50")}>
                  <Pencil size={16} />{t("Edit booking")}
                </button>
              )}
              {onCancel && ["pending", "assigned"].includes(shipment.status) && (
                <button type="button" onClick={onCancel} className={cn(heroButton, "text-rose-100 hover:bg-rose-600 hover:text-white")}>
                  <Ban size={16} />{t("Cancel booking")}
                </button>
              )}
            </div>
          </div>
          <div className="mt-7 max-w-2xl">
            <div className="mb-2 flex justify-between text-xs font-medium text-emerald-50/80">
              <span>{t("Delivery progress")}</span><span>{shipment.progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-white transition-all" style={{ width: `${Math.min(100, Math.max(0, shipment.progress))}%` }} />
            </div>
          </div>
        </div>
        <div className="grid gap-px bg-[#edf2ef] sm:grid-cols-3">
          {[
            { label: "Customer", value: shipment.client_name },
            { label: "Truck & driver", value: [shipment.registration_number, shipment.driver_name].filter(Boolean).join(" · ") || t("Not assigned") },
            { label: "Freight charges", value: money(shipment.freight_amount) },
          ].map((item) => (
            <div key={item.label} className="bg-white px-6 py-4">
              <p className="text-[11px] font-medium uppercase tracking-[.06em] text-[#89a099]">{t(item.label)}</p>
              <p className="mt-1 text-sm font-semibold text-[#153d34]">{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {shipment.shipment_group_id && <section className="rounded-[18px] border border-[#dce8e3] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-[#153d34]">Linked booking · {shipment.group_number}</h3><p className="mt-1 text-xs text-[#789088]">Total {tons(shipment.group_weight_tons)} across {shipment.sibling_bilties?.length ?? 1} vehicle bilties. Each vehicle can run and invoice independently.</p></div><span className="rounded-full bg-[#edf7f3] px-3 py-1 text-xs font-bold text-[#0f5448]">{shipment.status === "pending" ? "Unassigned cargo" : shipment.registration_number ?? "Vehicle bilty"}</span></div>
        {!!shipment.route_stops?.length && <div className="mt-4 flex flex-wrap gap-2">{shipment.route_stops.map((stop, index) => <span key={stop.id} className="rounded-lg border border-[#dce8e3] bg-[#f8fbfa] px-3 py-1.5 text-xs font-semibold text-[#31584f]">{index + 1}. {stop.city}</span>)}</div>}
        {!!shipment.cargo_manifest?.length && <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{shipment.cargo_manifest.map((item, index) => <div key={`${item.id}-${index}`} className="rounded-xl border border-[#dce8e3] p-3"><p className="text-xs font-bold text-[#153d34]">{item.description}</p><p className="mt-1 text-xs text-[#68857c]">{shipment.route_stops?.find((stop) => stop.id === item.station_id)?.city ?? shipment.destination_city} · {tons(item.weight_tons)}{item.quantity ? ` · ${item.quantity} ${item.unit ?? "units"}` : ""}</p></div>)}</div>}
        {(shipment.sibling_bilties?.length ?? 0) > 1 && <div className="mt-4 border-t border-[#edf2ef] pt-4"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#789088]">Vehicle bilties</p><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{shipment.sibling_bilties?.map((bilty) => <button key={bilty.id} type="button" onClick={() => onViewBilty?.(bilty.id)} className={cn("rounded-xl border px-3 py-2 text-start text-xs transition hover:border-[#0f5448] hover:bg-[#f5faf8]", bilty.id === shipment.id ? "border-[#9ac4b5] bg-[#edf7f3]" : "border-[#dce8e3]")}><span className="font-bold text-[#153d34]">{bilty.consignment_number}</span><span className="mt-1 block text-[#68857c]">{bilty.registration_number ?? "Waiting for truck"} · {tons(bilty.cargo_weight_tons)} · {t(label("shipment", bilty.status))}</span></button>)}</div></div>}
      </section>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <section key={card.title} className="rounded-[18px] border border-[#dce8e3] bg-white p-5">
            <h3 className="mb-4 text-sm font-semibold text-[#153d34]">{t(card.title)}</h3>
            <dl className="space-y-3">
              {card.fields.map((field) => (
                <div key={field.label} className="border-b border-[#f0f4f2] pb-2 last:border-0 last:pb-0">
                  <dt className="text-[10px] font-medium uppercase tracking-[.06em] text-[#89a099]">{t(field.label)}</dt>
                  <dd className="mt-1 break-words text-[13px] font-medium text-[#36574e]">{field.value || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      {shipment.notes && (
        <section className="rounded-[20px] border border-[#dce8e3] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#153d34]">{t("Booking notes")}</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm text-[#54736b]">{shipment.notes}</p>
        </section>
      )}

      <section className="rounded-[18px] border border-[#dce8e3] bg-white p-5">
        <h3 className="text-sm font-semibold text-[#153d34]">{t("Shipment activity")}</h3>
        {shipment.events.length ? (
          <ol className="mt-5 space-y-4">
            {shipment.events.map((event) => (
              <li key={event.id} className="flex gap-3">
                <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-[#0f5448] ring-4 ring-[#e8f5f1]" />
                <div className="min-w-0 flex-1 border-b border-[#edf2ef] pb-4 last:border-0 last:pb-0">
                  <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                    <p className="text-xs font-semibold text-[#31584f]">{event.title}</p>
                    <time className="text-[11px] text-[#89a099]">{dateTime(event.occurred_at)}</time>
                  </div>
                  {event.description && <p className="mt-1 text-xs text-[#789088]">{event.description}</p>}
                  {event.location && <p className="mt-1 text-[11px] font-medium text-[#5f7e75]">{event.location}</p>}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-xs text-[#789088]">{t("No activity recorded yet.")}</p>
        )}
      </section>
      <ActivityHistory entity="shipment" id={shipment.id} />
    </div>
  );
}
