"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Ban, Building2, CalendarClock, Check, CheckCircle2, ChevronRight, CircleDot, FileText, Hourglass, Layers, Pencil, Phone, Plus, Printer, MapPin, PackageCheck, RefreshCw, Route, Search, Truck, X, FilePlus2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { BookingDialog } from "./booking-dialog";
import { Badge, Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { rupeesInWords } from "@/lib/amount-words";
import { DocumentDialog } from "@/components/print/document-dialog";
import type { Paged } from "@/components/ui/pagination";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { useAuth } from "@/components/auth/auth-provider";
import { InvoiceForm } from "./crm-resource-page";
import { useUrlSync } from "@/lib/url-state";
import { ActivityHistory } from "./activity-history";
import { AssignTruckDialog } from "./assign-truck-dialog";
import { advanceShipment, cancelShipment, CopyButton } from "./shipment-actions";

type Stats = { active: number; transit: number; pending: number; month_value: number };

type Shipment = { id: string; client_id: string; vehicle_id: string | null; invoice_id: string | null; shipment_number: string; consignment_number: string; client_name: string; origin_city: string; destination_city: string; status: string; progress: number; freight_amount: number; driver_name: string | null; registration_number: string | null; eta: string | null; load_number?: string | null; load_id?: string | null; cargo_weight_tons?: number | string | null; shipment_group_id?: string | null; group_number?: string | null; payment_mode?: string | null };
type ShipmentEvent = { id: string; event_type: string; title: string; description: string | null; location: string | null; occurred_at: string };
export type ShipmentDetail = Shipment & { cargo_description: string | null; cargo_quantities?: { unit: string; quantity: number }[]; cargo_manifest?: { id: string; description: string; station_id: string; weight_tons: number; quantity?: number; unit?: string }[]; group_number?: string | null; group_weight_tons?: number | string | null; route_stops?: { id: string; city: string; address?: string }[]; sibling_bilties?: { id: string; shipment_number: string; consignment_number: string; status: string; cargo_weight_tons: number | string; registration_number: string | null }[]; origin_address: string | null; destination_address: string | null; current_location: string | null; pickup_at: string | null; created_at: string; delivered_at: string | null; packages: number | null; payment_mode: string; consignee_name: string | null; consignee_phone: string | null; notes: string | null; events: ShipmentEvent[] };

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value);
const tons = (value: number | string | null | undefined) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
/** Row edge, progress bar and chip dot colour per status. */
const STATUS_UI: Record<string, { edge: string; bar: string; dot: string }> = {
  pending: { edge: "bg-amber-400", bar: "bg-amber-400", dot: "bg-amber-500" },
  assigned: { edge: "bg-cyan-500", bar: "bg-cyan-500", dot: "bg-cyan-500" },
  in_transit: { edge: "bg-sky-500", bar: "bg-sky-500", dot: "bg-sky-500" },
  delayed: { edge: "bg-rose-500", bar: "bg-rose-500", dot: "bg-rose-500" },
  delivered: { edge: "bg-emerald-500", bar: "bg-emerald-500", dot: "bg-emerald-500" },
  cancelled: { edge: "bg-slate-300", bar: "bg-slate-300", dot: "bg-slate-400" },
};
const tone = (status: string) => status === "delivered" ? "success" : status === "delayed" ? "danger" : status === "pending" ? "warning" : status === "in_transit" ? "info" : "neutral";
const PAGE_SIZE = 50;
const dateTime = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
const localDate = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export function ShipmentsWorkspace() {
  return <Suspense fallback={null}><ShipmentsFromUrl /></Suspense>;
}
function ShipmentsFromUrl() {
  const params = useSearchParams();
  return <ShipmentsView key={`${params.get("q") ?? ""}|${params.get("status") ?? ""}`} initialQuery={params.get("q") ?? ""} initialStatus={params.get("status") ?? ""} initialCreate={params.get("create") === "1"} restore={{ view: params.get("view"), bilty: params.get("bilty"), invoice: params.get("invoice"), edit: params.get("edit"), bill: params.get("bill") }} />;
}

/** Sub-page params kept in the URL so a refresh reopens the same view. */
type ShipmentRestore = { view: string | null; bilty: string | null; invoice: string | null; edit: string | null; bill: string | null };

function ShipmentsView({ initialQuery, initialStatus, initialCreate, restore }: { initialQuery: string; initialStatus: string; initialCreate: boolean; restore: ShipmentRestore }) {
  const t = useT();
  const router = useRouter();
  const { can } = useAuth();
  const [rows, setRows] = useState<Shipment[]>([]); const [query, setQuery] = useState(initialQuery); const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [statusFilter, setStatusFilter] = useState(initialStatus); const [biltyId, setBiltyId] = useState<string | null>(restore.bilty); const [total, setTotal] = useState(0); const [stats, setStats] = useState<Stats>({ active: 0, transit: 0, pending: 0, month_value: 0 });
  const [loadingMore, setLoadingMore] = useState(false); const loadingMoreRef = useRef(false); const loadMoreRequestRef = useRef(0);
  const [viewingId, setViewingId] = useState<string | null>(restore.view); const [detail, setDetail] = useState<ShipmentDetail | null>(null); const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null); const detailRequestRef = useRef(0);
  const [assigning, setAssigning] = useState<Shipment | null>(null); const [busyId, setBusyId] = useState<string | null>(null);
  // Only the id is needed: the booking form loads the rest.
  const [editing, setEditing] = useState<Shipment | null>(() => (restore.edit ? ({ id: restore.edit } as Shipment) : null));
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
  const [pendingBill, setPendingBill] = useState<string | null>(restore.bill);
  const [printInvoiceId, setPrintInvoiceId] = useState<string | null>(restore.invoice);
  useUrlSync({ view: viewingId, bilty: biltyId, invoice: printInvoiceId, edit: editing?.id, bill: invoiceShipment?.id ?? pendingBill });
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
  useEffect(() => {
    const timer = setTimeout(() => {
      if (restore.view) void openShipment({ id: restore.view } as Shipment);
      if (restore.bill) api.get<ShipmentDetail>(`/api/shipments/${restore.bill}`)
        .then((row) => setInvoiceShipment(row))
        .catch(() => { /* gone or no access: stay on the list */ })
        .finally(() => setPendingBill(null));
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once with the params the page opened with
  }, []);
  function closeShipment() {
    detailRequestRef.current += 1;
    setViewingId(null); setDetail(null); setDetailLoadingId(null);
  }
  function openAssignment(shipment: Shipment) { setAssigning(shipment); }
  const closeAssignment = useCallback(() => setAssigning(null), []);
  async function advance(shipment: Shipment) {
    const next = await advanceShipment(shipment, t, {
      setBusy: (busy) => setBusyId(busy ? shipment.id : null),
      onInvoice: can("nav.invoices") ? () => setInvoiceShipment({ ...shipment, status: "delivered" }) : undefined,
    });
    if (next) void load();
    return Boolean(next);
  }
  async function cancelBooking(shipment: Shipment) {
    const done = await cancelShipment(shipment, t);
    if (done) void load();
    return done;
  }


  if (!ready) return <PageSkeleton message={t("Loading bookings")} />;
  const statCards = [
    { label: "Open orders", value: stats.active, icon: PackageCheck, tone: "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)", filter: "" },
    { label: "Waiting for truck", value: stats.pending, icon: Hourglass, tone: "bg-amber-50 text-amber-600", filter: "pending" },
    { label: "On the way", value: stats.transit, icon: Truck, tone: "bg-sky-50 text-sky-600", filter: "in_transit" },
    { label: "Booked this month", value: money(stats.month_value), icon: Route, tone: "bg-violet-50 text-violet-600", filter: null },
  ];

  const iconButton = "grid size-9 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:border-(--fp-ln-9ebdb2) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-0f5448) disabled:opacity-60";
  const primaryButton = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-(--fp-bg-0f5448) px-3 text-xs font-bold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50";
  const softButton = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-(--fp-ln-cfe0da) bg-surface px-3 text-xs font-bold text-(--fp-tx-0f5448) transition hover:border-(--fp-ln-0f5448) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-50";
  /** Same rule as the details page: grouped bookings can only change while still waiting for a truck. */
  const canEditRow = (shipment: Shipment) => ["pending", "assigned"].includes(shipment.status) && (!shipment.shipment_group_id || shipment.status === "pending");

  // Row / card opens the booking details on click or Enter.
  const rowOpen = (shipment: Shipment) => ({
    tabIndex: 0,
    title: t("View details"),
    onClick: () => { if (detailLoadingId !== shipment.id) openShipment(shipment); },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (detailLoadingId !== shipment.id) openShipment(shipment); }
    },
  });

  // Same buttons for the table row and the mobile card: the next step first, then bilty / edit icons.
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
            <Truck size={14} />{t("Assign truck")}
          </button>
        )}
        {canAdvance && (
          <button type="button" onClick={() => advance(shipment)} disabled={busyId === shipment.id} className={cn(shipment.status === "assigned" ? primaryButton : softButton, fill && "flex-1")}>
            {busyId === shipment.id ? <RefreshCw size={14} className="animate-spin" /> : shipment.status === "assigned" ? <Route size={14} /> : <Check size={14} />}
            {shipment.status === "assigned" ? t("Start trip") : t("Mark delivered")}
          </button>
        )}
        {can("nav.invoices") && shipment.status === "delivered" && (
          shipment.invoice_id
            ? <button type="button" onClick={() => setPrintInvoiceId(shipment.invoice_id)} className={cn(softButton, fill && "flex-1")}><Printer size={14} />{t("Invoice")}</button>
            : <button type="button" onClick={() => setInvoiceShipment(shipment)} className={cn(primaryButton, fill && "flex-1")}><FilePlus2 size={14} />{t("Create invoice")}</button>
        )}
        {fill && shipment.status !== "pending" && !canAdvance && shipment.status !== "delivered" && <span className="flex-1" />}
        <button type="button" onClick={() => setBiltyId(shipment.id)} title={t("View / print bilty")} aria-label={t("View / print bilty")} className={iconButton}><Printer size={15} /></button>
        {canEditRow(shipment) && <button type="button" onClick={() => setEditing(shipment)} title={t("Edit booking")} aria-label={t("Edit booking")} className={iconButton}><Pencil size={14} /></button>}
        {can("nav.tracking") && shipment.vehicle_id && ["assigned", "in_transit", "delayed"].includes(shipment.status) && (
          <a href={`/tracking?vehicle_id=${encodeURIComponent(shipment.vehicle_id)}`} title={t("Track truck")} aria-label={t("Track truck")} className={iconButton}><MapPin size={15} /></a>
        )}
      </div>
    );
  };
  const statusChips = ["", "pending", "assigned", "in_transit", "delayed", "delivered", "cancelled"];

  return (
    <div className="space-y-6">
      {printInvoiceId ? (
        <DocumentDialog kind="invoice" id={printInvoiceId} presentation="page" onClose={() => setPrintInvoiceId(null)} />
      ) : biltyId ? (
        <DocumentDialog kind="bilty" id={biltyId} presentation="page" onClose={() => setBiltyId(null)} />
      ) : (
      <>
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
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
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)"
            >
              <ArrowLeft size={17} className="rtl:rotate-180" />
            </button>
          )}
          <div>
            <h2 className="text-2xl font-bold tracking-[-.025em] text-(--fp-tx-102d27)">
              {invoiceShipment ? t("Add invoice") : editing ? t("Edit booking") : creating ? t("Create shipment") : viewingId ? t("Shipment details") : t("Bookings")}
            </h2>
            <p className="mt-1 max-w-xl text-sm text-(--fp-tx-789088)">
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
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white transition-colors hover:bg-(--fp-bg-0b4239)"
          >
            <Plus size={17} />
            {t("New booking")}
          </button>
        )}
      </header>

      {invoiceShipment ? (
        <section>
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
            onAssign={detail.status === "pending" ? () => openAssignment(detail) : undefined}
            onAdvance={["assigned", "in_transit", "delayed"].includes(detail.status) ? async () => { if (await advance(detail)) void openShipment(detail); } : undefined}
            advancing={busyId === detail.id}
          />
        ) : (
          <div className="grid min-h-64 place-items-center rounded-[24px] border border-(--fp-ln-dce8e3) bg-surface text-sm font-semibold text-(--fp-tx-789088)">
            <span className="flex items-center gap-2"><RefreshCw size={17} className="animate-spin" />{t("Loading shipment details…")}</span>
          </div>
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {statCards.map(({ label: title, value, icon: Icon, tone: iconTone, filter }) => {
              const on = filter !== null && statusFilter === filter && (filter !== "" || !statusFilter);
              const Tag = filter === null ? "div" : "button";
              return <Tag key={title} {...(filter === null ? {} : { type: "button" as const, onClick: () => { setStatusFilter(filter); setLoading(true); } })}
                className={cn("flex min-w-0 items-center gap-3 rounded-[18px] border bg-surface p-3 text-start transition sm:p-4", filter !== null && "hover:-translate-y-0.5 hover:shadow-md", on && filter !== "" ? "border-(--fp-ln-0f5448) ring-2 ring-(--fp-ln-0f5448)/15" : "border-(--fp-ln-dce8e3)")}>
                <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl", iconTone)}><Icon size={20} /></div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(title)}</p>
                  <p className="mt-0.5 truncate text-lg font-bold tracking-tight text-(--fp-tx-153d34) tabular-nums sm:text-2xl">{value}</p>
                </div>
              </Tag>;
            })}
          </div>

          <Card className="overflow-hidden border-(--fp-ln-dce8e3)">
            <div className="space-y-3 border-b border-(--fp-ln-edf2ef) p-3 sm:p-4">
              <div className="flex gap-2 sm:gap-3">
                <label className="relative min-w-0 flex-1">
                  {loading
                    ? <RefreshCw size={17} className="absolute start-3 top-1/2 -translate-y-1/2 animate-spin text-(--fp-tx-0f5448)" />
                    : <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-8ba099)" />}
                  <input
                    value={query}
                    onChange={(event) => { setQuery(event.target.value); setLoading(true); }}
                    placeholder={t("Search order, bilty no., customer or route...")}
                    className="h-11 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-10 pe-9 text-sm outline-none transition focus:border-(--fp-ln-66a595) focus:bg-surface focus:ring-4 focus:ring-emerald-50"
                  />
                  {query && <button type="button" onClick={() => { setQuery(""); setLoading(true); }} aria-label={t("Clear")} className="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-(--fp-tx-8ba099) hover:bg-(--fp-bg-eef3f1)"><X size={14} /></button>}
                </label>
                <button type="button" onClick={load} aria-label={t("Refresh shipments")} title={t("Refresh")} className="grid size-11 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) text-(--fp-tx-54736b) transition hover:bg-(--fp-bg-f2f7f5)">
                  <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                </button>
              </div>
              <div className="scrollbar-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
                {statusChips.map((status) => { const on = statusFilter === status; return <button key={status || "all"} type="button" onClick={() => { setStatusFilter(status); setLoading(true); }}
                  className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white" : "border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2)")}>
                  {status && <span className={cn("size-1.5 rounded-full", STATUS_UI[status]?.dot)} />}{status ? t(label("shipment", status)) : t("All")}
                  {on && status !== "" && <span className="rounded-full bg-white/20 px-1.5 text-[10px] font-bold">{total}</span>}
                </button>; })}
              </div>
            </div>

            <div
              className="max-h-[68vh] overflow-y-auto overflow-x-hidden"
              onScroll={(event) => {
                const element = event.currentTarget;
                if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) {
                  void loadMore();
                }
              }}
            >
              {/* Compact screens: one card per booking */}
              <ul className="space-y-2.5 p-3 xl:hidden">
                {rows.map((shipment) => { const ui = STATUS_UI[shipment.status] ?? STATUS_UI.assigned; return (
                  <li key={shipment.id} {...rowOpen(shipment)} className="relative cursor-pointer space-y-3 overflow-hidden rounded-2xl border border-(--fp-ln-e3ece8) bg-surface p-4 ps-5 outline-none transition hover:border-(--fp-ln-9ebdb2) hover:shadow-sm focus-visible:ring-2 focus-visible:ring-(--fp-ln-0f5448)/30">
                    <span className={cn("absolute inset-y-0 start-0 w-1", ui.edge)} />
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate text-sm font-bold text-(--fp-tx-153d34)">{shipment.shipment_number}<CopyButton value={shipment.shipment_number} label={t("Order no. copied")} className="opacity-100" />{detailLoadingId === shipment.id && <RefreshCw size={13} className="shrink-0 animate-spin text-(--fp-tx-0f5448)" />}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-(--fp-tx-89a099)"><span className="truncate">{shipment.consignment_number}{shipment.group_number ? ` · ${shipment.group_number}` : ""}</span><CopyButton value={shipment.consignment_number} label={t("Bilty no. copied")} className="opacity-100" /></p>
                      </div>
                      <Badge tone={tone(shipment.status)}>{t(label("shipment", shipment.status))}</Badge>
                    </div>
                    <div className="rounded-xl bg-(--fp-bg-f8fbfa) px-3 py-2">
                      <p className="truncate text-[13px] font-semibold text-(--fp-tx-31584f)">{shipment.client_name}</p>
                      <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs font-semibold text-(--fp-tx-54736b)"><CircleDot size={12} className="shrink-0 text-(--fp-tx-0f5448)" /><span className="truncate">{shipment.origin_city}</span><span className="text-(--fp-tx-b8cec7)">→</span><MapPin size={12} className="shrink-0 text-(--fp-tx-ef6c3b)" /><span className="truncate">{shipment.destination_city}</span></p>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="flex min-w-0 items-center gap-1.5 text-(--fp-tx-54736b)"><Truck size={13} className="shrink-0" /><span className="truncate">{shipment.registration_number ?? t("No truck yet")} · {shipment.driver_name ?? t("No driver")}</span></span>
                      {Number(shipment.freight_amount) > 0 ? <span className="shrink-0 text-sm font-bold text-(--fp-tx-153d34) tabular-nums">{money(shipment.freight_amount)}</span> : <span className="shrink-0 text-xs font-bold text-amber-600">{t("Charges not set")}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", ui.bar)} style={{ width: `${shipment.progress}%` }} /></div>
                      <span className="w-9 text-end text-xs font-semibold text-(--fp-tx-6b847c) tabular-nums">{shipment.progress}%</span>
                    </div>
                    {renderActions(shipment, true)}
                  </li>
                ); })}
                {!loading && !rows.length && <li className="grid place-items-center py-16 text-center"><PackageCheck size={26} className="text-(--fp-tx-b3c6c0)" /><p className="mt-2 text-sm font-semibold text-(--fp-tx-789088)">{t("No shipments found.")}</p></li>}
                {loadingMore && <li className="py-4 text-center text-xs font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more shipments…")}</span></li>}
              </ul>

              {/* Wide screens: fixed columns so every row lines up */}
              <table className="hidden w-full table-fixed text-start xl:table">
                <colgroup>
                  <col className="w-[15%]" />
                  <col className="w-[20%]" />
                  <col className="w-[15%]" />
                  <col className="w-[10%]" />
                  <col className="w-[10%]" />
                  <col className="w-[11%]" />
                  <col className="w-[19%]" />
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-(--fp-ln-e6eeeb) bg-(--fp-bg-f9fbfa) text-[11px] font-semibold uppercase tracking-[.06em] text-(--fp-tx-89a099)">
                    <th className="py-3.5 pe-3 ps-6 text-start align-middle">{t("Order & bilty")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Customer & route")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Truck & driver")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Progress")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Charges")}</th>
                    <th className="px-3 py-3.5 text-start align-middle">{t("Status")}</th>
                    <th className="px-4 py-3.5 text-start align-middle">{t("Action")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--fp-ln-edf2ef)">
                  {rows.map((shipment) => { const ui = STATUS_UI[shipment.status] ?? STATUS_UI.assigned; return (
                    <tr key={shipment.id} {...rowOpen(shipment)} className="group cursor-pointer outline-none transition hover:bg-(--fp-bg-f6faf8) focus-visible:bg-(--fp-bg-f2f7f5)">
                      <td className="relative py-3.5 pe-3 ps-6 align-middle">
                        <span className={cn("absolute inset-y-2 start-2 w-1 rounded-full", ui.edge)} />
                        <p className="flex items-center gap-1 text-sm font-bold text-(--fp-tx-153d34) group-hover:text-(--fp-tx-0f5448)" title={shipment.shipment_number}><span className="truncate group-hover:underline">{shipment.shipment_number}</span><CopyButton value={shipment.shipment_number} label={t("Order no. copied")} />{detailLoadingId === shipment.id && <RefreshCw size={13} className="shrink-0 animate-spin" />}</p>
                        <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-(--fp-tx-89a099)" title={shipment.consignment_number}><span className="truncate">{shipment.consignment_number}{shipment.group_number ? ` · ${shipment.group_number}` : ""}</span><CopyButton value={shipment.consignment_number} label={t("Bilty no. copied")} /></p>
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <p className="truncate text-[13px] font-semibold text-(--fp-tx-31584f)" title={shipment.client_name}>{shipment.client_name}</p>
                        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs font-semibold text-(--fp-tx-6b847c)" title={`${shipment.origin_city} → ${shipment.destination_city}`}>
                          <CircleDot size={12} className="shrink-0 text-(--fp-tx-0f5448)" /><span className="truncate">{shipment.origin_city}</span><span className="shrink-0 text-(--fp-tx-b8cec7)">→</span><MapPin size={12} className="shrink-0 text-(--fp-tx-ef6c3b)" /><span className="truncate">{shipment.destination_city}</span>
                        </p>
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        {shipment.registration_number ? <>
                          <p className="inline-flex max-w-full items-center gap-1.5 truncate rounded-md bg-(--fp-bg-f2f7f5) px-2 py-0.5 font-mono text-xs font-bold text-(--fp-tx-31584f)"><Truck size={12} className="shrink-0" />{shipment.registration_number}</p>
                          <p className="mt-1 truncate text-xs text-(--fp-tx-849b94)">{shipment.driver_name ?? t("No driver")}{shipment.load_number ? ` · ${shipment.load_number}` : ""}</p>
                        </> : <p className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700"><Hourglass size={12} />{t("No truck yet")}</p>}
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", ui.bar)} style={{ width: `${shipment.progress}%` }} /></div>
                          <span className="w-9 shrink-0 text-end text-xs font-semibold text-(--fp-tx-6b847c) tabular-nums">{shipment.progress}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        {Number(shipment.freight_amount) > 0 ? <p className="whitespace-nowrap text-sm font-bold text-(--fp-tx-153d34) tabular-nums">{money(shipment.freight_amount)}</p> : <p className="whitespace-nowrap text-xs font-bold text-amber-600">{t("Not set")}</p>}
                        {shipment.payment_mode && <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-wide text-(--fp-tx-9aaea8)">{t(label("payment", shipment.payment_mode))}</p>}
                      </td>
                      <td className="px-3 py-3.5 align-middle"><Badge tone={tone(shipment.status)}>{t(label("shipment", shipment.status))}</Badge></td>
                      <td className="px-4 py-3.5 align-middle">{renderActions(shipment)}</td>
                    </tr>
                  ); })}
                  {!loading && !rows.length && (
                    <tr><td colSpan={7} className="py-16 text-center"><PackageCheck size={26} className="mx-auto text-(--fp-tx-b3c6c0)" /><p className="mt-2 text-sm font-semibold text-(--fp-tx-789088)">{t("No shipments found.")}</p></td></tr>
                  )}
                  {loadingMore && (
                    <tr><td colSpan={7} className="py-4 text-center text-xs font-semibold text-(--fp-tx-789088)"><span className="inline-flex items-center gap-2"><RefreshCw size={14} className="animate-spin" />{t("Loading more shipments…")}</span></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-(--fp-ln-edf2ef) px-4 py-3 text-xs text-(--fp-tx-789088) sm:px-5">
              <span>{t("Showing {count} of {total} shipments", { count: rows.length, total })}</span>
              {rows.length < total && <span>{t("Scroll to load more")}</span>}
            </div>
          </Card>
        </>
      )}
      </>
      )}
    {assigning && <AssignTruckDialog shipment={assigning} onClose={closeAssignment} onAssigned={() => {
      const reopen = viewingId === assigning.id;
      setAssigning(null); void load();
      if (reopen) void openShipment(assigning);
    }} />}
    </div>
  );
}

/** Colour theme per status for the shipment page (pill, accent bar, stepper). */
const DETAIL_THEME: Record<string, { pill: string; dot: string; bar: string; soft: string; text: string }> = {
  pending: { pill: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500", bar: "bg-amber-500", soft: "bg-amber-50", text: "text-amber-700" },
  assigned: { pill: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500", bar: "bg-indigo-500", soft: "bg-indigo-50", text: "text-indigo-700" },
  in_transit: { pill: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500", bar: "bg-sky-500", soft: "bg-sky-50", text: "text-sky-700" },
  delayed: { pill: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500", bar: "bg-rose-500", soft: "bg-rose-50", text: "text-rose-700" },
  delivered: { pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", bar: "bg-emerald-500", soft: "bg-emerald-50", text: "text-emerald-700" },
  cancelled: { pill: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400", bar: "bg-slate-400", soft: "bg-slate-50", text: "text-slate-600" },
};
const initialsOf = (name: string | null | undefined) => (name ?? "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";

/** Neutral card with a small heading, used for each block of the shipment page. */
function DetailPanel({ title, children, aside, className }: { title: string; children: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  const t = useT();
  return <section className={cn("min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]", className)}>
    <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5"><h3 className="min-w-0 flex-1 text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t(title)}</h3>{aside}</div>
    <div className="p-5">{children}</div>
  </section>;
}
/** Label + value in the summary list. */
function SummaryRow({ k, v, strong = false }: { k: string; v: React.ReactNode; strong?: boolean }) {
  const t = useT();
  return <div className="flex items-start justify-between gap-4 py-2.5 text-sm"><dt className="shrink-0 text-slate-500">{t(k)}</dt><dd className={cn("min-w-0 text-end", strong ? "font-bold text-slate-900" : "font-medium text-slate-700")}>{v || "—"}</dd></div>;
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
  onAssign,
  onAdvance,
  advancing,
}: {
  shipment: ShipmentDetail;
  onPrint: () => void;
  onInvoice?: () => void;
  invoiceExists?: boolean;
  onTrack?: () => void;
  onEdit?: () => void;
  onCancel?: () => void;
  onViewBilty?: (id: string) => void;
  onAssign?: () => void;
  onAdvance?: () => void;
  advancing?: boolean;
}) {
  const t = useT();
  const status = shipment.status;
  const theme = DETAIL_THEME[status] ?? DETAIL_THEME.assigned;
  const cancelled = status === "cancelled";
  const editable = ["pending", "assigned"].includes(status);
  const charges = Number(shipment.freight_amount);
  const paymentText = shipment.payment_mode ? t(label("payment", shipment.payment_mode)) : "—";
  const quantities = shipment.cargo_quantities?.length ? shipment.cargo_quantities.map((row) => `${row.quantity} ${row.unit}`).join(" · ") : null;
  const midStops = (shipment.route_stops ?? []).slice(0, -1);
  const progress = Math.min(100, Math.max(0, shipment.progress));

  const order = ["pending", "assigned", "in_transit", "delivered"];
  const reached = status === "delayed" ? 2 : order.indexOf(status);
  const eventTime = (types: string[]) => shipment.events.find((e) => types.includes(e.event_type))?.occurred_at ?? null;
  const steps = [
    { title: "Booked", time: shipment.created_at, icon: PackageCheck },
    { title: "Truck assigned", time: eventTime(["assigned", "added_to_load"]), icon: Truck },
    { title: status === "delayed" ? "Delayed" : "On the way", time: eventTime(["in_transit", "trip_started"]), icon: Route },
    { title: "Delivered", time: shipment.delivered_at, icon: CheckCircle2 },
  ];

  const nextStep = status === "pending" && onAssign ? { label: t("Assign truck"), icon: Truck, run: onAssign }
    : status === "assigned" && onAdvance ? { label: t("Start trip"), icon: Route, run: onAdvance }
    : ["in_transit", "delayed"].includes(status) && onAdvance ? { label: t("Mark delivered"), icon: CheckCircle2, run: onAdvance }
    : status === "delivered" && onInvoice ? { label: t(invoiceExists ? "Print invoice" : "Create invoice"), icon: invoiceExists ? Printer : FilePlus2, run: onInvoice }
    : null;
  const ghost = "inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50";

  return (
    <div className="space-y-5">
      {/* header */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
        <div className={cn("h-1", theme.bar)} />
        <div className="p-5 sm:p-7">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1", theme.pill)}>
                  <span className="relative flex size-2">{["in_transit", "delayed"].includes(status) && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", theme.dot)} />}<span className={cn("relative inline-flex size-2 rounded-full", theme.dot)} /></span>
                  {t(label("shipment", status))}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-500">{shipment.shipment_number}</span>
                {shipment.group_number && <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-500">{shipment.group_number}</span>}
              </div>
              <h2 className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                <span>{shipment.origin_city}</span>
                <span className="flex items-center text-slate-300"><span className="h-px w-6 bg-slate-300 sm:w-10" /><ChevronRight size={20} className="rtl:rotate-180" /></span>
                <span>{shipment.destination_city}</span>
              </h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-500">
                <span className="inline-flex items-center gap-1.5"><Building2 size={14} className="text-slate-400" />{shipment.client_name}</span>
                <span className="inline-flex items-center gap-1.5"><FileText size={14} className="text-slate-400" /><span className="font-mono">{shipment.consignment_number}</span></span>
                {shipment.load_number && <span className="inline-flex items-center gap-1.5"><Layers size={14} className="text-slate-400" />{shipment.load_number}</span>}
                <span className="inline-flex items-center gap-1.5"><CalendarClock size={14} className="text-slate-400" />{dateTime(shipment.created_at)}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 xl:justify-end">
              {onCancel && editable && <button type="button" onClick={onCancel} className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"><Ban size={16} />{t("Cancel")}</button>}
              {onTrack && <button type="button" onClick={onTrack} className={ghost}><MapPin size={16} />{t("Track")}</button>}
              {onEdit && editable && <button type="button" onClick={onEdit} className={ghost}><Pencil size={15} />{t("Edit")}</button>}
              <button type="button" onClick={onPrint} className={ghost}><Printer size={16} />{t("Bilty")}</button>
              {status === "delivered" && onInvoice && nextStep?.run !== onInvoice && <button type="button" onClick={onInvoice} className={ghost}>{invoiceExists ? <Printer size={16} /> : <FilePlus2 size={16} />}{t(invoiceExists ? "Invoice" : "Create invoice")}</button>}
              {nextStep && <button type="button" disabled={advancing} onClick={nextStep.run} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{advancing ? <RefreshCw size={16} className="animate-spin" /> : <nextStep.icon size={16} />}{nextStep.label}</button>}
            </div>
          </div>

          {/* stepper */}
          {cancelled ? <div className="mt-6 flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600"><Ban size={18} />{t("This booking was cancelled.")}</div>
          : <div className="mt-7">
            <div className="relative mx-5 h-1 rounded-full bg-slate-100 sm:mx-6"><div className={cn("absolute inset-y-0 start-0 rounded-full transition-all", theme.bar)} style={{ width: `${Math.max(0, reached) / (steps.length - 1) * 100}%` }} /></div>
            <ol className="-mt-[22px] grid grid-cols-4">
              {steps.map((s, i) => { const done = i <= reached; const current = i === reached && status !== "delivered"; return <li key={s.title} className={cn("flex flex-col items-center text-center", i === 0 && "items-start text-start", i === steps.length - 1 && "items-end text-end")}>
                <span className={cn("grid size-10 place-items-center rounded-full border-4 border-surface transition", done ? cn(theme.bar, "text-white") : "bg-slate-100 text-slate-400", current && "shadow-[0_0_0_4px_rgba(15,23,42,.06)]")}><s.icon size={16} /></span>
                <p className={cn("mt-2 text-xs font-semibold sm:text-sm", done ? "text-slate-900" : "text-slate-400")}>{t(s.title)}</p>
                <p className="text-[11px] text-slate-400">{done ? (s.time ? dateTime(s.time) : t("Done")) : t("Not yet")}</p>
              </li>; })}
            </ol>
          </div>}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {/* journey */}
          <DetailPanel title="Journey" aside={<span className="text-xs font-semibold text-slate-500">{progress}% {t("done")}</span>}>
            <ol className="relative">
              {[
                { kind: "from", city: shipment.origin_city, address: shipment.origin_address, label: t("Pickup"), time: shipment.pickup_at, who: shipment.client_name },
                ...midStops.map((stop) => ({ kind: "stop", city: stop.city, address: stop.address ?? null, label: t("Stop"), time: null, who: null })),
                { kind: "to", city: shipment.destination_city, address: shipment.destination_address, label: status === "delivered" ? t("Delivered") : t("Delivery"), time: status === "delivered" ? shipment.delivered_at : shipment.eta, who: shipment.consignee_name },
              ].map((p, i, all) => <li key={`${p.city}-${i}`} className="relative flex gap-4 pb-6 last:pb-0">
                {i < all.length - 1 && <span className="absolute start-[15px] top-9 bottom-0 w-px border-s-2 border-dashed border-slate-200" />}
                <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-surface", p.kind === "from" ? "bg-indigo-solid text-white" : p.kind === "to" ? "bg-orange-500 text-white" : "bg-slate-200 text-slate-600")}>{p.kind === "from" ? <CircleDot size={15} /> : p.kind === "to" ? <MapPin size={15} /> : <span className="text-[11px] font-bold">{i}</span>}</span>
                <div className="min-w-0 flex-1 rounded-xl border border-slate-200 p-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-400">{p.label}</p>
                    {p.time && <p className="text-xs font-medium text-slate-500">{dateTime(p.time)}</p>}
                  </div>
                  <p className="mt-0.5 text-base font-bold text-slate-900">{p.city}</p>
                  <p className="text-sm text-slate-500">{p.address || t("Address not given")}</p>
                  {p.who && <p className="mt-1.5 text-xs font-medium text-slate-600">{p.kind === "from" ? t("Sender") : t("Receiver")}: {p.who}</p>}
                </div>
              </li>)}
            </ol>
          </DetailPanel>

          {/* parties */}
          <div className="grid gap-5 md:grid-cols-2">
            <DetailPanel title="Sender">
              <div className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-indigo-50 text-sm font-bold text-indigo-700">{initialsOf(shipment.client_name)}</span>
                <div className="min-w-0"><p className="truncate text-base font-bold text-slate-900">{shipment.client_name}</p><p className="text-xs text-slate-500">{t("Customer")}</p></div>
              </div>
            </DetailPanel>
            <DetailPanel title="Receiver">
              <div className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-orange-50 text-sm font-bold text-orange-700">{initialsOf(shipment.consignee_name ?? shipment.client_name)}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-base font-bold text-slate-900">{shipment.consignee_name || t("As told by sender")}</p><p className="text-xs text-slate-500">{shipment.consignee_phone || t("No phone")}</p></div>
                {shipment.consignee_phone && <a href={`tel:${shipment.consignee_phone.replace(/\s/g, "")}`} aria-label={t("Call")} title={t("Call")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50"><Phone size={16} /></a>}
              </div>
            </DetailPanel>
          </div>

          {/* cargo */}
          <DetailPanel title="Cargo">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[["Goods", shipment.cargo_description], ["Weight", Number(shipment.cargo_weight_tons) > 0 ? tons(shipment.cargo_weight_tons) : null], ["Packages", shipment.packages ? shipment.packages.toLocaleString("en-PK") : null], ["Quantities", quantities]].map(([k, v]) => <div key={k as string} className="min-w-0"><dt className="text-xs text-slate-500">{t(k as string)}</dt><dd className="mt-0.5 truncate text-sm font-semibold text-slate-900">{v || "—"}</dd></div>)}
            </dl>
            {!!shipment.cargo_manifest?.length && shipment.cargo_manifest.length > 1 && <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-sm"><thead><tr className="bg-slate-50 text-xs text-slate-500"><th className="px-3 py-2 text-start font-medium">{t("Item")}</th><th className="px-3 py-2 text-start font-medium">{t("Unload at")}</th><th className="px-3 py-2 text-end font-medium">{t("Weight")}</th></tr></thead>
                <tbody>{shipment.cargo_manifest.map((item, index) => <tr key={`${item.id}-${index}`} className="border-t border-slate-100"><td className="px-3 py-2.5 font-medium text-slate-900">{item.description}{item.quantity ? <span className="ms-1.5 text-xs text-slate-400">{item.quantity} {item.unit ?? ""}</span> : null}</td><td className="px-3 py-2.5 text-slate-600">{shipment.route_stops?.find((stop) => stop.id === item.station_id)?.city ?? shipment.destination_city}</td><td className="px-3 py-2.5 text-end font-semibold text-slate-900">{tons(item.weight_tons)}</td></tr>)}</tbody>
              </table>
            </div>}
          </DetailPanel>

          {/* split booking */}
          {shipment.shipment_group_id && (shipment.sibling_bilties?.length ?? 0) > 1 && <DetailPanel title="Split across trucks" aside={<span className="text-xs font-semibold text-slate-500">{t("{count} bilties · {weight}", { count: shipment.sibling_bilties?.length ?? 0, weight: tons(shipment.group_weight_tons) })}</span>}>
            <div className="grid gap-2 sm:grid-cols-2">{shipment.sibling_bilties?.map((bilty) => <button key={bilty.id} type="button" onClick={() => onViewBilty?.(bilty.id)} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition hover:border-slate-300 hover:bg-slate-50", bilty.id === shipment.id ? "border-slate-300 bg-slate-50" : "border-slate-200")}>
              <span className={cn("size-2 shrink-0 rounded-full", (DETAIL_THEME[bilty.status] ?? DETAIL_THEME.assigned).dot)} />
              <span className="min-w-0 flex-1"><span className="block truncate font-mono text-xs font-semibold text-slate-900">{bilty.consignment_number}</span><span className="block truncate text-xs text-slate-500">{bilty.registration_number ?? t("Waiting for truck")} · {tons(bilty.cargo_weight_tons)} · {t(label("shipment", bilty.status))}</span></span>
              {bilty.id === shipment.id ? <span className="text-[10px] font-semibold text-slate-500">{t("This one")}</span> : <ChevronRight size={14} className="text-slate-300 rtl:rotate-180" />}
            </button>)}</div>
          </DetailPanel>}

          {shipment.notes && <DetailPanel title="Booking notes"><p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{shipment.notes}</p></DetailPanel>}

          {/* events */}
          <DetailPanel title="Shipment activity">
            {shipment.events.length ? <ol className="space-y-0">
              {shipment.events.map((event, i) => <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
                {i < shipment.events.length - 1 && <span className="absolute start-[5px] top-4 bottom-0 w-px bg-slate-200" />}
                <span className={cn("relative mt-1.5 size-[11px] shrink-0 rounded-full ring-4 ring-surface", i === 0 ? theme.dot : "bg-slate-300")} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-col justify-between gap-0.5 sm:flex-row sm:items-baseline"><p className="text-sm font-semibold text-slate-900">{event.title}</p><time className="text-xs text-slate-400">{dateTime(event.occurred_at)}</time></div>
                  {event.description && <p className="mt-0.5 text-sm text-slate-500">{event.description}</p>}
                  {event.location && <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-400"><MapPin size={11} />{event.location}</p>}
                </div>
              </li>)}
            </ol> : <p className="text-sm text-slate-500">{t("No activity recorded yet.")}</p>}
          </DetailPanel>
        </div>

        {/* side */}
        <aside className="min-w-0 space-y-5 xl:sticky xl:top-24 xl:self-start">
          {/* money summary */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
            <div className="px-5 pb-4 pt-5">
              <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{t("Charges")}</p>
              <p className={cn("mt-1 text-3xl font-bold tracking-tight", charges > 0 ? "text-slate-900" : "text-amber-600")}>{charges > 0 ? money(charges) : t("Not set")}</p>
              {charges > 0 && <p className="mt-1 text-xs text-slate-500">{rupeesInWords(charges)}</p>}
            </div>
            <dl className="divide-y divide-slate-100 border-t border-slate-100 px-5">
              <SummaryRow k="Payment" v={<span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-semibold", shipment.payment_mode === "to_pay" ? "bg-orange-50 text-orange-700" : shipment.payment_mode === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-700")}>{paymentText}</span>} />
              <SummaryRow k="Weight" v={Number(shipment.cargo_weight_tons) > 0 ? tons(shipment.cargo_weight_tons) : null} />
              <SummaryRow k="Packages" v={shipment.packages?.toLocaleString("en-PK")} />
              <SummaryRow k="Pickup" v={shipment.pickup_at ? dateTime(shipment.pickup_at) : null} />
              <SummaryRow k={status === "delivered" ? "Delivered" : "Expected delivery"} v={(status === "delivered" ? shipment.delivered_at : shipment.eta) ? dateTime(status === "delivered" ? shipment.delivered_at : shipment.eta) : null} strong />
            </dl>
            {shipment.payment_mode === "to_pay" && charges > 0 && <p className="border-t border-slate-100 bg-orange-50/60 px-5 py-3 text-xs font-medium text-orange-800">{t("Driver collects {amount} at delivery", { amount: money(charges) })}</p>}
            {charges <= 0 && <p className="border-t border-slate-100 bg-amber-50/60 px-5 py-3 text-xs font-medium text-amber-800">{t("Add the transport charges with Edit, or from the trip page after a truck is assigned.")}</p>}
          </section>

          {/* truck */}
          <DetailPanel title="Truck & driver">
            {shipment.registration_number ? <div className="space-y-3">
              <div className="flex items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Truck size={19} /></span><div className="min-w-0"><p className="font-mono text-sm font-bold tracking-wide text-slate-900">{shipment.registration_number}</p><p className="text-xs text-slate-500">{shipment.load_number ? `${t("Trip")} ${shipment.load_number}` : t("Truck")}</p></div></div>
              <div className="flex items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">{initialsOf(shipment.driver_name)}</span><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{shipment.driver_name ?? "—"}</p><p className="text-xs text-slate-500">{t("Driver")}</p></div></div>
              {onTrack && <button type="button" onClick={onTrack} className="mt-1 inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"><MapPin size={15} />{t("Track on map")}</button>}
            </div> : <div className="text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-amber-50 text-amber-600"><Hourglass size={20} /></span>
              <p className="mt-3 text-sm font-semibold text-slate-900">{t("No truck yet")}</p>
              <p className="mt-0.5 text-xs text-slate-500">{t("Assign a free truck and driver to send this booking.")}</p>
              {onAssign && status === "pending" && <button type="button" onClick={onAssign} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-semibold text-white hover:bg-(--fp-bg-0b4239)"><Truck size={15} />{t("Assign truck")}</button>}
            </div>}
          </DetailPanel>

          <ActivityHistory entity="shipment" id={shipment.id} />
        </aside>
      </div>
    </div>
  );
}
