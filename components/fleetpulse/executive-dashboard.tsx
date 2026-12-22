"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { animate, motion, useReducedMotion } from "motion/react";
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
  LabelList,
  ReferenceLine,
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

type Kpis = { revenue: number; expenses: number; profit: number; margin: number; shipments: number; booked_value: number; delivered: number; cancelled: number; tonnage: number; on_time_rate: number; on_time_measured: number };
type DashboardData = {
  period: { from: string; to: string; compareFrom: string; compareTo: string; compare: CompareMode };
  options: { hubs: string[]; corridors: string[]; vehicle_types: string[]; clients: { id: string; name: string }[]; drivers: { id: string; name: string }[] };
  current: Kpis;
  previous: Kpis;
  change: { revenue: number; shipments: number; delivered: number; on_time_rate: number; expenses: number; profit: number; margin: number };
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
    offline: number;
    utilization: number;
  };
  finance: { revenue: number; expenses: number; receivables: number; overdue: number };
  drivers: {
    total: number;
    available: number;
    average_score: number;
    hours_alerts: number;
  };
  trend: TrendRow[];
  recentShipments: LiveShipment[];
  recentTotal: number;
  alerts: { type: string; title: string; due: string }[];
};

type CompareMode = "previous" | "last_year" | "last_month";
/** One chart bar: income + deliveries by delivery date, bookings by booking date. */
type TrendRow = { date?: string; day: string; revenue: number; delivered: number; loads: number; partial?: boolean; days?: number };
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

const emptyKpis: Kpis = { revenue: 0, expenses: 0, profit: 0, margin: 0, shipments: 0, booked_value: 0, delivered: 0, cancelled: 0, tonnage: 0, on_time_rate: 0, on_time_measured: 0 };
const fallback: DashboardData = {
  period: { from: "", to: "", compareFrom: "", compareTo: "", compare: "previous" },
  options: { hubs: [], corridors: [], vehicle_types: [], clients: [], drivers: [] },
  current: emptyKpis,
  previous: emptyKpis,
  change: { revenue: 0, shipments: 0, delivered: 0, on_time_rate: 0, expenses: 0, profit: 0, margin: 0 },
  shipments: { active_shipments: 0, in_transit: 0, pending: 0, delivered_today: 0, exceptions: 0, on_time_rate: 0 },
  fleet: { total: 0, on_route: 0, available: 0, maintenance: 0, offline: 0, utilization: 0 },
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

/** Full rupee amount with thousands separators, e.g. Rs 39,412,350 (never "39.4M"). */
const rupees = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });
function currency(value: number) {
  const amount = Math.round(Number(value ?? 0));
  return `${amount < 0 ? "-" : ""}Rs ${rupees.format(Math.abs(amount))}`;
}
const plain = (value: number) => rupees.format(Math.round(Number(value ?? 0)));

/** Counts up to the value when it changes (skipped for reduced motion). */
function CountUp({ value, format }: { value: number; format: (value: number) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    if (reduce) { last.current = value; const id = requestAnimationFrame(() => setShown(value)); return () => cancelAnimationFrame(id); }
    const controls = animate(last.current, value, { duration: 0.7, ease: "easeOut", onUpdate: (latest) => setShown(latest) });
    last.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return <>{format(shown)}</>;
}

/** Segmented buttons with a sliding highlight. */
function Segmented<T extends string>({ id, value, options, onChange, size = "md", label: groupLabel }: {
  id: string; value: T; options: readonly { value: T; label: string; title?: string }[]; onChange: (value: T) => void; size?: "sm" | "md"; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={groupLabel} className="relative inline-flex rounded-xl bg-slate-100 p-1">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button key={option.value} type="button" role="radio" aria-checked={on} title={option.title} onClick={() => onChange(option.value)}
            className={cn("relative z-0 whitespace-nowrap rounded-lg font-semibold transition-colors", size === "sm" ? "h-7 px-3 text-xs" : "h-8 px-3 text-[13px]", on ? "text-white" : "text-slate-600 hover:text-slate-900")}>
            {on && <motion.span layoutId={`seg-${id}`} transition={{ type: "spring", stiffness: 420, damping: 34 }} className="absolute inset-0 -z-10 rounded-lg bg-(--fp-bg-0f5448) shadow-sm" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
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
  value: string | { number: number; format: (value: number) => string };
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
          ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white"
          : "border-slate-200 bg-surface text-slate-900 hover:-translate-y-0.5 hover:shadow-md",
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
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{tag}</span>
        ) : null}
      </div>
      <p
        className={cn(
          "mt-5 text-[13px] font-bold",
          featured ? "text-fixed-emerald-50" : "text-slate-500",
        )}
      >
        {label}
      </p>
      <p className="mt-1 truncate text-[26px] font-semibold tabular-nums tracking-[-.04em]" title={typeof value === "string" ? value : value.format(value.number)}>{typeof value === "string" ? value : <CountUp value={value.number} format={value.format} />}</p>
      <p
        className={cn(
          "mt-2 text-xs",
          featured ? "text-fixed-emerald-50/85" : "text-slate-500",
        )}
      >
        {note}
      </p>
      <span
        className={cn(
          "absolute -bottom-10 -end-8 size-28 rounded-full blur-2xl transition-transform group-hover:scale-125",
          featured ? "bg-white/20" : "bg-slate-100/80",
        )}
      />
    </motion.article>
  );
}

function DashboardTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: TrendRow }> }) {
  const t = useT();
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="min-w-[190px] rounded-xl border border-slate-200 bg-surface/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-2 font-semibold text-slate-900">{row.day}{row.partial ? ` · ${t("not complete")}` : ""}</p>
      <p className="flex justify-between gap-4"><span className="text-slate-500">{t("Income (delivered)")}</span><b className="tabular-nums text-slate-900">{currency(row.revenue)}</b></p>
      <p className="mt-1 flex justify-between gap-4"><span className="text-slate-500">{t("Deliveries")}</span><b className="tabular-nums text-slate-900">{row.delivered}</b></p>
      <p className="mt-1 flex justify-between gap-4"><span className="text-slate-500">{t("Bookings")}</span><b className="tabular-nums text-slate-900">{row.loads}</b></p>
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
  const chartData = useMemo<TrendRow[]>(() => {
    const rows = data.trend.map((item) => ({ ...item, revenue: Number(item.revenue), delivered: Number(item.delivered ?? 0), loads: Number(item.loads) }));
    if (chartGranularity === "day") return rows;
    // Group by calendar week (Mon–Sun) or month; a bucket cut by the date range is marked "not complete".
    const groups = new Map<string, TrendRow>();
    for (const item of rows) {
      const isoDate = String(item.date ?? "").slice(0, 10);
      const date = new Date(`${isoDate}T00:00:00Z`);
      if (Number.isNaN(date.getTime())) continue;
      let key: string, labelText: string, size: number;
      if (chartGranularity === "week") {
        const monday = new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * 86_400_000);
        key = monday.toISOString().slice(0, 10);
        labelText = new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", timeZone: "UTC" }).format(monday);
        size = 7;
      } else {
        key = isoDate.slice(0, 7);
        labelText = new Intl.DateTimeFormat("en", { month: "short", year: "2-digit", timeZone: "UTC" }).format(date);
        size = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      }
      const bucket = groups.get(key) ?? { date: key, day: labelText, revenue: 0, delivered: 0, loads: 0, days: 0, partial: false };
      bucket.revenue += item.revenue; bucket.delivered += item.delivered; bucket.loads += item.loads; bucket.days = (bucket.days ?? 0) + 1;
      bucket.partial = (bucket.days ?? 0) < size;
      groups.set(key, bucket);
    }
    return [...groups.values()];
  }, [chartGranularity, data.trend]);
  const chartStats = useMemo(() => {
    const values = chartData.map((item) => Number(item[chartMode]));
    const total = values.reduce((sum, value) => sum + value, 0);
    const best = chartData.reduce<TrendRow | null>((top, item) => (!top || Number(item[chartMode]) > Number(top[chartMode]) ? item : top), null);
    return { total, average: values.length ? total / values.length : 0, best: best && Number(best[chartMode]) > 0 ? best : null };
  }, [chartData, chartMode]);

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
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)"
          >
            <ArrowLeft size={17} className="rtl:rotate-180" />
          </button>
          <div>
            <h2 className="text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{t("New booking")}</h2>
            <p className="mt-1 text-sm text-(--fp-tx-789088)">{t("Select a customer and route to create the booking. Other details can be added later.")}</p>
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
      primary: "bg-(--fp-bg-0f5448) text-white shadow-sm hover:bg-(--fp-bg-0b4239)",
      success: "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
      warning: "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
      neutral: "border border-slate-200 bg-surface text-slate-700 hover:border-slate-300 hover:bg-slate-50",
    };
    const icon = "grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-surface text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800";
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
        className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <DateRangePicker
              value={range}
              presets={DASHBOARD_DATE_PRESETS}
              onApply={(nextRange) => setRange(nextRange)}
            />
            <div className="flex items-center gap-2">
              <span className="hidden text-xs font-semibold text-slate-500 md:inline">{t("Compare with")}</span>
              <Segmented id="compare" label={t("Compare with")} value={compare} onChange={setCompare}
                options={([["previous", "Period before"], ["last_month", "Last month"], ["last_year", "Last year"]] as const).map(([value, text]) => ({
                  value, label: t(text), title: compare === value && data.period.compareFrom ? `${prettyDate(data.period.compareFrom)} – ${prettyDate(data.period.compareTo)}` : undefined,
                }))} />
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
              className="grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 active:scale-95"
            >
              <RefreshCw
                size={17}
                className={refreshing ? "animate-spin" : ""}
              />
            </button>
            <button
              type="button"
              onClick={() => setCreatingBooking(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) active:scale-[.98]"
            >
              <Plus size={16} />
              {t("New booking")}
            </button>
          </div>
        </div>
        <div role="group" aria-label={t("Filters")} className="flex flex-wrap items-center gap-1.5 border-t border-(--fp-ln-edf2ef) px-3 py-2.5 sm:px-4">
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
              className={cn("h-9 max-w-[220px] rounded-xl transition", filters[key] ? "border-(--fp-ln-0f5448) bg-(--fp-bg-edf7f4) font-semibold text-(--fp-tx-0f5448) ring-2 ring-(--fp-ln-0f5448)/10 [&_svg]:text-(--fp-tx-0f5448)" : "border-slate-200 bg-surface text-slate-700 hover:border-slate-300")}
            />
          ))}
          {activeFilters > 0 && (
            <motion.button initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} type="button" onClick={() => { setFilters({ origin: "", corridor: "", vehicle_type: "", client_id: "", driver_id: "" }); }} className="inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50">
              <X size={13} /> {t("Clear {count}", { count: activeFilters })}
            </motion.button>
          )}
          {refreshing && <span className="ms-auto inline-flex items-center gap-1.5 text-xs font-medium text-slate-500"><RefreshCw size={12} className="animate-spin" />{t("Updating…")}</span>}
        </div>
      </motion.section>

      <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 transition-opacity", refreshing && "opacity-70")}>
        <Metric
          featured
          label={t("Transport income")}
          value={{ number: data.current.revenue, format: currency }}
          change={signed(data.change.revenue)}
          note={t("From {count} deliveries · profit {amount} ({margin}%)", { count: plain(data.current.delivered), amount: currency(data.current.profit), margin: grossMargin })}
          icon={Truck}
          accent=""
          delay={0.02}
        />
        <Metric
          label={t("Shipments booked")}
          value={{ number: data.current.shipments, format: plain }}
          change={signed(data.change.shipments)}
          note={t("Booked kiraya {amount} · {active} active now", { amount: currency(data.current.booked_value), active: data.shipments.active_shipments })}
          icon={PackageCheck}
          accent="bg-slate-100 text-slate-600"
          delay={0.08}
        />
        <Metric
          invert
          label={t("Expenses")}
          value={{ number: data.current.expenses, format: currency }}
          change={signed(data.change.expenses)}
          note={data.current.revenue > 0
            ? t("{pct}% of income · profit {amount}", { pct: Math.round((data.current.expenses / data.current.revenue) * 1000) / 10, amount: currency(data.current.profit) })
            : t("Diesel, toll, challan, repairs…")}
          icon={Route}
          accent="bg-slate-100 text-slate-600"
          delay={0.14}
        />
        <Metric
          label={t("On-time delivery")}
          value={onTimeKnown ? `${data.current.on_time_rate}%` : "—"}
          change={onTimeKnown && data.previous.on_time_measured > 0 ? t("{value} points", { value: signed(data.change.on_time_rate, "") }) : undefined}
          note={onTimeKnown ? t("{measured} deliveries checked · {count} late right now", { measured: data.current.on_time_measured, count: data.shipments.exceptions }) : t("Add expected delivery date on bookings")}
          icon={Clock3}
          accent="bg-slate-100 text-slate-600"
          delay={0.2}
        />
        <Metric
          label={t("Total vehicles")}
          value={{ number: data.fleet.total, format: plain }}
          tag={t("{count} on trip · {pct}% busy", { count: data.fleet.on_route, pct: data.fleet.utilization })}
          note={t("{available} available · {workshop} in workshop · {offline} out of service", { available: data.fleet.available, workshop: data.fleet.maintenance, offline: data.fleet.offline })}
          icon={Truck}
          accent="bg-slate-100 text-slate-600"
          delay={0.26}
        />
        <Metric
          label={t("Total drivers")}
          value={{ number: data.drivers.total, format: plain }}
          tag={t("{count} available", { count: data.drivers.available })}
          note={t("Safety average {score} · {count} close to daily driving-hours limit", { score: data.drivers.average_score, count: data.drivers.hours_alerts })}
          icon={UserRound}
          accent="bg-slate-100 text-slate-600"
          delay={0.32}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_.85fr]">
        <motion.section
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.24 }}
          className="overflow-hidden rounded-[18px] border border-(--fp-ln-dfe8e4) bg-surface"
        >
          <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h3 className="text-base font-semibold tracking-tight text-slate-900">
                {chartMode === "revenue" ? t("Transport income") : t("Bookings")}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {chartMode === "revenue"
                  ? t("Income from deliveries, by delivery date · best {period} highlighted", { period: chartGranularity === "day" ? t("day") : chartGranularity === "week" ? t("week") : t("month") })
                  : t("Bookings by booking date · best {period} highlighted", { period: chartGranularity === "day" ? t("day") : chartGranularity === "week" ? t("week") : t("month") })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented id="chart-mode" size="sm" label={t("Show")} value={chartMode} onChange={setChartMode}
                options={[{ value: "revenue", label: t("Income") }, { value: "loads", label: t("Bookings") }] as const} />
              <Segmented id="chart-period" size="sm" label={t("Period")} value={chartGranularity} onChange={setChartGranularity}
                options={[{ value: "day", label: t("Day") }, { value: "week", label: t("Week") }, { value: "month", label: t("Month") }] as const} />
            </div>
          </div>
          <dl className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 text-center rtl:divide-x-reverse">
            {[
              { label: chartMode === "revenue" ? t("Total income") : t("Total bookings"), value: chartMode === "revenue" ? currency(chartStats.total) : plain(chartStats.total) },
              { label: t("Average per {period}", { period: chartGranularity === "day" ? t("day") : chartGranularity === "week" ? t("week") : t("month") }), value: chartMode === "revenue" ? currency(chartStats.average) : plain(Math.round(chartStats.average * 10) / 10) },
              { label: chartStats.best ? t("Best {period}: {day}", { period: chartGranularity === "day" ? t("day") : chartGranularity === "week" ? t("week") : t("month"), day: chartStats.best.day }) : t("Best {period}", { period: chartGranularity === "day" ? t("day") : chartGranularity === "week" ? t("week") : t("month") }), value: chartStats.best ? (chartMode === "revenue" ? currency(chartStats.best.revenue) : plain(chartStats.best.loads)) : "—" },
            ].map((item) => (
              <div key={item.label} className="min-w-0 px-3 py-2.5">
                <dt className="truncate text-[11px] font-medium text-slate-500" title={item.label}>{item.label}</dt>
                <dd className="mt-0.5 truncate text-sm font-bold tabular-nums text-slate-900 sm:text-base">{item.value}</dd>
              </div>
            ))}
          </dl>
          <div dir="ltr" className="keep-ltr h-[320px] p-4">
            {chartStats.total > 0 ? (
            <ResponsiveContainer>
              <BarChart key={`${chartMode}-${chartGranularity}`} data={chartData} barCategoryGap={chartGranularity === "day" ? "18%" : "28%"} margin={{ top: 26, left: 4, right: 8 }}>
                <defs>
                  {/* soft vertical gradients: lighter at the top, full colour at the base */}
                  <linearGradient id="dash-bar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" />
                    <stop offset="100%" stopColor="#ea580c" />
                  </linearGradient>
                  <linearGradient id="dash-bar-best" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#14806c" />
                    <stop offset="100%" stopColor="#0b4239" />
                  </linearGradient>
                  <linearGradient id="dash-bar-partial" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fed7aa" />
                    <stop offset="100%" stopColor="#fdba74" />
                  </linearGradient>
                  <filter id="dash-bar-shadow" x="-30%" y="-10%" width="160%" height="130%">
                    <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#0f172a" floodOpacity="0.12" />
                  </filter>
                </defs>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} dy={6} minTickGap={chartGranularity === "day" ? 30 : 12} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} width={chartMode === "revenue" ? 86 : 36} allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 11 }}
                  tickFormatter={(value) => (chartMode === "revenue" ? plain(Number(value)) : String(value))} />
                <Tooltip cursor={{ fill: "#f8fafc", radius: 10 }} content={<DashboardTooltip />} />
                <ReferenceLine y={chartStats.average} stroke="#64748b" strokeOpacity={0.6} strokeDasharray="5 5" ifOverflow="extendDomain"
                  label={{ value: t("avg"), position: "insideTopRight", fill: "#64748b", fontSize: 10, fontWeight: 600 }} />
                <Bar dataKey={chartMode}
                  radius={chartGranularity === "day" ? [6, 6, 2, 2] : [12, 12, 4, 4]}
                  maxBarSize={chartGranularity === "day" ? 14 : 42}
                  background={chartGranularity === "day" ? undefined : { fill: "#f8fafc", radius: 12 }}
                  animationDuration={700} animationEasing="ease-out">
                  {chartData.map((item, index) => {
                    const best = Boolean(chartStats.best && item.date === chartStats.best.date);
                    return <Cell key={`${item.day}-${index}`}
                      fill={best ? "url(#dash-bar-best)" : item.partial ? "url(#dash-bar-partial)" : "url(#dash-bar)"}
                      filter={best ? "url(#dash-bar-shadow)" : undefined} />;
                  })}
                  {/* value pill above the best bar only, so the chart stays clean */}
                  <LabelList dataKey={chartMode} content={(props) => {
                    const { x, y, width, index } = props as { x?: number | string; y?: number | string; width?: number | string; index?: number };
                    const row = index === undefined ? undefined : chartData[index];
                    if (!row || !chartStats.best || row.date !== chartStats.best.date) return null;
                    const text = chartMode === "revenue" ? currency(row.revenue) : plain(row.loads);
                    const w = Math.max(54, text.length * 6.4 + 16);
                    const cx = Number(x) + Number(width) / 2;
                    const top = Number(y) - 24;
                    return <g pointerEvents="none">
                      <rect x={cx - w / 2} y={top} width={w} height={18} rx={9} fill="#0f5448" />
                      <text x={cx} y={top + 12.5} textAnchor="middle" fill="#fff" fontSize={10.5} fontWeight={700}>{text}</text>
                    </g>;
                  }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            ) : (
              <div className="grid h-full place-items-center text-sm text-slate-400">{chartMode === "revenue" ? t("No deliveries in this period") : t("No bookings in this period")}</div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-5 py-2.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-gradient-to-b from-orange-400 to-orange-solid" />{chartMode === "revenue" ? t("Income") : t("Bookings")}</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-gradient-to-b from-(--fp-bg-14806c) to-(--fp-bg-0b4239)" />{t("Best {period}", { period: chartGranularity === "day" ? t("day") : chartGranularity === "week" ? t("week") : t("month") })}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed border-slate-400" />{t("Average")}</span>
            {chartData.some((item) => item.partial) && <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-orange-200" />{t("Not complete (cut by the date range)")}</span>}
          </div>
        </motion.section>
        <motion.section
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.3 }}
          className="rounded-[24px] border border-(--fp-ln-dfe8e4) bg-surface p-5"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-(--fp-tx-153d34)">
                {t("Right now")}
              </h3>
              <p className="mt-1 text-xs text-(--fp-tx-789088)">
                {t("Live status")}
              </p>
            </div>
            <span className="grid size-10 place-items-center rounded-xl bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)">
              <Fuel size={19} />
            </span>
          </div>
          <div className="mt-6 space-y-5">
            {[
              {
                label: "Trucks on trip",
                value: data.fleet.on_route,
                // out-of-service trucks cannot go on a trip
                total: Math.max(data.fleet.total - data.fleet.offline, 1),
                color: "bg-(--fp-bg-0f5448)",
              },
              {
                label: "Available drivers",
                value: data.drivers.available,
                total: data.drivers.total,
                color: "bg-(--fp-bg-ef6c3b)",
              },
              {
                label: "Delivered today",
                value: data.shipments.delivered_today,
                // delivered today out of (delivered today + still on the road)
                total: Math.max(data.shipments.delivered_today + data.shipments.in_transit, 1),
                color: "bg-sky-500",
              },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold text-(--fp-tx-55756c)">{t(item.label)}</span>
                  <strong className="text-(--fp-tx-153d34)">
                    {item.value}{" "}
                    <span className="font-medium text-(--fp-tx-94a8a2)">
                      / {item.total}
                    </span>
                  </strong>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)">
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
          <div className="mt-6 rounded-2xl bg-gradient-to-br from-(--fp-bg-ecf8f4) to-(--fp-bg-f7fbfa) p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[.12em] text-(--fp-tx-6b8d83)">
              {t("Driver safety average")}
            </p>
            <div className="mt-2 flex items-end justify-between">
              <strong className="text-3xl font-bold tracking-tight text-(--fp-tx-0f5448)">
                {data.drivers.average_score}
              </strong>
              <Badge tone={Number(data.drivers.average_score) >= 85 ? "success" : Number(data.drivers.average_score) >= 70 ? "warning" : "danger"}>
                {t(Number(data.drivers.average_score) >= 85 ? "Excellent" : Number(data.drivers.average_score) >= 70 ? "Good" : "Needs attention")}
              </Badge>
            </div>
            <p className="mt-3 text-xs text-(--fp-tx-789088)">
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
        className="overflow-hidden rounded-[24px] border border-(--fp-ln-dfe8e4) bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--fp-ln-edf2ef) px-5 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
            <div>
              <h3 className="text-base font-semibold text-(--fp-tx-153d34)">
                {t("Orders in this period")}
              </h3>
              <p className="mt-1 text-xs text-(--fp-tx-789088)">
                {t("{count} orders match the selected period and filters", { count: data.recentTotal.toLocaleString() })}
              </p>
            </div>
            <div className="relative w-72 max-w-full">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-54736b)" />
              <input
                type="search"
                aria-label={t("Search orders")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("Search orders")}
                className="h-9 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-9 pe-3 text-sm text-(--fp-tx-153d34) outline-none focus:border-(--fp-ln-66a595) focus:ring-2 focus:ring-emerald-100"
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
            <button onClick={exportCsv} disabled={exporting || !data.recentTotal} className="inline-flex h-9 items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-45665d) disabled:opacity-50">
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
              <tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.09em] text-(--fp-tx-86a099)">
                <th className="px-5 py-3.5 text-start">{t("Order & bilty")}</th>
                <th className="px-4 py-3.5 text-start">{t("Customer & route")}</th>
                <th className="px-4 py-3.5 text-start">{t("Truck & driver")}</th>
                <th className="px-4 py-3.5 text-start">{t("Progress")}</th>
                <th className="px-4 py-3.5 text-start">{t("Charges")}</th>
                <th className="px-4 py-3.5 text-start">{t("Status")}</th>
                <th className="px-5 py-3.5 text-start">{t("Action")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--fp-ln-edf2ef)">
              {visibleShipments.map((shipment) => (
                <tr
                  key={shipment.id}
                  onClick={canViewOrders ? (event) => openOrder(shipment, event.currentTarget.querySelector("button")) : undefined}
                  className={cn("group transition", canViewOrders && "cursor-pointer hover:bg-(--fp-bg-edf7f4) focus-within:bg-(--fp-bg-edf7f4)")}
                >
                  <td className="px-5 py-4">
                    {canViewOrders ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openOrder(shipment, event.currentTarget);
                        }}
                        className="rounded-sm text-start text-sm font-semibold text-(--fp-tx-0f5448) group-hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--fp-ln-0f5448)"
                      >
                        {shipment.shipment_number}
                      </button>
                    ) : (
                      <span className="text-sm font-semibold text-(--fp-tx-163e35)">{shipment.shipment_number}</span>
                    )}
                    <CopyButton value={shipment.shipment_number} label={t("Order no. copied")} className="ms-1 align-middle" />
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-(--fp-tx-8ca19b)">
                      <span>{shipment.consignment_number}</span><CopyButton value={shipment.consignment_number} label={t("Bilty no. copied")} />
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-[13px] font-bold text-(--fp-tx-365c52)">
                      {shipment.client_name}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-(--fp-tx-849b94)">
                      <MapPin size={13} className="text-(--fp-tx-9fb2ac)" />
                      {shipment.origin_city} → {shipment.destination_city}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-[13px] font-bold text-(--fp-tx-365c52)">
                      {shipment.registration_number ?? t("Waiting for truck")}
                    </p>
                    <p className="mt-1 text-xs text-(--fp-tx-849b94)">
                      {shipment.driver_name ?? t("No driver yet")}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-(--fp-bg-0f5448) to-(--fp-bg-3ca58d)"
                          style={{ width: `${shipment.progress}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-(--fp-tx-55756c)">
                        {shipment.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm font-semibold text-(--fp-tx-153d34)">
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
                <tr><td colSpan={7} className="py-14 text-center text-sm font-semibold text-(--fp-tx-789088)">{refreshing ? t("Loading…") : t("No orders match these filters.")}</td></tr>
              )}
              {loadingMore && (
                <tr><td colSpan={7} className="py-4 text-center text-xs font-semibold text-(--fp-tx-789088)">{t("Loading…")}</td></tr>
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
      <header className="flex items-center gap-3 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface px-4 py-3">
        <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-2 rounded-lg border border-(--fp-ln-dce8e3) px-3 text-sm font-semibold text-(--fp-tx-31584f) hover:bg-(--fp-bg-f2f7f5)">
          <ArrowLeft size={16} className="rtl:rotate-180" />{t("Back to dashboard")}
        </button>
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold text-(--fp-tx-153d34)">{order.shipment_number}</h2>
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
        <p role="status" className="flex min-h-32 items-center justify-center gap-2 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface text-sm text-(--fp-tx-54736b)">
          <RefreshCw size={16} className="motion-safe:animate-spin" />{t("Loading shipment details…")}
        </p>
      )}
      {assigning && detail && <AssignTruckDialog shipment={detail} onClose={() => setAssigning(false)} onAssigned={() => { setAssigning(false); changed(); }} />}
    </div>
  );
}
