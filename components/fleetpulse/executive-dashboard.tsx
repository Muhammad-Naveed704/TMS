"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { subMonths } from "date-fns";
import {
  ArrowLeft,
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  Database,
  Download,
  Fuel,
  MapPin,
  CheckCircle2,
  FilePlus2,
  FileText,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  ScrollText,
  Search,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Badge } from "@/components/ui/primitives";
import { DateRangePicker, type DateRangePreset } from "@/components/ui/date-range-picker";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { PageSkeleton } from "@/components/ui/app-loader";
import { BookingDialog } from "./booking-dialog";
import { DocumentDialog } from "@/components/print/document-dialog";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { useAuth } from "@/components/auth/auth-provider";
import { ShipmentDetailPage, type ShipmentDetail } from "./shipments-workspace";
import { AssignTruckDialog } from "./assign-truck-dialog";
import { advanceShipment, cancelShipment, CopyButton } from "./shipment-actions";

type Kpis = { revenue: number; expenses: number; profit: number; margin: number; shipments: number; delivered: number; cancelled: number; tonnage: number; on_time_rate: number; on_time_measured: number };
type DashboardData = {
  period: { from: string; to: string; compareFrom: string; compareTo: string; compare: CompareMode };
  options: { hubs: string[]; corridors: string[]; vehicle_types: string[]; clients: { id: string; name: string }[]; drivers: { id: string; name: string }[] };
  current: Kpis;
  previous: Kpis;
  change: { revenue: number; shipments: number; on_time_rate: number; expenses: number; profit: number; margin: number };
  shipments: {
    active_shipments: number;
    in_transit: number;
    pending: number;
    delivered_today: number;
    exceptions: number;
    on_time_rate: number;
  };
  fleet: {
    total: number;
    on_route: number;
    available: number;
    maintenance: number;
    utilization: number;
  };
  finance: { revenue: number; expenses: number; receivables: number; overdue: number };
  drivers: {
    total: number;
    available: number;
    average_score: number;
    hours_alerts: number;
  };
  trend: { date?: string; day: string; revenue: number; loads: number }[];
  recentShipments: LiveShipment[];
  recentTotal: number;
  alerts: { type: string; title: string; due: string }[];
};

type CompareMode = "previous" | "last_year" | "last_month";
type Filters = { origin: string; corridor: string; vehicle_type: string; client_id: string; driver_id: string };

type LiveShipment = {
  id: string;
  shipment_number: string;
  consignment_number: string;
  client_name: string;
  origin_city: string;
  destination_city: string;
  status: string;
  progress: number;
  eta: string | null;
  freight_amount: number;
  driver_name: string | null;
  registration_number: string | null;
  created_at?: string;
  client_id?: string;
  vehicle_id?: string | null;
  load_id?: string | null;
  load_number?: string | null;
  shipment_group_id?: string | null;
  invoice_id?: string | null;
  payment_mode?: string | null;
};

const emptyKpis: Kpis = { revenue: 0, expenses: 0, profit: 0, margin: 0, shipments: 0, delivered: 0, cancelled: 0, tonnage: 0, on_time_rate: 0, on_time_measured: 0 };
const fallback: DashboardData = {
  period: { from: "", to: "", compareFrom: "", compareTo: "", compare: "previous" },
  options: { hubs: [], corridors: [], vehicle_types: [], clients: [], drivers: [] },
  current: emptyKpis,
  previous: emptyKpis,
  change: { revenue: 0, shipments: 0, on_time_rate: 0, expenses: 0, profit: 0, margin: 0 },
  shipments: { active_shipments: 0, in_transit: 0, pending: 0, delivered_today: 0, exceptions: 0, on_time_rate: 0 },
  fleet: { total: 0, on_route: 0, available: 0, maintenance: 0, utilization: 0 },
  finance: { revenue: 0, expenses: 0, receivables: 0, overdue: 0 },
  drivers: { total: 0, available: 0, average_score: 0, hours_alerts: 0 },
  trend: [],
  recentShipments: [],
  recentTotal: 0,
  alerts: [],
};

const isoDay = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const presetRange = (preset: string) => {
  const to = new Date();
  const from = preset === "6 months" ? subMonths(to, 6) : new Date(to);
  if (preset === "7 days") from.setDate(to.getDate() - 6);
  else if (preset === "30 days") from.setDate(to.getDate() - 29);
  else if (preset === "90 days") from.setDate(to.getDate() - 89);
  else if (preset === "12 months") from.setFullYear(to.getFullYear() - 1);
  else if (preset === "2 years") from.setFullYear(to.getFullYear() - 2);
  return { from: isoDay(from), to: isoDay(to) };
};
const DASHBOARD_DATE_PRESETS: DateRangePreset[] = [
  { key: "today", label: "Today", description: "Current day", getRange: () => presetRange("Today") },
  { key: "7d", label: "7 days", description: "This week", getRange: () => presetRange("7 days") },
  { key: "30d", label: "30 days", description: "Recent sales", getRange: () => presetRange("30 days") },
  { key: "90d", label: "90 days", description: "Quarter", getRange: () => presetRange("90 days") },
  { key: "6m", label: "6 months", description: "Half year", getRange: () => presetRange("6 months") },
  { key: "12m", label: "12 months", description: "Yearly view", getRange: () => presetRange("12 months") },
  { key: "2y", label: "2 years", description: "Two-year view", getRange: () => presetRange("2 years") },
];
const signed = (value: number, unit = "%") => `${value >= 0 ? "+" : ""}${value}${unit}`;
const prettyDate = (value: string) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`)) : "—";

const fadeUp = { hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0 } };

function currency(value: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    notation: value >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

function Metric({
  label,
  value,
  change,
  tag,
  note,
  icon: Icon,
  accent,
  featured = false,
  invert = false,
  delay = 0,
}: {
  label: string;
  value: string;
  /** trend vs comparison period, e.g. "+12%" (coloured up/down badge) */
  change?: string;
  /** neutral badge when there is no trend, e.g. "84 on route" */
  tag?: string;
  note: string;
  icon: typeof Truck;
  accent: string;
  featured?: boolean;
  /** true when a rise is bad (e.g. costs) */
  invert?: boolean;
  delay?: number;
}) {
  const up = change ? !change.startsWith("-") : true;
  const positive = invert ? !up : up;
  return (
    <motion.article
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      transition={{ delay, duration: 0.42 }}
      className={cn(
        "group relative overflow-hidden rounded-[22px] border p-5 transition-transform",
        featured
          ? "border-[#0f5448] bg-[#0f5448] text-white"
          : "border-[#dfe8e4] bg-white text-[#10211d]",
      )}
    >
      <div className="flex items-start justify-between">
        <span
          className={cn(
            "grid size-10 place-items-center rounded-xl",
            featured ? "bg-white/18" : accent,
          )}
        >
          <Icon size={20} />
        </span>
        {change ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold",
              featured
                ? "bg-white/18 text-white"
                : positive
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700",
            )}
          >
            {up ? <ArrowUpRight size={13} className="rtl:-scale-x-100" /> : <ArrowDownRight size={13} className="rtl:-scale-x-100" />}
            {change}
          </span>
        ) : tag ? (
          <span className="inline-flex items-center rounded-full bg-[#f2f7f5] px-2 py-1 text-xs font-semibold text-[#45665d]">{tag}</span>
        ) : null}
      </div>
      <p
        className={cn(
          "mt-5 text-[13px] font-bold",
          featured ? "text-orange-50" : "text-[#698078]",
        )}
      >
        {label}
      </p>
      <p className="mt-1 text-[28px] font-semibold tracking-[-.045em]">{value}</p>
      <p
        className={cn(
          "mt-2 text-xs",
          featured ? "text-orange-50/85" : "text-[#91a29d]",
        )}
      >
        {note}
      </p>
      <span
        className={cn(
          "absolute -bottom-10 -end-8 size-28 rounded-full blur-2xl transition-transform group-hover:scale-125",
          featured ? "bg-white/20" : "bg-emerald-100/50",
        )}
      />
    </motion.article>
  );
}

function DashboardTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number; name: string; color: string }>;
  label?: string;
}) {
  const t = useT();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-[#dfe8e4] bg-white/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-2 font-semibold text-[#123f36]">{label}</p>
      {payload.map((item) => (
        <p
          key={item.name}
          className="mt-1 font-semibold"
          style={{ color: item.color }}
        >
          {item.name === "revenue" ? t("Income") : item.name === "loads" ? t("Shipments") : item.name}:{" "}
          {item.name === "revenue" ? currency(item.value) : item.value}
        </p>
      ))}
    </div>
  );
}

export function ExecutiveDashboard() {
  const t = useT();
  const { can } = useAuth();
  const canViewOrders = can("nav.shipments");
  const [data, setData] = useState<DashboardData>(fallback);
  const [mode, setMode] = useState<"live" | "error" | "loading">("loading");
  const [range, setRange] = useState(() => presetRange("90 days"));
  const [compare, setCompare] = useState<CompareMode>("previous");
  const [filters, setFilters] = useState<Filters>({ origin: "", corridor: "", vehicle_type: "", client_id: "", driver_id: "" });
  const [search, setSearch] = useState("");
  const [viewingOrder, setViewingOrder] = useState<LiveShipment | null>(null);
  const [assigningOrder, setAssigningOrder] = useState<LiveShipment | null>(null);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const router = useRouter();
  const closeAssign = useCallback(() => setAssigningOrder(null), []);
  const dashboardScroll = useRef(0);
  const ordersScroll = useRef({ top: 0, left: 0 });
  const ordersViewport = useRef<HTMLDivElement>(null);
  const orderButton = useRef<HTMLButtonElement | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [visibleShipments, setVisibleShipments] = useState<LiveShipment[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [chartMode, setChartMode] = useState<"revenue" | "loads">("revenue");
  const [chartGranularity, setChartGranularity] = useState<
    "day" | "week" | "month"
  >("day");
  const [refreshing, setRefreshing] = useState(false);
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [createdBiltyId, setCreatedBiltyId] = useState<string | null>(null);
  const query = useMemo(() => {
    const params = new URLSearchParams({ from: range.from, to: range.to, compare, page: "1", pageSize: "200" });
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    if (search.trim()) params.set("q", search.trim());
    if (statusFilter) params.set("status", statusFilter);
    return params.toString();
  }, [range, compare, filters, search, statusFilter]);
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const nextData = await api.get<DashboardData>(`/api/dashboard?${query}`);
      setData(nextData);
      setVisibleShipments(nextData.recentShipments);
      setMode("live");
    } catch (error) {
      setMode("error");
      toast.error(error instanceof Error ? error.message : tr("Could not load dashboard"));
    } finally {
      setRefreshing(false);
    }
  }, [query]);
  const loadMoreShipments = useCallback(async () => {
    if (loadingMoreRef.current || visibleShipments.length >= data.recentTotal) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams(query);
      params.set("page", String(Math.floor(visibleShipments.length / 200) + 1));
      const nextData = await api.get<DashboardData>(`/api/dashboard?${params}`);
      setVisibleShipments((current) => [...current, ...nextData.recentShipments]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tr("Could not load dashboard"));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [data.recentTotal, query, visibleShipments.length]);
  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);
  const setFilter = (key: keyof Filters, value: string) => { setFilters((old) => ({ ...old, [key]: value })); };
  const activeFilters = Object.values(filters).filter(Boolean).length;
  async function exportCsv() {
    setExporting(true);
    try {
      const rows: LiveShipment[] = [];
      for (let p = 1; p <= Math.ceil(data.recentTotal / 200) && p <= 25; p++) {
        const params = new URLSearchParams(query); params.set("page", String(p)); params.set("pageSize", "200");
        rows.push(...(await api.get<DashboardData>(`/api/dashboard?${params}`)).recentShipments);
      }
      const header = [t("Shipment"), t("Bilty no."), t("Customer"), t("From"), t("To"), t("Vehicle"), t("Driver"), t("Status"), t("Progress %"), t("Transport charges (PKR)"), t("Booked on")];
      const csv = [header, ...rows.map((r) => [r.shipment_number, r.consignment_number, r.client_name, r.origin_city, r.destination_city, r.registration_number ?? "", r.driver_name ?? "", t(label("shipment", r.status)), r.progress, r.freight_amount, r.created_at?.slice(0, 10) ?? ""])]
        .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      link.download = `orders_${range.from}_${range.to}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      toast.success(t("File downloaded"), { description: t("{count} orders downloaded", { count: rows.length }) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Export failed"));
    } finally {
      setExporting(false);
    }
  }
  const grossMargin = data.current.margin;
  const onTimeKnown = Number(data.current.on_time_measured) > 0;
  const chartData = useMemo(() => {
    if (chartGranularity === "day") return data.trend;
    if (chartGranularity === "week") {
      const weeks: DashboardData["trend"] = [];
      for (let index = 0; index < data.trend.length; index += 7) {
        const slice = data.trend.slice(index, index + 7);
        if (!slice.length) continue;
        weeks.push({
          date: slice[0].date,
          day: `${slice[0].day} – ${slice.at(-1)?.day}`,
          revenue: slice.reduce((sum, item) => sum + Number(item.revenue), 0),
          loads: slice.reduce((sum, item) => sum + Number(item.loads), 0),
        });
      }
      return weeks;
    }
    const months = new Map<string, DashboardData["trend"][number]>();
    data.trend.forEach((item) => {
      const isoDay = item.date ? String(item.date).slice(0, 10) : undefined;
      const parsed = isoDay ? new Date(`${isoDay}T00:00:00Z`) : undefined;
      const valid = parsed && !Number.isNaN(parsed.getTime());
      const key = valid ? isoDay!.slice(0, 7) : item.day.slice(0, 3);
      const label = valid
        ? new Intl.DateTimeFormat("en", {
            month: "short",
            year: "2-digit",
            timeZone: "UTC",
          }).format(parsed)
        : item.day;
      const current = months.get(key) ?? {
        date: item.date,
        day: label,
        revenue: 0,
        loads: 0,
      };
      current.revenue += Number(item.revenue);
      current.loads += Number(item.loads);
      months.set(key, current);
    });
    return [...months.values()];
  }, [chartGranularity, data.trend]);
  const chartPeak = useMemo(
    () => Math.max(0, ...chartData.map((item) => Number(item[chartMode]))),
    [chartData, chartMode],
  );

  if (mode === "loading") return <PageSkeleton kind="dashboard" message={t("Loading dashboard")} />;
  if (createdBiltyId) {
    return <DocumentDialog kind="bilty" id={createdBiltyId} presentation="page" onClose={() => setCreatedBiltyId(null)} />;
  }
  if (creatingBooking) {
    return (
      <div className="space-y-6">
        <header className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setCreatingBooking(false)}
            aria-label={t("Back to dashboard")}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]"
          >
            <ArrowLeft size={17} className="rtl:rotate-180" />
          </button>
          <div>
            <h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{t("New booking")}</h2>
            <p className="mt-1 text-sm text-[#789088]">{t("Select a customer and route to create the booking. Other details can be added later.")}</p>
          </div>
        </header>
        <BookingDialog
          open={creatingBooking}
          presentation="page"
          printAfterCreate={false}
          onOpenChange={(open) => !open && setCreatingBooking(false)}
          onSaved={(record, saveMode) => {
            setCreatingBooking(false);
            void load();
            if (saveMode === "create") setCreatedBiltyId(record.id);
          }}
        />
      </div>
    );
  }
  /** Same next-step buttons as the Shipments page. Edit / invoice open there (the URL reopens the right page). */
  function orderActions(shipment: LiveShipment) {
    // One fixed-width slot for the next step, then two icon slots, so the buttons line up row after row.
    const base = "inline-flex h-8 w-[136px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition disabled:opacity-50";
    const styles = {
      primary: "bg-[#0f5448] text-white shadow-sm hover:bg-[#0b4239]",
      success: "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
      warning: "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
      neutral: "border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
    };
    const icon = "grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800";
    const canShip = can("nav.shipments");
    const canEdit = canShip && ["pending", "assigned"].includes(shipment.status) && (!shipment.shipment_group_id || shipment.status === "pending");
    const busy = busyOrder === shipment.id;
    const advance = async () => { if (await advanceShipment(shipment, t, { setBusy: (value) => setBusyOrder(value ? shipment.id : null), onInvoice: can("nav.invoices") ? () => router.push(`/shipments?bill=${shipment.id}`) : undefined })) void load(); };
    const main = shipment.status === "pending" && canShip ? <button type="button" onClick={() => setAssigningOrder(shipment)} className={cn(base, styles.primary)}><Truck size={14} />{t("Assign truck")}</button>
      : shipment.status === "assigned" && canShip ? <button type="button" disabled={busy} onClick={advance} className={cn(base, styles.primary)}>{busy ? <RefreshCw size={14} className="animate-spin" /> : <Route size={14} />}{t("Start trip")}</button>
      : ["in_transit", "delayed"].includes(shipment.status) && canShip ? <button type="button" disabled={busy} onClick={advance} className={cn(base, styles.success)}>{busy ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}{t("Mark delivered")}</button>
      : shipment.status === "delivered" && can("nav.invoices") ? (shipment.invoice_id
        ? <button type="button" onClick={() => router.push(`/shipments?invoice=${shipment.invoice_id}`)} className={cn(base, styles.neutral)}><FileText size={14} />{t("View invoice")}</button>
        : <button type="button" onClick={() => router.push(`/shipments?bill=${shipment.id}`)} className={cn(base, styles.warning)}><FilePlus2 size={14} />{t("Create invoice")}</button>)
      : <span className="inline-block w-[136px]" />;
    return <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="flex w-max items-center gap-1.5">
      {main}
      <button type="button" onClick={() => router.push(`/shipments?bilty=${shipment.id}`)} title={t("View / print bilty")} aria-label={t("View / print bilty")} className={icon}><ScrollText size={14} /></button>
      {canEdit ? <button type="button" onClick={() => router.push(`/shipments?edit=${shipment.id}`)} title={t("Edit booking")} aria-label={t("Edit booking")} className={icon}><Pencil size={13} /></button>
        : <span aria-hidden="true" className="size-8 shrink-0" />}
    </div>;
  }
  function openOrder(order: LiveShipment, trigger: HTMLButtonElement | null) {
    dashboardScroll.current = window.scrollY;
    ordersScroll.current = {
      top: ordersViewport.current?.scrollTop ?? 0,
      left: ordersViewport.current?.scrollLeft ?? 0,
    };
    orderButton.current = trigger;
    setViewingOrder(order);
  }

  function closeOrder() {
    setViewingOrder(null);
    requestAnimationFrame(() => {
      ordersViewport.current?.scrollTo({ ...ordersScroll.current, behavior: "instant" });
      window.scrollTo({ top: dashboardScroll.current, behavior: "instant" });
      orderButton.current?.focus({ preventScroll: true });
    });
  }

  return (
    <>
    {viewingOrder && (
      <DashboardOrderView key={viewingOrder.id} order={viewingOrder} onClose={closeOrder} onChanged={() => void load()} />
    )}
    {assigningOrder && <AssignTruckDialog shipment={assigningOrder} onClose={closeAssign} onAssigned={() => { setAssigningOrder(null); void load(); }} />}
    <div hidden={Boolean(viewingOrder)} className={cn("space-y-5", viewingOrder && "hidden")}>
      <motion.section
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        aria-label={t("Dashboard")}
        className="rounded-2xl border border-[#dce8e3] bg-white shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <DateRangePicker
              value={range}
              presets={DASHBOARD_DATE_PRESETS}
              onApply={(nextRange) => setRange(nextRange)}
            />
            <div role="group" aria-label={t("Compare with")} className="flex flex-wrap gap-0.5 rounded-xl bg-[#f2f7f5] p-0.5">
              {([["last_year", "Last year"], ["previous", "Period before"], ["last_month", "Last month"]] as const).map(
                ([value, item]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setCompare(value)}
                    aria-pressed={compare === value}
                    title={compare === value && data.period.compareFrom ? `${prettyDate(data.period.compareFrom)} – ${prettyDate(data.period.compareTo)}` : undefined}
                    className={cn(
                      "min-h-8 rounded-[10px] px-2.5 text-sm font-semibold transition-colors",
                      compare === value
                        ? "bg-[#0f5448] text-white"
                        : "text-[#45665d] hover:bg-[#e5efeb]",
                    )}
                  >
                    {t(item)}
                  </button>
                ),
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold",
                mode === "live"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : mode === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-slate-50 text-slate-500",
              )}
            >
              <Database size={15} />
              {mode === "live"
                ? t("Online")
                : mode === "error"
                  ? t("No connection")
                  : t("Connecting...")}
            </span>
            <button
              type="button"
              onClick={load}
              aria-label={t("Refresh")}
              title={t("Refresh")}
              className="grid size-9 place-items-center rounded-xl border border-[#dce8e3] text-[#31584f] hover:bg-[#f4f8f6]"
            >
              <RefreshCw
                size={17}
                className={refreshing ? "animate-spin" : ""}
              />
            </button>
            <button
              type="button"
              onClick={() => setCreatingBooking(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#ce4c20] px-3 text-sm font-semibold text-white transition-colors hover:bg-[#b7411b]"
            >
              <Plus size={16} />
              {t("New booking")}
            </button>
          </div>
        </div>
        <div role="group" aria-label={t("Filters")} className="flex flex-wrap items-center gap-1.5 border-t border-[#edf2ef] px-3 py-2.5 sm:px-4">
          {([
            ["origin", "All from-cities", data.options.hubs.map((x) => ({ value: x, label: x }))],
            ["corridor", "All routes", data.options.corridors.map((x) => ({ value: x, label: x.replace(">", " → ") }))],
            ["vehicle_type", "All truck types", data.options.vehicle_types.map((x) => ({ value: x, label: x }))],
            ["client_id", "All customers", data.options.clients.map((x) => ({ value: x.id, label: x.name }))],
            ["driver_id", "All drivers", data.options.drivers.map((x) => ({ value: x.id, label: x.name }))],
          ] as const).map(([key, placeholder, options]) => (
            <CustomSelect
              key={key}
              variant="compact"
              aria-label={t(placeholder)}
              value={filters[key]}
              onValueChange={(value) => setFilter(key, value)}
              options={[{ value: "", label: t(placeholder) }, ...options]}
              containerClassName="w-auto"
              className={cn("h-9 max-w-[200px]", filters[key] && "border-[#0f5448] bg-[#edf7f4] text-[#0f5448]")}
            />
          ))}
          {activeFilters > 0 && (
            <button onClick={() => { setFilters({ origin: "", corridor: "", vehicle_type: "", client_id: "", driver_id: "" }); }} className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-bold text-[#0f5448] hover:bg-[#f2f7f5]">
              <X size={13} /> {t("Clear {count}", { count: activeFilters })}
            </button>
          )}
        </div>
      </motion.section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <Metric
          featured
          label={t("Total transport income")}
          value={currency(data.current.revenue)}
          change={signed(data.change.revenue)}
          note={t("Profit {amount} ({margin}%)", { amount: currency(data.current.profit), margin: grossMargin })}
          icon={Truck}
          accent=""
          delay={0.02}
        />
        <Metric
          label={t("Shipments booked")}
          value={data.current.shipments.toLocaleString()}
          change={signed(data.change.shipments)}
          note={t("{active} active now · {transit} in transit", { active: data.shipments.active_shipments, transit: data.shipments.in_transit })}
          icon={PackageCheck}
          accent="bg-[#f2f6f4] text-[#5f7e75]"
          delay={0.08}
        />
        <Metric
          invert
          label={t("Expenses")}
          value={currency(data.current.expenses)}
          change={signed(data.change.expenses)}
          note={t("Trucks busy {percent}% · {onTrip}/{total} on trip", { percent: data.fleet.utilization, onTrip: data.fleet.on_route, total: data.fleet.total })}
          icon={Route}
          accent="bg-[#f2f6f4] text-[#5f7e75]"
          delay={0.14}
        />
        <Metric
          label={t("On-time delivery")}
          value={onTimeKnown ? `${data.current.on_time_rate}%` : "—"}
          change={onTimeKnown && data.previous.on_time_measured > 0 ? t("{value} points", { value: signed(data.change.on_time_rate, "") }) : undefined}
          note={onTimeKnown ? t("{count} shipments need attention", { count: data.shipments.exceptions }) : t("Add expected delivery date on bookings")}
          icon={Clock3}
          accent="bg-[#f2f6f4] text-[#5f7e75]"
          delay={0.2}
        />
        <Metric
          label={t("Total vehicles")}
          value={data.fleet.total.toLocaleString()}
          tag={t("{count} on trip", { count: data.fleet.on_route })}
          note={t("{available} available · {workshop} in workshop", { available: data.fleet.available, workshop: data.fleet.maintenance })}
          icon={Truck}
          accent="bg-[#f2f6f4] text-[#5f7e75]"
          delay={0.26}
        />
        <Metric
          label={t("Total drivers")}
          value={data.drivers.total.toLocaleString()}
          tag={t("{count} available", { count: data.drivers.available })}
          note={t("Safety average {score} · {count} close to daily driving-hours limit", { score: data.drivers.average_score, count: data.drivers.hours_alerts })}
          icon={UserRound}
          accent="bg-[#f2f6f4] text-[#5f7e75]"
          delay={0.32}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_.85fr]">
        <motion.section
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.24 }}
          className="overflow-hidden rounded-[18px] border border-[#dfe8e4] bg-white"
        >
          <div className="flex flex-col gap-3 border-b border-[#edf2ef] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-base font-semibold tracking-tight text-[#153d34]">
                {t("Transport income")}
              </h3>
              <p className="mt-1 text-xs text-[#789088]">
                {t("Daily income and number of shipments · best day highlighted")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg bg-[#f1f6f4] p-1">
                {(["revenue", "loads"] as const).map((item) => (
                  <button
                    key={item}
                    onClick={() => setChartMode(item)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-semibold capitalize",
                      chartMode === item
                        ? "bg-[#0f5448] text-white shadow"
                        : "text-[#698078]",
                    )}
                  >
                    {item === "revenue" ? t("Income") : t("Shipments")}
                  </button>
                ))}
              </div>
              <div className="flex rounded-lg border border-[#dfe8e4] bg-white p-1">
                {(["day", "week", "month"] as const).map((item) => (
                  <button
                    key={item}
                    onClick={() => setChartGranularity(item)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-semibold capitalize",
                      chartGranularity === item
                        ? "bg-[#0f5448] text-white"
                        : "text-[#698078]",
                    )}
                  >
                    {item === "day" ? t("Day") : item === "week" ? t("Week") : t("Month")}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div dir="ltr" className="keep-ltr h-[340px] p-4">
            <ResponsiveContainer>
              <BarChart
                data={chartData}
                barCategoryGap={chartGranularity === "day" ? "28%" : "38%"}
              >
                <CartesianGrid
                  strokeDasharray="4 5"
                  vertical={false}
                  stroke="#e9efec"
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={chartGranularity === "day" ? 30 : 12}
                  tick={{ fill: "#87a098", fontSize: 10 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#87a098", fontSize: 11 }}
                  tickFormatter={(value) =>
                    chartMode === "revenue"
                      ? `${Math.round(value / 1000)}K`
                      : String(value)
                  }
                />
                <Tooltip
                  cursor={{ fill: "#f4f8f6" }}
                  content={<DashboardTooltip />}
                />
                <Bar
                  dataKey={chartMode}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={chartGranularity === "day" ? 18 : 48}
                >
                  {chartData.map((item, index) => (
                    <Cell
                      key={`${item.day}-${index}`}
                      fill={
                        Number(item[chartMode]) === chartPeak && chartPeak > 0
                          ? "#0f5448"
                          : "#ef6c3b"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.section>
        <motion.section
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.3 }}
          className="rounded-[24px] border border-[#dfe8e4] bg-white p-5"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#153d34]">
                {t("Right now")}
              </h3>
              <p className="mt-1 text-xs text-[#789088]">
                {t("Live status")}
              </p>
            </div>
            <span className="grid size-10 place-items-center rounded-xl bg-[#f2f6f4] text-[#5f7e75]">
              <Fuel size={19} />
            </span>
          </div>
          <div className="mt-6 space-y-5">
            {[
              {
                label: "Trucks on trip",
                value: data.fleet.on_route,
                total: data.fleet.total,
                color: "bg-[#0f5448]",
              },
              {
                label: "Available drivers",
                value: data.drivers.available,
                total: data.drivers.total,
                color: "bg-[#ef6c3b]",
              },
              {
                label: "Delivered today",
                value: data.shipments.delivered_today,
                total: Math.max(
                  data.shipments.delivered_today +
                    data.shipments.active_shipments,
                  1,
                ),
                color: "bg-cyan-500",
              },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold text-[#55756c]">{t(item.label)}</span>
                  <strong className="text-[#153d34]">
                    {item.value}{" "}
                    <span className="font-medium text-[#94a8a2]">
                      / {item.total}
                    </span>
                  </strong>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#edf3f1]">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{
                      width: `${Math.min((item.value / item.total) * 100, 100)}%`,
                    }}
                    transition={{ duration: 0.8, delay: 0.4 }}
                    className={cn("h-full rounded-full", item.color)}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded-2xl bg-gradient-to-br from-[#ecf8f4] to-[#f7fbfa] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[.12em] text-[#6b8d83]">
              {t("Driver safety average")}
            </p>
            <div className="mt-2 flex items-end justify-between">
              <strong className="text-3xl font-bold tracking-tight text-[#0f5448]">
                {data.drivers.average_score}
              </strong>
              <Badge tone="success">{t("Excellent")}</Badge>
            </div>
            <p className="mt-3 text-xs text-[#789088]">
              {t("{count} drivers close to daily driving-hours limit.", { count: data.drivers.hours_alerts })}
            </p>
          </div>
        </motion.section>
      </div>

      <motion.section
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        transition={{ delay: 0.34 }}
        className="overflow-hidden rounded-[24px] border border-[#dfe8e4] bg-white"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf2ef] px-5 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
            <div>
              <h3 className="text-base font-semibold text-[#153d34]">
                {t("Orders in this period")}
              </h3>
              <p className="mt-1 text-xs text-[#789088]">
                {t("{count} orders match the selected period and filters", { count: data.recentTotal.toLocaleString() })}
              </p>
            </div>
            <div className="relative w-72 max-w-full">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[#54736b]" />
              <input
                type="search"
                aria-label={t("Search orders")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("Search orders")}
                className="h-9 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-9 pe-3 text-sm text-[#153d34] outline-none focus:border-[#66a595] focus:ring-2 focus:ring-emerald-100"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <CustomSelect
              variant="compact"
              aria-label={t("Status filter")}
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[{ value: "", label: t("All statuses") }, ...["pending", "assigned", "in_transit", "delayed", "delivered", "cancelled"].map((status) => ({ value: status, label: t(label("shipment", status)) }))]}
              containerClassName="w-auto"
              className="h-9 min-w-[130px] capitalize"
            />
            <button onClick={exportCsv} disabled={exporting || !data.recentTotal} className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#45665d] disabled:opacity-50">
              {exporting ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
              {t("Export")}
            </button>
          </div>
        </div>
        <div
          ref={ordersViewport}
          className="max-h-[65vh] overflow-auto"
          onScroll={(event) => {
            const element = event.currentTarget;
            if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) {
              void loadMoreShipments();
            }
          }}
        >
          <table className="w-full min-w-[980px] text-start">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#f7faf9] text-[11px] font-semibold uppercase tracking-[.09em] text-[#86a099]">
                <th className="px-5 py-3.5 text-start">{t("Order & bilty")}</th>
                <th className="px-4 py-3.5 text-start">{t("Customer & route")}</th>
                <th className="px-4 py-3.5 text-start">{t("Truck & driver")}</th>
                <th className="px-4 py-3.5 text-start">{t("Progress")}</th>
                <th className="px-4 py-3.5 text-start">{t("Charges")}</th>
                <th className="px-4 py-3.5 text-start">{t("Status")}</th>
                <th className="px-5 py-3.5 text-start">{t("Action")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {visibleShipments.map((shipment) => (
                <tr
                  key={shipment.id}
                  onClick={canViewOrders ? (event) => openOrder(shipment, event.currentTarget.querySelector("button")) : undefined}
                  className={cn("group transition", canViewOrders && "cursor-pointer hover:bg-[#edf7f4] focus-within:bg-[#edf7f4]")}
                >
                  <td className="px-5 py-4">
                    {canViewOrders ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openOrder(shipment, event.currentTarget);
                        }}
                        className="rounded-sm text-start text-sm font-semibold text-[#0f5448] group-hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5448]"
                      >
                        {shipment.shipment_number}
                      </button>
                    ) : (
                      <span className="text-sm font-semibold text-[#163e35]">{shipment.shipment_number}</span>
                    )}
                    <CopyButton value={shipment.shipment_number} label={t("Order no. copied")} className="ms-1 align-middle" />
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-[#8ca19b]">
                      <span>{shipment.consignment_number}</span><CopyButton value={shipment.consignment_number} label={t("Bilty no. copied")} />
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-[13px] font-bold text-[#365c52]">
                      {shipment.client_name}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[#849b94]">
                      <MapPin size={13} className="text-[#9fb2ac]" />
                      {shipment.origin_city} → {shipment.destination_city}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-[13px] font-bold text-[#365c52]">
                      {shipment.registration_number ?? t("Waiting for truck")}
                    </p>
                    <p className="mt-1 text-xs text-[#849b94]">
                      {shipment.driver_name ?? t("No driver yet")}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-[#edf3f1]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0f5448] to-[#3ca58d]"
                          style={{ width: `${shipment.progress}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-[#55756c]">
                        {shipment.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm font-semibold text-[#153d34]">
                    {currency(shipment.freight_amount)}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize",
                        shipment.status === "delivered"
                          ? "bg-emerald-50 text-emerald-700"
                          : shipment.status === "delayed"
                            ? "bg-rose-50 text-rose-700"
                            : shipment.status === "pending"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-indigo-50 text-indigo-700",
                      )}
                    >
                      {t(label("shipment", shipment.status))}
                    </span>
                  </td>
                  <td className="px-5 py-4">{orderActions(shipment)}</td>
                </tr>
              ))}
              {!visibleShipments.length && (
                <tr><td colSpan={7} className="py-14 text-center text-sm font-semibold text-[#789088]">{refreshing ? t("Loading…") : t("No orders match these filters.")}</td></tr>
              )}
              {loadingMore && (
                <tr><td colSpan={7} className="py-4 text-center text-xs font-semibold text-[#789088]">{t("Loading…")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </motion.section>

    </div>
    </>
  );
}

function DashboardOrderView({ order, onClose, onChanged }: { order: LiveShipment; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const router = useRouter();
  const { can } = useAuth();
  const [detail, setDetail] = useState<ShipmentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const fetchDetail = useCallback(async () => {
    try { setDetail(await api.get<ShipmentDetail>(`/api/shipments/${order.id}`)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : tr("Could not load shipment details")); }
  }, [order.id]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
    const timer = setTimeout(fetchDetail, 0);
    return () => clearTimeout(timer);
  }, [fetchDetail]);
  const changed = () => { onChanged(); void fetchDetail(); };

  if (printing) {
    return <DocumentDialog kind="bilty" id={order.id} presentation="page" onClose={() => setPrinting(false)} />;
  }
  const status = detail?.status ?? order.status;
  const canShip = can("nav.shipments");

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3 rounded-2xl border border-[#dce8e3] bg-white px-4 py-3">
        <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#dce8e3] px-3 text-sm font-semibold text-[#31584f] hover:bg-[#f2f7f5]">
          <ArrowLeft size={16} className="rtl:rotate-180" />{t("Back to dashboard")}
        </button>
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold text-[#153d34]">{order.shipment_number}</h2>
      </header>
      {detail ? (
        <ShipmentDetailPage
          shipment={detail}
          onPrint={() => setPrinting(true)}
          onAssign={canShip && status === "pending" ? () => setAssigning(true) : undefined}
          onAdvance={canShip && ["assigned", "in_transit", "delayed"].includes(status) ? async () => { if (await advanceShipment(detail, t, { setBusy, onInvoice: can("nav.invoices") ? () => router.push(`/shipments?bill=${detail.id}`) : undefined })) changed(); } : undefined}
          advancing={busy}
          onInvoice={can("nav.invoices") && status === "delivered" ? () => router.push(detail.invoice_id ? `/shipments?invoice=${detail.invoice_id}` : `/shipments?bill=${detail.id}`) : undefined}
          invoiceExists={Boolean(detail.invoice_id)}
          onTrack={can("nav.tracking") && detail.vehicle_id && ["assigned", "in_transit", "delayed"].includes(status) ? () => router.push(`/tracking?vehicle_id=${encodeURIComponent(detail.vehicle_id!)}`) : undefined}
          onEdit={canShip && !(detail.shipment_group_id && ((detail.sibling_bilties?.length ?? 0) > 1 || status !== "pending")) ? () => router.push(`/shipments?edit=${detail.id}`) : undefined}
          onCancel={canShip ? async () => { if (await cancelShipment(detail, t)) changed(); } : undefined}
          onViewBilty={(id) => router.push(`/shipments?view=${id}`)}
        />
      ) : error ? (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>
      ) : (
        <p role="status" className="flex min-h-32 items-center justify-center gap-2 rounded-2xl border border-[#dce8e3] bg-white text-sm text-[#54736b]">
          <RefreshCw size={16} className="motion-safe:animate-spin" />{t("Loading shipment details…")}
        </p>
      )}
      {assigning && detail && <AssignTruckDialog shipment={detail} onClose={() => setAssigning(false)} onAssigned={() => { setAssigning(false); changed(); }} />}
    </div>
  );
}
