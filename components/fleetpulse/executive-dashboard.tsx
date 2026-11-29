"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Database,
  Download,
  Fuel,
  MapPin,
  PackageCheck,
  Plus,
  RefreshCw,
  Route,
  Search,
  Send,
  Sparkles,
  Truck,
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
import { api, crmApi } from "@/lib/api-client";
import { Badge, Button } from "@/components/ui/primitives";
import { Pagination } from "@/components/ui/pagination";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";

type Kpis = { revenue: number; expenses: number; profit: number; margin: number; shipments: number; delivered: number; cancelled: number; tonnage: number; on_time_rate: number };
type DashboardData = {
  period: { from: string; to: string; compareFrom: string; compareTo: string; compare: CompareMode };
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
  options: { hubs: string[]; corridors: string[]; vehicle_types: string[]; clients: { id: string; name: string }[]; drivers: { id: string; name: string }[] };
  insight: string;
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
};
type Client = { id: string; name: string; code: string };

const emptyKpis: Kpis = { revenue: 0, expenses: 0, profit: 0, margin: 0, shipments: 0, delivered: 0, cancelled: 0, tonnage: 0, on_time_rate: 0 };
const fallback: DashboardData = {
  period: { from: "", to: "", compareFrom: "", compareTo: "", compare: "previous" },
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
  options: { hubs: [], corridors: [], vehicle_types: [], clients: [], drivers: [] },
  insight: "Loading live operations insight…",
};

const isoDay = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const presetRange = (preset: string) => {
  const to = new Date();
  const from = new Date(to);
  if (preset === "Today") { /* same day */ }
  else if (preset === "7 days") from.setDate(to.getDate() - 6);
  else if (preset === "30 days") from.setDate(to.getDate() - 29);
  else if (preset === "90 days") from.setDate(to.getDate() - 89);
  else if (preset === "12 months") from.setFullYear(to.getFullYear() - 1);
  else if (preset === "2 years") from.setFullYear(to.getFullYear() - 2);
  return { from: isoDay(from), to: isoDay(to) };
};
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
  note,
  icon: Icon,
  accent,
  featured = false,
  invert = false,
  delay = 0,
}: {
  label: string;
  value: string;
  change: string;
  note: string;
  icon: typeof Truck;
  accent: string;
  featured?: boolean;
  /** true when a rise is bad (e.g. costs) */
  invert?: boolean;
  delay?: number;
}) {
  const up = !change.startsWith("-");
  const positive = invert ? !up : up;
  return (
    <motion.article
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      transition={{ delay, duration: 0.42 }}
      className={cn(
        "group relative overflow-hidden rounded-[22px] border p-5 shadow-[0_10px_35px_rgba(17,70,59,.06)] transition-transform hover:-translate-y-1",
        featured
          ? "border-[#ef7040] bg-gradient-to-br from-[#ff8151] to-[#e95b28] text-white"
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
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-extrabold",
            featured
              ? "bg-white/18 text-white"
              : positive
                ? "bg-emerald-50 text-emerald-700"
                : "bg-rose-50 text-rose-700",
          )}
        >
          {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
          {change}
        </span>
      </div>
      <p
        className={cn(
          "mt-5 text-[13px] font-bold",
          featured ? "text-orange-50" : "text-[#698078]",
        )}
      >
        {label}
      </p>
      <p className="mt-1 text-[28px] font-black tracking-[-.045em]">{value}</p>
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
          "absolute -bottom-10 -right-8 size-28 rounded-full blur-2xl transition-transform group-hover:scale-125",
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
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-[#dfe8e4] bg-white/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-2 font-extrabold text-[#123f36]">{label}</p>
      {payload.map((item) => (
        <p
          key={item.name}
          className="mt-1 font-semibold"
          style={{ color: item.color }}
        >
          {item.name}:{" "}
          {item.name === "revenue" ? currency(item.value) : item.value}
        </p>
      ))}
    </div>
  );
}

export function BookingDialog({
  onCreated,
  trigger,
}: {
  onCreated?: () => void;
  /** Optional custom trigger element (must accept a ref, e.g. a <button>). */
  trigger?: React.ReactNode;
}) {
  const [clients, setClients] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const emptyForm = {
    client_id: "",
    origin_city: "",
    origin_address: "",
    destination_city: "",
    destination_address: "",
    cargo_description: "",
    cargo_weight_tons: "",
    freight_amount: "",
    consignee_name: "",
    consignee_phone: "",
    packages: "",
    payment_mode: "",
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    if (open)
      crmApi
        .list<Client>("clients")
        .then(setClients)
        .catch(() => undefined);
  }, [open]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post("/api/shipments", {
        ...form,
        cargo_weight_tons: Number(form.cargo_weight_tons),
        freight_amount: Number(form.freight_amount),
        consignee_name: form.consignee_name || null,
        consignee_phone: form.consignee_phone || null,
        packages: form.packages ? Number(form.packages) : null,
        payment_mode: form.payment_mode || "on_account",
      });
      toast.success("Freight booking created", {
        description: "Consignment note generated and added to dispatch.",
      });
      setOpen(false);
      setForm(emptyForm);
      onCreated?.();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not create booking",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        {trigger ?? (
          <button className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(239,108,59,.25)] transition hover:-translate-y-0.5 hover:bg-[#db5729]">
            <Plus size={17} />
            New booking
          </button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] border border-white/40 bg-white shadow-2xl outline-none">
          <div className="flex items-start justify-between bg-gradient-to-r from-[#0d4d42] to-[#17675a] px-6 py-5 text-white">
            <div>
              <Dialog.Title className="text-xl font-black tracking-tight">
                New freight booking
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-emerald-100/80">
                Create an order and issue a digital consignment note.
              </Dialog.Description>
            </div>
            <Dialog.Close className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20">
              <X size={18} />
            </Dialog.Close>
          </div>
          <form onSubmit={submit} className="grid gap-4 p-6 sm:grid-cols-2">
            <CustomSelect
              required
              label="Shipper / client"
              placeholder="Select the customer who is booking"
              containerClassName="sm:col-span-2"
              value={form.client_id}
              onValueChange={(value) =>
                setForm({ ...form, client_id: value })
              }
              options={clients.map((client) => ({
                value: client.id,
                label: client.name,
              }))}
            />
            {(
              [
                ["origin_city", "Origin city", "e.g. Karachi"],
                ["origin_address", "Origin address", "e.g. Port Qasim, Plot 12"],
                ["destination_city", "Destination city", "e.g. Lahore"],
                ["destination_address", "Destination address", "e.g. Sundar Industrial Estate"],
              ] as const
            ).map(([key, label, example]) => (
              <FloatingInput
                key={key}
                required
                label={label}
                placeholder={example}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            ))}
            <FloatingInput
              required
              label="Cargo description"
              placeholder="e.g. Textile rolls, 400 cartons"
              containerClassName="sm:col-span-2"
              value={form.cargo_description}
              onChange={(e) =>
                setForm({ ...form, cargo_description: e.target.value })
              }
            />
            <FloatingInput
              required
              min="0.1"
              step="0.1"
              type="number"
              label="Weight (tons)"
              placeholder="e.g. 18.5"
              value={form.cargo_weight_tons}
              onChange={(e) =>
                setForm({ ...form, cargo_weight_tons: e.target.value })
              }
            />
            <FloatingInput
              required
              min="0"
              type="number"
              label="Agreed freight (PKR)"
              placeholder="e.g. 185000"
              value={form.freight_amount}
              onChange={(e) =>
                setForm({ ...form, freight_amount: e.target.value })
              }
            />
            <p className="text-[11px] font-black uppercase tracking-[.12em] text-[#ef6c3b] sm:col-span-2">Bilty details (printed on the consignment note)</p>
            <FloatingInput label="Consignee (receiver) name" placeholder="e.g. Al-Noor Traders, Lahore" value={form.consignee_name} onChange={(e) => setForm({ ...form, consignee_name: e.target.value })} />
            <FloatingInput label="Consignee phone" placeholder="e.g. +92 42 3577 2000" value={form.consignee_phone} onChange={(e) => setForm({ ...form, consignee_phone: e.target.value })} />
            <FloatingInput type="number" min="0" label="Packages (nag)" placeholder="e.g. 400" value={form.packages} onChange={(e) => setForm({ ...form, packages: e.target.value })} />
            <CustomSelect label="Freight payment" placeholder="Select who pays (On account if empty)" value={form.payment_mode} onValueChange={(payment_mode) => setForm({ ...form, payment_mode })} options={[{ value: "to_pay", label: "To pay (receiver pays on delivery)" }, { value: "paid", label: "Paid (sender paid at booking)" }, { value: "on_account", label: "On account (billed by invoice)" }]} />
            <div className="mt-2 flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2">
              <Dialog.Close asChild>
                <Button type="button" variant="secondary">
                  Cancel
                </Button>
              </Dialog.Close>
              <button
                disabled={saving}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-extrabold text-white hover:bg-[#0b4138] disabled:opacity-60"
              >
                {saving ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <Check size={16} />
                )}
                Confirm & issue bilty
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ExecutiveDashboard() {
  const [data, setData] = useState<DashboardData>(fallback);
  const [mode, setMode] = useState<"live" | "error" | "loading">("loading");
  const [period, setPeriod] = useState("90 days");
  const [range, setRange] = useState(() => presetRange("90 days"));
  const [compare, setCompare] = useState<CompareMode>("previous");
  const [filters, setFilters] = useState<Filters>({ origin: "", corridor: "", vehicle_type: "", client_id: "", driver_id: "" });
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [exporting, setExporting] = useState(false);
  const [chartMode, setChartMode] = useState<"revenue" | "loads">("revenue");
  const [chartGranularity, setChartGranularity] = useState<
    "day" | "week" | "month"
  >("day");
  const [refreshing, setRefreshing] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiMessages, setAiMessages] = useState<string[]>([]);
  const query = useMemo(() => {
    const params = new URLSearchParams({ from: range.from, to: range.to, compare, page: String(page), pageSize: String(pageSize) });
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    if (search.trim()) params.set("q", search.trim());
    if (statusFilter) params.set("status", statusFilter);
    return params.toString();
  }, [range, compare, filters, search, statusFilter, page, pageSize]);
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await api.get<DashboardData>(`/api/dashboard?${query}`));
      setMode("live");
    } catch (error) {
      setMode("error");
      toast.error(error instanceof Error ? error.message : "Could not load dashboard");
    } finally {
      setRefreshing(false);
    }
  }, [query]);
  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);
  const setFilter = (key: keyof Filters, value: string) => { setFilters((old) => ({ ...old, [key]: value })); setPage(1); };
  const activeFilters = Object.values(filters).filter(Boolean).length;
  function choosePreset(item: string) { setPeriod(item); setRange(presetRange(item)); setPage(1); }
  function setDate(key: "from" | "to", value: string) { if (!value) return; setPeriod("Custom"); setRange((old) => ({ ...old, [key]: value })); setPage(1); }
  async function exportCsv() {
    setExporting(true);
    try {
      const rows: LiveShipment[] = [];
      for (let p = 1; p <= Math.ceil(data.recentTotal / 200) && p <= 25; p++) {
        const params = new URLSearchParams(query); params.set("page", String(p)); params.set("pageSize", "200");
        rows.push(...(await api.get<DashboardData>(`/api/dashboard?${params}`)).recentShipments);
      }
      const header = ["Shipment", "Consignment", "Client", "Origin", "Destination", "Vehicle", "Driver", "Status", "Progress %", "Freight (PKR)", "Booked on"];
      const csv = [header, ...rows.map((r) => [r.shipment_number, r.consignment_number, r.client_name, r.origin_city, r.destination_city, r.registration_number ?? "", r.driver_name ?? "", r.status, r.progress, r.freight_amount, r.created_at?.slice(0, 10) ?? ""])]
        .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      link.download = `consignments_${range.from}_${range.to}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      toast.success("Export ready", { description: `${rows.length} consignments downloaded` });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }
  const grossMargin = data.current.margin;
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
  function askAi(event: React.FormEvent) {
    event.preventDefault();
    if (!aiInput.trim()) return;
    const question = aiInput;
    setAiInput("");
    const q = question.toLowerCase();
    const c = data.current, ch = data.change;
    let answer: string;
    if (/(cost|expense|kharch|fuel|diesel)/.test(q)) answer = `Operating expenses are ${currency(c.expenses)} for ${prettyDate(data.period.from)} – ${prettyDate(data.period.to)}, ${signed(ch.expenses)} vs the comparison period, while revenue moved ${signed(ch.revenue)}. ${ch.expenses > ch.revenue ? "Costs are growing faster than revenue — review fuel per trip and empty return legs." : "Revenue is outpacing cost growth, so margins are improving."}`;
    else if (/(margin|profit|munafa)/.test(q)) answer = `Profit is ${currency(c.profit)} on ${currency(c.revenue)} revenue — a ${c.margin}% contribution margin (${signed(ch.margin, " pts")} vs comparison).`;
    else if (/(fleet|truck|vehicle|utili|gari)/.test(q)) answer = `${data.fleet.on_route} of ${data.fleet.total} vehicles are on route (${data.fleet.utilization}% utilization), ${data.fleet.available} available and ${data.fleet.maintenance} in maintenance.`;
    else if (/(delay|late|on.?time|exception)/.test(q)) answer = `On-time delivery is ${c.on_time_rate}% (${signed(ch.on_time_rate, " pts")}). ${data.shipments.exceptions} shipment(s) are running late right now and ${data.shipments.pending} are waiting for a truck.`;
    else if (/(collect|receiv|invoice|payment|overdue)/.test(q)) answer = `Open receivables are ${currency(data.finance.receivables)}, of which ${currency(data.finance.overdue)} is overdue. Chase overdue invoices first in Accounts & billing.`;
    else if (/(revenue|sales|income|freight)/.test(q)) answer = `Freight revenue is ${currency(c.revenue)} from ${c.shipments} shipments (${signed(ch.revenue)} revenue, ${signed(ch.shipments)} volume vs comparison).`;
    else answer = data.insight;
    setAiMessages((items) => [...items, `“${question}” — ${answer}`]);
  }

  return (
    <div className="space-y-5">
      <motion.section
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-[24px] border border-[#dce8e3] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]"
      >
        <div className="flex flex-col gap-4 border-b border-[#edf2ef] p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.15em] text-[#ef6c3b]">
              Operations intelligence · Pakistan network
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-[-.04em] text-[#102d27]">
              Executive Transport Dashboard
            </h2>
            <p className="mt-1 text-sm text-[#789088]">
              Freight, fleet, finance and service intelligence in one live
              control plane.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-bold",
                mode === "live"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : mode === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-slate-50 text-slate-500",
              )}
            >
              <Database size={15} />
              {mode === "live"
                ? "PostgreSQL live"
                : mode === "error"
                  ? "Database unreachable"
                  : "Connecting..."}
            </span>
            <button
              onClick={load}
              className="grid size-10 place-items-center rounded-xl border border-[#dce8e3] text-[#31584f] hover:bg-[#f4f8f6]"
            >
              <RefreshCw
                size={17}
                className={refreshing ? "animate-spin" : ""}
              />
            </button>
            <BookingDialog onCreated={load} />
          </div>
        </div>
        <div className="grid gap-4 p-4 xl:grid-cols-[1.3fr_1fr]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[11px] font-black uppercase tracking-[.12em] text-[#8ba099]">
              Period
            </span>
            <label className="flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#31584f]">
              <CalendarDays size={14} />
              <input type="date" aria-label="From date" value={range.from} max={range.to} onChange={(e) => setDate("from", e.target.value)} className="bg-transparent outline-none" />
            </label>
            <span className="text-[#9ab0a9]">—</span>
            <label className="flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#31584f]">
              <CalendarDays size={14} />
              <input type="date" aria-label="To date" value={range.to} min={range.from} max={isoDay(new Date())} onChange={(e) => setDate("to", e.target.value)} className="bg-transparent outline-none" />
            </label>
            {["Today", "7 days", "30 days", "90 days", "12 months", "2 years"].map(
              (item) => (
                <button
                  key={item}
                  onClick={() => choosePreset(item)}
                  className={cn(
                    "h-9 rounded-xl px-3 text-xs font-bold transition",
                    period === item
                      ? "bg-[#0f5448] text-white shadow-lg shadow-emerald-950/15"
                      : "bg-[#f2f7f5] text-[#54736b] hover:bg-[#e8f1ee]",
                  )}
                >
                  {item}
                </button>
              ),
            )}
          </div>
          <div className="flex flex-wrap items-center justify-start gap-2 xl:justify-end">
            <span className="text-[11px] font-black uppercase tracking-[.12em] text-[#8ba099]">
              Compare with
            </span>
            {([["last_year", "Last year"], ["previous", "Previous period"], ["last_month", "Last month"]] as const).map(
              ([value, item]) => (
                <button
                  key={item}
                  onClick={() => setCompare(value)}
                  title={compare === value && data.period.compareFrom ? `${prettyDate(data.period.compareFrom)} – ${prettyDate(data.period.compareTo)}` : undefined}
                  className={cn(
                    "h-9 rounded-xl px-3 text-xs font-bold transition",
                    compare === value
                      ? "bg-[#ef6c3b] text-white"
                      : "bg-[#f2f7f5] text-[#54736b] hover:bg-[#e8f1ee]",
                  )}
                >
                  {item}
                </button>
              ),
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[#edf2ef] px-4 py-3">
          <span className="mr-1 text-[11px] font-black uppercase tracking-[.12em] text-[#8ba099]">
            Filters
          </span>
          {([
            ["origin", "All hubs", data.options.hubs.map((x) => ({ value: x, label: x }))],
            ["corridor", "All corridors", data.options.corridors.map((x) => ({ value: x, label: x.replace(">", " → ") }))],
            ["vehicle_type", "All truck types", data.options.vehicle_types.map((x) => ({ value: x, label: x }))],
            ["client_id", "All clients", data.options.clients.map((x) => ({ value: x.id, label: x.name }))],
            ["driver_id", "All drivers", data.options.drivers.map((x) => ({ value: x.id, label: x.name }))],
          ] as const).map(([key, placeholder, options]) => (
            <label
              key={key}
              className={cn(
                "relative inline-flex h-9 items-center rounded-xl border bg-white text-xs font-bold hover:border-[#a9c2ba]",
                filters[key] ? "border-[#0f5448] text-[#0f5448]" : "border-[#dce8e3] text-[#45665d]",
              )}
            >
              <select
                aria-label={placeholder}
                value={filters[key]}
                onChange={(e) => setFilter(key, e.target.value)}
                className="h-full max-w-[180px] cursor-pointer appearance-none bg-transparent pl-3 pr-8 outline-none"
              >
                <option value="">{placeholder}</option>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5" />
            </label>
          ))}
          {activeFilters > 0 && (
            <button onClick={() => { setFilters({ origin: "", corridor: "", vehicle_type: "", client_id: "", driver_id: "" }); setPage(1); }} className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-bold text-[#df5d2d] hover:bg-orange-50">
              <X size={13} /> Clear {activeFilters}
            </button>
          )}
          <span className="ml-auto hidden text-xs font-medium text-[#8ba099] lg:block">
            {prettyDate(data.period.from)} – {prettyDate(data.period.to)} · {data.current.shipments} shipments · {data.shipments.active_shipments} active now
          </span>
        </div>
      </motion.section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Metric
          featured
          label="Gross freight revenue"
          value={currency(data.current.revenue)}
          change={signed(data.change.revenue)}
          note={`${grossMargin}% contribution margin · profit ${currency(data.current.profit)}`}
          icon={Truck}
          accent=""
          delay={0.02}
        />
        <Metric
          label="Shipments booked"
          value={data.current.shipments.toLocaleString()}
          change={signed(data.change.shipments)}
          note={`${data.shipments.active_shipments} active now · ${data.shipments.in_transit} in transit`}
          icon={PackageCheck}
          accent="bg-cyan-50 text-cyan-600"
          delay={0.08}
        />
        <Metric
          invert
          label="Operating expenses"
          value={currency(data.current.expenses)}
          change={signed(data.change.expenses)}
          note={`Fleet utilization ${data.fleet.utilization}% · ${data.fleet.on_route}/${data.fleet.total} on route`}
          icon={Route}
          accent="bg-indigo-50 text-indigo-600"
          delay={0.14}
        />
        <Metric
          label="On-time delivery"
          value={`${data.current.on_time_rate}%`}
          change={signed(data.change.on_time_rate, " pts")}
          note={`${data.shipments.exceptions} exceptions require action`}
          icon={Clock3}
          accent="bg-emerald-50 text-emerald-600"
          delay={0.2}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_.85fr]">
        <motion.section
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.24 }}
          className="overflow-hidden rounded-[18px] border border-[#dfe8e4] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]"
        >
          <div className="flex flex-col gap-3 border-b border-[#edf2ef] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-base font-black tracking-tight text-[#153d34]">
                Freight performance
              </h3>
              <p className="mt-1 text-xs text-[#789088]">
                Daily revenue and shipment volume · peak day highlighted
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg bg-[#f1f6f4] p-1">
                {(["revenue", "loads"] as const).map((item) => (
                  <button
                    key={item}
                    onClick={() => setChartMode(item)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-extrabold capitalize",
                      chartMode === item
                        ? "bg-[#0f5448] text-white shadow"
                        : "text-[#698078]",
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <div className="flex rounded-lg border border-[#dfe8e4] bg-white p-1">
                {(["day", "week", "month"] as const).map((item) => (
                  <button
                    key={item}
                    onClick={() => setChartGranularity(item)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-extrabold capitalize",
                      chartGranularity === item
                        ? "bg-[#ef6c3b] text-white shadow"
                        : "text-[#698078]",
                    )}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="h-[340px] p-4">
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
          className="rounded-[24px] border border-[#dfe8e4] bg-white p-5 shadow-[0_12px_38px_rgba(17,70,59,.06)]"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-[#153d34]">
                Network pulse
              </h3>
              <p className="mt-1 text-xs text-[#789088]">
                Operational health right now
              </p>
            </div>
            <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <Fuel size={19} />
            </span>
          </div>
          <div className="mt-6 space-y-5">
            {[
              {
                label: "Vehicles on route",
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
                  <span className="font-bold text-[#55756c]">{item.label}</span>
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
            <p className="text-[11px] font-black uppercase tracking-[.12em] text-[#6b8d83]">
              Driver safety average
            </p>
            <div className="mt-2 flex items-end justify-between">
              <strong className="text-3xl font-black tracking-tight text-[#0f5448]">
                {data.drivers.average_score}
              </strong>
              <Badge tone="success">Excellent</Badge>
            </div>
            <p className="mt-3 text-xs text-[#789088]">
              {data.drivers.hours_alerts} drivers approaching hours-of-service
              limit.
            </p>
          </div>
        </motion.section>
      </div>

      <motion.section
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        transition={{ delay: 0.34 }}
        className="overflow-hidden rounded-[24px] border border-[#dfe8e4] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]"
      >
        <div className="flex flex-col gap-3 border-b border-[#edf2ef] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-black text-[#153d34]">
              Consignments in period
            </h3>
            <p className="mt-1 text-xs text-[#789088]">
              {data.recentTotal.toLocaleString()} orders match the selected period and filters
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {searchOpen && (
              <input
                autoFocus
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Order, CN, client, city, truck, driver…"
                className="h-9 w-64 rounded-xl border border-[#dce8e3] bg-[#f7faf9] px-3 text-xs outline-none focus:border-[#66a595]"
              />
            )}
            <select
              aria-label="Status filter"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="h-9 rounded-xl border border-[#dce8e3] bg-white px-2 text-xs font-bold text-[#45665d] outline-none"
            >
              <option value="">All statuses</option>
              {["pending", "assigned", "in_transit", "delayed", "delivered", "cancelled"].map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
            </select>
            <button onClick={exportCsv} disabled={exporting || !data.recentTotal} className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#45665d] disabled:opacity-50">
              {exporting ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
              Export
            </button>
            <button onClick={() => { if (searchOpen && search) { setSearch(""); setPage(1); } setSearchOpen((v) => !v); }} className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#edf7f4] px-3 text-xs font-bold text-[#0f5448]">
              {searchOpen ? <X size={14} /> : <Search size={14} />}
              {searchOpen ? "Close search" : "Search orders"}
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead>
              <tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.09em] text-[#86a099]">
                <th className="px-5 py-3.5">Consignment</th>
                <th className="px-4 py-3.5">Client & corridor</th>
                <th className="px-4 py-3.5">Assignment</th>
                <th className="px-4 py-3.5">Progress</th>
                <th className="px-4 py-3.5">Freight</th>
                <th className="px-5 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {data.recentShipments.map((shipment) => (
                <tr
                  key={shipment.id}
                  className="group transition hover:bg-[#f8fbfa]"
                >
                  <td className="px-5 py-4">
                    <p className="text-sm font-black text-[#163e35]">
                      {shipment.shipment_number}
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#8ca19b]">
                      {shipment.consignment_number}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-[13px] font-bold text-[#365c52]">
                      {shipment.client_name}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[#849b94]">
                      <MapPin size={13} className="text-[#ef6c3b]" />
                      {shipment.origin_city} → {shipment.destination_city}
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-[13px] font-bold text-[#365c52]">
                      {shipment.registration_number ?? "Awaiting dispatch"}
                    </p>
                    <p className="mt-1 text-xs text-[#849b94]">
                      {shipment.driver_name ?? "Unassigned"}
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
                      <span className="text-xs font-black text-[#55756c]">
                        {shipment.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm font-black text-[#153d34]">
                    {currency(shipment.freight_amount)}
                  </td>
                  <td className="px-5 py-4">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold capitalize",
                        shipment.status === "delivered"
                          ? "bg-emerald-50 text-emerald-700"
                          : shipment.status === "delayed"
                            ? "bg-rose-50 text-rose-700"
                            : shipment.status === "pending"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-indigo-50 text-indigo-700",
                      )}
                    >
                      {shipment.status.replaceAll("_", " ")}
                    </span>
                  </td>
                </tr>
              ))}
              {!data.recentShipments.length && (
                <tr><td colSpan={6} className="py-14 text-center text-sm font-semibold text-[#789088]">{refreshing ? "Loading…" : "No consignments match these filters."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={data.recentTotal} onPageChange={setPage} onPageSizeChange={setPageSize} />
      </motion.section>

      <motion.section
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        transition={{ delay: 0.4 }}
        className="relative overflow-hidden rounded-[26px] border border-[#23695b] bg-[linear-gradient(125deg,#0a4339,#0f584b_60%,#173c34)] p-5 text-white shadow-[0_18px_50px_rgba(8,55,47,.2)]"
      >
        <div className="absolute -right-14 -top-20 size-72 rounded-full bg-orange-400/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row">
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-white/10 text-[#ff9168]">
                <Sparkles size={21} />
              </span>
              <div>
                <h3 className="text-lg font-black">
                  FleetPulse AI Operations Brief
                </h3>
                <p className="text-xs text-emerald-100/65">
                  Grounded in current dashboard metrics
                </p>
              </div>
              <span className="ml-auto hidden rounded-full bg-[#ef6c3b] px-3 py-1 text-[11px] font-extrabold sm:block">
                Numbers verified
              </span>
            </div>
            <AnimatePresence mode="popLayout">
              <motion.div
                key={aiMessages.length}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-5 rounded-2xl border border-white/10 bg-black/10 p-4 text-sm leading-7 text-emerald-50"
              >
                {aiMessages.at(-1) ?? data.insight}
              </motion.div>
            </AnimatePresence>
          </div>
          <form
            onSubmit={askAi}
            className="flex w-full flex-col justify-end gap-3 lg:w-[380px]"
          >
            <label className="text-xs font-bold text-emerald-100/70">
              Ask about margins, fleet, delays or collections
            </label>
            <div className="flex gap-2 rounded-2xl border border-white/15 bg-black/15 p-2">
              <input
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="Why are costs rising?"
                className="min-w-0 flex-1 bg-transparent px-2 text-sm text-white outline-none placeholder:text-emerald-100/35"
              />
              <button className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#ef6c3b] text-white hover:bg-[#ff7d4d]">
                <Send size={17} />
              </button>
            </div>
            <p className="text-[11px] text-emerald-100/45">
              <Bot size={12} className="mr-1 inline" />
              Rule-based local insight engine; connect an AI provider later if
              needed.
            </p>
          </form>
        </div>
      </motion.section>
    </div>
  );
}
