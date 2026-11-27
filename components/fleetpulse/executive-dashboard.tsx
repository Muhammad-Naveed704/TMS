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
  CircleAlert,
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
  Users,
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
import { api, ApiClientError, crmApi } from "@/lib/api-client";
import { monthlyPerformance, shipments as fallbackShipments } from "@/lib/data";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";

type DashboardData = {
  shipments: {
    active_shipments: number;
    in_transit: number;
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
  finance: { revenue: number; expenses: number; receivables: number };
  drivers: {
    total: number;
    available: number;
    average_score: number;
    hours_alerts: number;
  };
  trend: { date?: string; day: string; revenue: number; loads: number }[];
  recentShipments: LiveShipment[];
  alerts: { type: string; title: string; due: string }[];
};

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
};
type Client = { id: string; name: string; code: string };

const fallback: DashboardData = {
  shipments: {
    active_shipments: 128,
    in_transit: 84,
    delivered_today: 47,
    exceptions: 6,
    on_time_rate: 94.8,
  },
  fleet: {
    total: 124,
    on_route: 84,
    available: 24,
    maintenance: 10,
    utilization: 84.6,
  },
  finance: { revenue: 18126110, expenses: 6384720, receivables: 3948200 },
  drivers: { total: 96, available: 18, average_score: 92.4, hours_alerts: 4 },
  trend: monthlyPerformance.map((x) => ({
    day: x.month,
    revenue: x.revenue * 100000,
    loads: x.deliveries,
  })),
  recentShipments: fallbackShipments.map((x, i) => ({
    id: `${i}`,
    shipment_number: x.id,
    consignment_number: `CN-${10982 - i}`,
    client_name: x.customer,
    origin_city: x.route.split(" → ")[0],
    destination_city: x.route.split(" → ")[1],
    status: x.status.toLowerCase().replaceAll(" ", "_"),
    progress: x.progress,
    eta: null,
    freight_amount: 185000 - i * 17000,
    driver_name: x.driver,
    registration_number: x.vehicle,
  })),
  alerts: [
    {
      type: "service",
      title: "KHI-5572 brake inspection due",
      due: "2026-11-27",
    },
    {
      type: "license",
      title: "Driver license renewal required",
      due: "2026-12-03",
    },
  ],
};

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
  delay = 0,
}: {
  label: string;
  value: string;
  change: string;
  note: string;
  icon: typeof Truck;
  accent: string;
  featured?: boolean;
  delay?: number;
}) {
  const positive = !change.startsWith("-");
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
          {positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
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

export function BookingDialog({ onCreated }: { onCreated: () => void }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    client_id: "",
    origin_city: "Karachi",
    origin_address: "Port Qasim",
    destination_city: "Lahore",
    destination_address: "Sundar Industrial Estate",
    cargo_description: "General freight",
    cargo_weight_tons: "20",
    freight_amount: "185000",
  });

  useEffect(() => {
    if (open)
      crmApi
        .list<Client>("clients")
        .then((rows) => {
          setClients(rows);
          if (rows[0])
            setForm((old) => ({
              ...old,
              client_id: old.client_id || rows[0].id,
            }));
        })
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
      });
      toast.success("Freight booking created", {
        description: "Consignment note generated and added to dispatch.",
      });
      setOpen(false);
      onCreated();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not create booking",
      );
    } finally {
      setSaving(false);
    }
  }
  const fieldClass =
    "mt-2 h-11 w-full rounded-xl border border-[#d9e4df] bg-[#f8fbfa] px-3 text-sm font-semibold text-[#23463e] outline-none transition focus:border-[#f06d3b] focus:bg-white focus:ring-4 focus:ring-orange-100";
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(239,108,59,.25)] transition hover:-translate-y-0.5 hover:bg-[#db5729]">
          <Plus size={17} />
          New booking
        </button>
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
                ["origin_city", "Origin city"],
                ["origin_address", "Origin address"],
                ["destination_city", "Destination city"],
                ["destination_address", "Destination address"],
              ] as const
            ).map(([key, label]) => (
              <FloatingInput
                key={key}
                required
                label={label}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            ))}
            <FloatingInput
              required
              label="Cargo description"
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
              value={form.freight_amount}
              onChange={(e) =>
                setForm({ ...form, freight_amount: e.target.value })
              }
            />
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
  const [mode, setMode] = useState<"live" | "demo" | "loading">("loading");
  const [period, setPeriod] = useState("90 days");
  const [chartMode, setChartMode] = useState<"revenue" | "loads">("revenue");
  const [chartGranularity, setChartGranularity] = useState<
    "day" | "week" | "month"
  >("day");
  const [refreshing, setRefreshing] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiMessages, setAiMessages] = useState<string[]>([
    "Revenue is trending 18.4% above the prior period. Karachi → Lahore remains the strongest corridor, while six delivery exceptions need attention before tomorrow morning.",
  ]);
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await api.get<DashboardData>("/api/dashboard"));
      setMode("live");
    } catch {
      setData(fallback);
      setMode("demo");
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const grossMargin = useMemo(
    () =>
      data.finance.revenue
        ? Math.round(
            ((data.finance.revenue - data.finance.expenses) /
              data.finance.revenue) *
              1000,
          ) / 10
        : 0,
    [data],
  );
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
      const key = item.date?.slice(0, 7) ?? item.day.slice(0, 3);
      const label = item.date
        ? new Intl.DateTimeFormat("en", {
            month: "short",
            year: "2-digit",
            timeZone: "UTC",
          }).format(new Date(`${item.date}T00:00:00Z`))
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
    setAiMessages((items) => [
      ...items,
      `For “${question}”: ${data.shipments.exceptions} shipments are exceptions, fleet utilization is ${data.fleet.utilization}%, and current receivables are ${currency(data.finance.receivables)}. Prioritize delayed loads, then recover available capacity.`,
    ]);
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
                  : mode === "demo"
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-slate-200 bg-slate-50 text-slate-500",
              )}
            >
              <Database size={15} />
              {mode === "live"
                ? "PostgreSQL live"
                : mode === "demo"
                  ? "Demo data · connect DB"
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
            <button className="flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#31584f]">
              <CalendarDays size={14} />
              Aug 29, 2026
            </button>
            <span className="text-[#9ab0a9]">—</span>
            <button className="flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#31584f]">
              <CalendarDays size={14} />
              Nov 27, 2026
            </button>
            {["Today", "7 days", "30 days", "90 days", "12 months"].map(
              (item) => (
                <button
                  key={item}
                  onClick={() => setPeriod(item)}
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
            {["Last year", "Previous period", "Last month"].map(
              (item, index) => (
                <button
                  key={item}
                  className={cn(
                    "h-9 rounded-xl px-3 text-xs font-bold",
                    index === 0
                      ? "bg-[#ef6c3b] text-white"
                      : "bg-[#f2f7f5] text-[#54736b]",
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
          {[
            "All hubs",
            "All corridors",
            "All truck types",
            "All clients",
            "All drivers",
          ].map((item) => (
            <button
              key={item}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] bg-white px-3 text-xs font-bold text-[#45665d] hover:border-[#a9c2ba]"
            >
              {item}
              <ChevronDown size={13} />
            </button>
          ))}
          <span className="ml-auto hidden text-xs font-medium text-[#8ba099] lg:block">
            Data through Nov 27, 2026 · {data.shipments.active_shipments} active
            loads
          </span>
        </div>
      </motion.section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Metric
          featured
          label="Gross freight revenue"
          value={currency(data.finance.revenue)}
          change="+18.4%"
          note={`${grossMargin}% contribution margin`}
          icon={Truck}
          accent=""
          delay={0.02}
        />
        <Metric
          label="Active consignments"
          value={String(data.shipments.active_shipments)}
          change="+12.5%"
          note={`${data.shipments.in_transit} currently in transit`}
          icon={PackageCheck}
          accent="bg-cyan-50 text-cyan-600"
          delay={0.08}
        />
        <Metric
          label="Fleet utilization"
          value={`${data.fleet.utilization}%`}
          change="+4.2%"
          note={`${data.fleet.on_route} of ${data.fleet.total} vehicles on route`}
          icon={Route}
          accent="bg-indigo-50 text-indigo-600"
          delay={0.14}
        />
        <Metric
          label="On-time delivery"
          value={`${data.shipments.on_time_rate}%`}
          change="+2.1%"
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
              Live consignments
            </h3>
            <p className="mt-1 text-xs text-[#789088]">
              Recent orders and current dispatch execution
            </p>
          </div>
          <div className="flex gap-2">
            <button className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#45665d]">
              <Download size={14} />
              Export
            </button>
            <button className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#edf7f4] px-3 text-xs font-bold text-[#0f5448]">
              <Search size={14} />
              Search orders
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
            </tbody>
          </table>
        </div>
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
                {aiMessages.at(-1)}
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
