"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import {
  ArrowDownRight, ArrowLeft, ArrowUpRight, BarChart3, Check, ChevronRight, Clock3, Download, FileText,
  Layers, Package, Printer, RefreshCw, RotateCcw, Search, Sparkles, TrendingUp, Truck, Wallet, X,
} from "lucide-react";
import {
  Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart,
} from "recharts";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { PageSkeleton } from "@/components/ui/app-loader";
import { label as codeLabel } from "@/lib/labels";
import { useLanguage, useT } from "@/components/i18n/language-provider";
import type { Vars } from "@/lib/i18n";

type Translate = (text: string, vars?: Vars) => string;

// ---------- types ----------
type Granularity = "day" | "week" | "month";
type Kpis = {
  revenue: number; expenses: number; profit: number; margin: number; shipments: number; delivered: number;
  loads: number; on_time_rate: number | null; tonnage: number; avg_freight: number; cost_per_load: number;
};
type SeriesRow = { bucket: string; revenue: number; expenses: number; profit: number; shipments: number; delivered: number; partial?: boolean };
type Corridor = { origin_city: string; destination_city: string; shipments: number; delivered: number; revenue: number; avg_weight: number; on_time_rate: number | null };
type ClientRow = { id: string; code: string; name: string; outstanding: number; credit_limit: number; shipments: number; revenue: number; tonnage: number };
type VehicleRow = { id: string; registration_number: string; make: string; model: string; vehicle_type: string; capacity_tons: number; status: string; revenue: number; shipments: number; loads: number; expenses: number; profit: number; active_days: number; utilization: number };
type DriverRow = { id: string; name: string; employee_code: string; safety_score: number; status: string; loads: number; shipments: number; revenue: number; on_time_rate: number | null; incidents: number };
type ReportSelection =
  | { kind: "customer"; row: ClientRow }
  | { kind: "truck"; row: VehicleRow }
  | { kind: "driver"; row: DriverRow };
type ReportView = { selection: ReportSelection; range: Analytics["range"]; totalRevenue: number };
type Analytics = {
  range: { from: string; to: string; days: number; previous: { from: string; to: string }; granularity: Granularity };
  data_range: { min: string | null; max: string | null };
  kpis: Kpis; previous: Kpis; series: SeriesRow[]; corridors: Corridor[]; clients: ClientRow[];
  vehicles: VehicleRow[]; drivers: DriverRow[]; expense_breakdown: { category: string; amount: number; count: number }[];
  options: { clients: { id: string; name: string }[]; vehicle_types: string[]; origins: string[]; destinations: string[] };
};
type Filters = { from: string; to: string; granularity: Granularity; client_id: string; vehicle_type: string; origin: string; destination: string };

// ---------- helpers ----------
const DAY = 86_400_000;
const REPORT_BATCH_SIZE = 10;
const localIso = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const todayIso = () => localIso(new Date());
const shift = (iso: string, days: number) => localIso(new Date(new Date(`${iso}T12:00:00`).getTime() + days * DAY));
const pkr = (value: number, compact = true) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", notation: compact && Math.abs(value) >= 100_000 ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(Number(value ?? 0));
const num = (value: number, digits = 0) => Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: digits });
const pct = (value: number | null | undefined) => value === null || value === undefined ? "—" : `${num(value, 1)}%`;
const revenueShare = (revenue: number, total: number) => Number(total) > 0 ? 100 * Number(revenue) / Number(total) : 0;
const matchesCustomer = (row: ClientRow, query: string) => [row.name, row.code].some((value) => value.toLowerCase().includes(query));
const pretty = (text: string) => text.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
/** Same names and colours as the Fuel & expenses page. Colour belongs to the type, not to its rank. */
const EXPENSE_TYPES: Record<string, { label: string; color: string }> = {
  fuel: { label: "Diesel / fuel", color: "#0f766e" },
  toll: { label: "Toll", color: "#ca8a04" },
  challan: { label: "Route challan", color: "#dc2626" },
  driver: { label: "Driver (food / allowance)", color: "#4f46e5" },
  maintenance: { label: "Maintenance / repair", color: "#ea580c" },
  parking: { label: "Parking", color: "#7c3aed" },
  insurance: { label: "Insurance", color: "#0284c7" },
  other: { label: "Other", color: "#64748b" },
};
const expenseLabel = (key: string) => EXPENSE_TYPES[key]?.label ?? pretty(key);
const expenseColor = (key: string) => EXPENSE_TYPES[key]?.color ?? EXPENSE_TYPES.other.color;
function bucketLabel(iso: string, g: Granularity, t: Translate) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (g === "month") return new Intl.DateTimeFormat("en", { month: "short", year: "2-digit", timeZone: "UTC" }).format(date);
  const label = new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", timeZone: "UTC" }).format(date);
  return g === "week" ? t("Week {date}", { date: label }) : label;
}
function change(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

const PRESETS = [
  { key: "7d", label: "7 days", description: "This week", granularity: "day" as Granularity },
  { key: "30d", label: "30 days", description: "Recent sales", granularity: "day" as Granularity },
  { key: "90d", label: "90 days", description: "Quarter", granularity: "week" as Granularity },
  { key: "12m", label: "12 months", description: "Yearly view", granularity: "month" as Granularity },
  { key: "ytd", label: "This year", description: "Year to date", granularity: "month" as Granularity },
  { key: "all", label: "All (2 years)", description: "Full history", granularity: "month" as Granularity },
] as const;
type PresetKey = (typeof PRESETS)[number]["key"] | "custom";

function presetRange(key: PresetKey, minDate: string | null): { from: string; to: string } {
  const to = todayIso();
  switch (key) {
    case "7d": return { from: shift(to, -6), to };
    case "30d": return { from: shift(to, -29), to };
    case "90d": return { from: shift(to, -89), to };
    case "12m": return { from: shift(to, -364), to };
    case "ytd": return { from: `${to.slice(0, 4)}-01-01`, to };
    case "all": return { from: minDate ?? shift(to, -729), to };
    default: return { from: shift(to, -89), to };
  }
}

const defaultFilters = (): Filters => ({ ...presetRange("12m", null), granularity: "month", client_id: "", vehicle_type: "", origin: "", destination: "" });

function toCsv(headers: string[], rows: (string | number | null)[][]) {
  const cell = (value: string | number | null) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  return [headers.map(cell).join(","), ...rows.map((row) => row.map(cell).join(","))].join("\n");
}
function downloadCsv(name: string, csv: string) {
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

// ---------- page ----------
export function AnalyticsWorkspace() {
  const t = useT();
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportView, setReportView] = useState<ReportView | null>(null);
  const reportReturn = useRef<{
    scrollY: number;
    trigger: HTMLButtonElement | null;
    viewport: HTMLElement | null;
    tableTop: number;
    tableLeft: number;
  } | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    return params.toString();
  }, [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api.get<Analytics>(`/api/analytics?${query}`)); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Could not load reports")); }
    finally { setLoading(false); setReady(true); }
  }, [query, t]);
  useEffect(() => { const timer = setTimeout(load, 120); return () => clearTimeout(timer); }, [load]);

  const set = (patch: Partial<Filters>) => setFilters((old) => ({ ...old, ...patch }));
  function reset() { setFilters(defaultFilters()); }
  const activeFilters = [filters.client_id, filters.vehicle_type, filters.origin, filters.destination].filter(Boolean).length;

  const k = data?.kpis; const p = data?.previous;
  const series = useMemo(() => (data?.series ?? []).map((row) => ({ ...row, label: bucketLabel(row.bucket, data!.range.granularity, t) })), [data, t]);
  const partialNote = series.some((r) => r.partial)
    ? <p className="mt-2 flex items-center gap-1.5 text-[11px] text-(--fp-tx-6b8780)"><span className="inline-block size-2.5 rounded-sm bg-(--fp-bg-0f5448)/45" />{t("Lighter bars: that {period} is only partly inside the dates you picked, so it is not complete.", { period: t(data!.range.granularity) })}</p>
    : null;
  const clientName = data?.options.clients.find((c) => c.id === filters.client_id)?.name;
  const filterSummary = [
    `${filters.from} → ${filters.to}`,
    clientName && t("Client: {name}", { name: clientName }),
    filters.vehicle_type && t("Truck: {type}", { type: filters.vehicle_type }),
    filters.origin && t("From: {city}", { city: filters.origin }),
    filters.destination && t("To: {city}", { city: filters.destination }),
  ].filter(Boolean).join(" · ");

  function exportSeries() {
    if (!data) return;
    downloadCsv(`fleetpulse-trend-${filters.from}-to-${filters.to}.csv`, toCsv(
      [t("Period"), t("Income (PKR)"), t("Expenses (PKR)"), t("Profit (PKR)"), t("Shipments"), t("Delivered")],
      data.series.map((row) => [bucketLabel(row.bucket, data.range.granularity, t) + (row.partial ? ` (${t("not complete")})` : ""), row.revenue, row.expenses, row.profit, row.shipments, row.delivered]),
    ));
    toast.success(t("Trend exported"), { description: t("{count} rows downloaded as CSV", { count: data.series.length }) });
  }

  function openReport(selection: ReportSelection, trigger: HTMLButtonElement | null) {
    if (!data) return;
    const viewport = trigger?.closest<HTMLElement>("[data-report-viewport]") ?? null;
    reportReturn.current = { scrollY: window.scrollY, trigger, viewport, tableTop: viewport?.scrollTop ?? 0, tableLeft: viewport?.scrollLeft ?? 0 };
    setReportView({ selection, range: data.range, totalRevenue: data.kpis.revenue });
  }

  function closeReport() {
    const previous = reportReturn.current;
    setReportView(null);
    if (previous) {
      requestAnimationFrame(() => {
        previous.viewport?.scrollTo({ top: previous.tableTop, left: previous.tableLeft, behavior: "instant" });
        window.scrollTo({ top: previous.scrollY, behavior: "instant" });
        previous.trigger?.focus({ preventScroll: true });
      });
    }
  }

  if (!ready) return <PageSkeleton kind="dashboard" message={t("Loading reports")} />;
  return (
    <>
    {reportView && <ReportDetailView view={reportView} onBack={closeReport} />}
    <div hidden={Boolean(reportView)} className={cn("space-y-4", reportView && "hidden")}>
      <section aria-label={t("Business reports")} className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--fp-ln-edf2ef) px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <DateRangePicker
              value={filters}
              presets={PRESETS.map((item) => ({
                ...item,
                getRange: () => presetRange(item.key, data?.data_range.min ?? null),
              }))}
              onApply={(range, presetKey) => {
                const selectedPreset = PRESETS.find((item) => item.key === presetKey);
                set({ ...range, ...(selectedPreset ? { granularity: selectedPreset.granularity } : {}) });
              }}
            />
            <div role="group" aria-label={t("Period")} className="flex rounded-lg bg-(--fp-bg-f1f6f4) p-0.5">
              {(["day", "week", "month"] as const).map((g) => (
                <button key={g} type="button" aria-pressed={filters.granularity === g} onClick={() => set({ granularity: g })} className={cn("min-h-8 rounded-md px-2.5 text-sm font-semibold capitalize", filters.granularity === g ? "bg-(--fp-bg-0f5448) text-white" : "text-(--fp-tx-45665d) hover:bg-(--fp-bg-e5efeb)")}>{t(g)}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-9 place-items-center rounded-xl border border-(--fp-ln-dce8e3) text-(--fp-tx-45665d) hover:bg-(--fp-bg-f4f8f6)"><RefreshCw size={15} className={loading ? "motion-safe:animate-spin" : ""} /></button>
            <button type="button" onClick={exportSeries} disabled={!data} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-sm font-semibold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f4f8f6) disabled:opacity-50"><Download size={15} />{t("Export")}</button>
            <button type="button" onClick={() => setReportOpen(true)} disabled={!data} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-(--fp-bg-ce4c20) px-3 text-sm font-semibold text-white hover:bg-(--fp-bg-b7411b) disabled:opacity-50"><Sparkles size={15} />{t("Make report")}</button>
          </div>
        </div>
        <div role="group" aria-label={t("Filters")} className="flex flex-wrap items-center gap-1.5 px-3 py-2.5 sm:px-4">
          <FilterSelect label={t("All clients")} value={filters.client_id} onChange={(client_id) => set({ client_id })} options={(data?.options.clients ?? []).map((c) => ({ value: c.id, label: c.name }))} />
          <FilterSelect label={t("All truck types")} value={filters.vehicle_type} onChange={(vehicle_type) => set({ vehicle_type })} options={(data?.options.vehicle_types ?? []).map((v) => ({ value: v, label: v }))} />
          <FilterSelect label={t("All from-cities")} value={filters.origin} onChange={(origin) => set({ origin })} options={(data?.options.origins ?? []).map((v) => ({ value: v, label: t("From {city}", { city: v }) }))} />
          <FilterSelect label={t("All to-cities")} value={filters.destination} onChange={(destination) => set({ destination })} options={(data?.options.destinations ?? []).map((v) => ({ value: v, label: t("To {city}", { city: v }) }))} />
          <button type="button" onClick={reset} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-(--fp-tx-b7411b) hover:bg-orange-50"><RotateCcw size={13} />{t("Reset")}{activeFilters ? ` (${activeFilters})` : ""}</button>
          {data && <span className="ms-auto text-xs font-medium text-(--fp-tx-52736a)">{t("Compared with {from} → {to} ({days} days)", { from: data.range.previous.from, to: data.range.previous.to, days: data.range.days })}</span>}
        </div>
      </section>

      {/* KPIs */}
      <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4 transition-opacity", loading && data && "opacity-60")}>
        <Kpi featured label={t("Transport income")} value={k ? pkr(k.revenue) : "—"} delta={k && p ? change(k.revenue, p.revenue) : null} note={k ? t("From {delivered} deliveries · {tons} t delivered", { delivered: num(k.delivered), tons: num(k.tonnage) }) : ""} icon={TrendingUp} />
        <Kpi label={t("Expenses")} value={k ? pkr(k.expenses) : "—"} delta={k && p ? change(k.expenses, p.expenses) : null} lowerIsBetter note={k ? t("{amount} trip cost per load (trip expenses only)", { amount: pkr(k.cost_per_load) }) : ""} icon={Wallet} />
        <Kpi label={t("Profit")} value={k ? pkr(k.profit) : "—"} delta={k && p ? change(k.profit, p.profit) : null} note={k ? t("Profit {margin} of income (before: {before})", { margin: pct(k.margin), before: pct(p?.margin) }) : ""} icon={BarChart3} />
        <Kpi label={t("On-time delivery")} value={k ? pct(k.on_time_rate) : "—"} delta={k && p ? change(k.on_time_rate, p.on_time_rate) : null} note={k ? t("{delivered} delivered in this period", { delivered: num(k.delivered) }) : ""} icon={Clock3} />
      </div>

      {/* charts */}
      <div className="grid gap-5 xl:grid-cols-[1.55fr_.85fr]">
        <Panel title={t("Income, expenses & profit")} subtitle={t("Per {period} · income by delivery date, expenses by expense date · {summary}", { period: t(filters.granularity), summary: filterSummary })}>
          <ChartBox empty={!series.some((r) => r.revenue || r.expenses)} loading={loading && !data}>
            <ResponsiveContainer>
              <ComposedChart data={series}>
                <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9efec" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={16} tick={{ fill: "#87a098", fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} width={56} tick={{ fill: "#87a098", fontSize: 10 }} tickFormatter={(v) => pkr(v).replace("PKR", "").trim()} />
                <Tooltip content={<MoneyTooltip />} cursor={{ fill: "#f4f8f6" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name={t("Income")} fill="#0f5448" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {series.map((r) => <Cell key={r.bucket} fillOpacity={r.partial ? 0.45 : 1} />)}
                </Bar>
                <Bar dataKey="expenses" name={t("Expenses")} fill="#ef6c3b" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {series.map((r) => <Cell key={r.bucket} fillOpacity={r.partial ? 0.45 : 1} />)}
                </Bar>
                <Line dataKey="profit" name={t("Profit")} stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} type="linear" />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartBox>
          {partialNote}
        </Panel>
        <Panel title={t("Expenses by type")} subtitle={t("Share of each expense type")}>
          <ChartBox empty={!data?.expense_breakdown.length} loading={loading && !data} height="h-[220px]">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={(data?.expense_breakdown ?? []).map((e) => ({ ...e, amount: Number(e.amount) }))} dataKey="amount" nameKey="category" innerRadius="58%" outerRadius="88%" paddingAngle={2}>
                  {(data?.expense_breakdown ?? []).map((e) => <Cell key={e.category} fill={expenseColor(e.category)} />)}
                </Pie>
                <Tooltip formatter={(value, name) => [pkr(Number(value), false), t(expenseLabel(String(name)))]} />
              </PieChart>
            </ResponsiveContainer>
          </ChartBox>
          <ul className="mt-3 space-y-2">
            {(data?.expense_breakdown ?? []).map((e) => {
              const total = data!.expense_breakdown.reduce((sum, x) => sum + Number(x.amount), 0);
              const share = total ? (Number(e.amount) / total) * 100 : 0;
              return <li key={e.category} className="text-xs">
                <div className="flex justify-between font-bold text-(--fp-tx-46675e)"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: expenseColor(e.category) }} />{t(expenseLabel(e.category))} <span className="font-medium text-(--fp-tx-8ba099)">· {e.count}</span></span><span>{pkr(Number(e.amount))} · {num(share, 1)}%</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-(--fp-bg-edf3f1)"><div className="h-full rounded-full" style={{ width: `${share}%`, background: expenseColor(e.category) }} /></div>
              </li>;
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={t("Number of shipments")} subtitle={t("Booked (by booking date) vs delivered (by delivery date) per {period}", { period: t(filters.granularity) })}>
          <ChartBox empty={!series.some((r) => r.shipments || r.delivered)} loading={loading && !data} height="h-[260px]">
            <ResponsiveContainer>
              <BarChart data={series} barGap={2}>
                <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9efec" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={16} tick={{ fill: "#87a098", fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} width={36} allowDecimals={false} tick={{ fill: "#87a098", fontSize: 10 }} />
                <Tooltip cursor={{ fill: "#f4f8f6" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="shipments" name={t("Booked")} fill="#0f5448" radius={[4, 4, 0, 0]} maxBarSize={22}>
                  {series.map((r) => <Cell key={r.bucket} fillOpacity={r.partial ? 0.45 : 1} />)}
                </Bar>
                <Bar dataKey="delivered" name={t("Delivered")} fill="#ef6c3b" radius={[4, 4, 0, 0]} maxBarSize={22}>
                  {series.map((r) => <Cell key={r.bucket} fillOpacity={r.partial ? 0.45 : 1} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartBox>
          {partialNote}
        </Panel>
        <Panel title={t("Top routes")} subtitle={t("Income from deliveries, by route (from → to)")}>
          <ChartBox empty={!data?.corridors.length} loading={loading && !data} height="h-[260px]">
            <ResponsiveContainer>
              <BarChart layout="vertical" data={(data?.corridors ?? []).slice(0, 8).map((c) => ({ ...c, revenue: Number(c.revenue), lane: `${c.origin_city} → ${c.destination_city}` }))} margin={{ left: 8 }}>
                <CartesianGrid strokeDasharray="4 5" horizontal={false} stroke="#e9efec" />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#87a098", fontSize: 10 }} tickFormatter={(v) => pkr(v).replace("PKR", "").trim()} />
                <YAxis type="category" dataKey="lane" width={128} axisLine={false} tickLine={false} tick={{ fill: "#46675e", fontSize: 10, fontWeight: 700 }} />
                <Tooltip formatter={(value) => [pkr(Number(value), false), t("Income")]} cursor={{ fill: "#f4f8f6" }} />
                <Bar dataKey="revenue" fill="#0f5448" radius={[0, 5, 5, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </ChartBox>
        </Panel>
      </div>

      {/* tables */}
      <PagedTable<ClientRow>
        title={t("Income by customer")} icon={Layers}
        rows={data?.clients ?? []} loading={loading && !data}
        search={{ label: t("Search customers"), matches: matchesCustomer }}
        onViewRow={(row, trigger) => openReport({ kind: "customer", row }, trigger)}
        columns={[
          { label: t("Client"), render: (r) => <><span className="block font-bold text-(--fp-tx-153d34)">{r.name}</span><span className="block text-xs text-(--fp-tx-52736a)">{r.code}</span></> },
          { label: t("Booked"), render: (r) => num(r.shipments) },
          { label: t("Delivered (tons)"), render: (r) => `${num(r.tonnage)} t` },
          { label: t("Income"), render: (r) => <b className="text-(--fp-tx-153d34)">{pkr(r.revenue)}</b> },
          { label: t("Share"), render: (r) => <Meter value={revenueShare(r.revenue, data?.kpis.revenue ?? 0)} /> },
          { label: t("Balance due (today)"), render: (r) => <span className={Number(r.outstanding) > Number(r.credit_limit) * 0.5 ? "font-bold text-(--fp-tx-df5d2d)" : ""}>{pkr(r.outstanding)}</span> },
        ]}
      />
      <PagedTable<VehicleRow>
        title={t("Truck report")} subtitle={t("Income, cost and busy days (days on trip out of all days)")} icon={Truck}
        rows={data?.vehicles ?? []} loading={loading && !data}
        onViewRow={(row, trigger) => openReport({ kind: "truck", row }, trigger)}
        columns={[
          { label: t("Vehicle"), render: (r) => <><span className="block font-bold text-(--fp-tx-153d34)">{r.registration_number}</span><span className="block text-xs text-(--fp-tx-52736a)">{r.make} {r.model} · {r.vehicle_type}</span></> },
          { label: t("Loads"), align: "right", render: (r) => num(r.loads) },
          { label: t("Income"), align: "right", render: (r) => pkr(r.revenue) },
          { label: t("Expenses"), align: "right", render: (r) => pkr(r.expenses) },
          { label: t("Profit"), align: "right", render: (r) => <b className={r.profit < 0 ? "text-rose-600" : "text-(--fp-tx-153d34)"}>{pkr(r.profit)}</b> },
          { label: t("Busy days %"), render: (r) => <Meter value={r.utilization} /> },
        ]}
      />
      <PagedTable<DriverRow>
        title={t("Driver report")} subtitle={t("Trips, on-time, safety and accidents in the period")} icon={Package}
        rows={data?.drivers ?? []} loading={loading && !data}
        onViewRow={(row, trigger) => openReport({ kind: "driver", row }, trigger)}
        columns={[
          { label: t("Driver"), render: (r) => <><span className="block font-bold text-(--fp-tx-153d34)">{r.name}</span><span className="block text-xs text-(--fp-tx-52736a)">{r.employee_code} · {t(codeLabel("driver", r.status))}</span></> },
          { label: t("Loads"), align: "right", render: (r) => num(r.loads) },
          { label: t("Income"), align: "right", render: (r) => pkr(r.revenue) },
          { label: t("On-time"), render: (r) => r.on_time_rate === null ? <span className="text-xs text-(--fp-tx-8ba099)">{t("No deliveries")}</span> : <Meter value={Number(r.on_time_rate)} warnBelow={75} /> },
          { label: t("Safety score"), render: (r) => <Meter value={Number(r.safety_score)} warnBelow={85} /> },
          { label: t("Accidents"), align: "right", render: (r) => <span className={r.incidents ? "font-bold text-(--fp-tx-df5d2d)" : "text-(--fp-tx-8ba099)"}>{r.incidents}</span> },
        ]}
      />

      {data && <ReportDialog open={reportOpen} onOpenChange={setReportOpen} data={data} summary={filterSummary} />}
    </div>
    </>
  );
}

function reportDetails(view: ReportView, t: Translate) {
  const { selection, totalRevenue } = view;
  switch (selection.kind) {
    case "customer": {
      const { row } = selection;
      return {
        title: row.name,
        subtitle: row.code,
        stats: [
          { label: "Income", value: pkr(row.revenue, false) },
          { label: "Share", value: pct(revenueShare(row.revenue, totalRevenue)) },
          { label: "Shipments", value: num(row.shipments) },
          { label: "Weight (tons)", value: num(row.tonnage, 2) },
        ],
        detailsTitle: "Account balance",
        details: [
          { label: "Balance due (today)", value: pkr(row.outstanding, false) },
          { label: "Credit limit", value: pkr(row.credit_limit, false) },
        ],
      };
    }
    case "truck": {
      const { row } = selection;
      return {
        title: row.registration_number,
        subtitle: [row.make, row.model].filter(Boolean).join(" "),
        stats: [
          { label: "Income", value: pkr(row.revenue, false) },
          { label: "Expenses", value: pkr(row.expenses, false) },
          { label: "Profit", value: pkr(row.profit, false) },
          { label: "Busy days %", value: pct(row.utilization) },
        ],
        detailsTitle: "Truck report",
        details: [
          { label: "Status", value: t(codeLabel("vehicle", row.status)) },
          { label: "Type", value: row.vehicle_type },
          { label: "Capacity (tons)", value: num(row.capacity_tons, 2) },
          { label: "Loads", value: num(row.loads) },
          { label: "Shipments", value: num(row.shipments) },
          { label: "Active days", value: num(row.active_days) },
        ],
      };
    }
    case "driver": {
      const { row } = selection;
      return {
        title: row.name,
        subtitle: row.employee_code,
        stats: [
          { label: "Income", value: pkr(row.revenue, false) },
          { label: "On-time delivery", value: row.on_time_rate === null ? t("No deliveries") : pct(row.on_time_rate) },
          { label: "Safety score", value: num(row.safety_score, 1) },
          { label: "Accidents", value: num(row.incidents) },
        ],
        detailsTitle: "Driver report",
        details: [
          { label: "Status", value: t(codeLabel("driver", row.status)) },
          { label: "Loads", value: num(row.loads) },
          { label: "Shipments", value: num(row.shipments) },
        ],
      };
    }
  }
}

function ReportDetailView({ view, onBack }: { view: ReportView; onBack: () => void }) {
  const t = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  const { range } = view;
  const { title, subtitle, stats, detailsTitle, details } = reportDetails(view, t);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="space-y-4">
      <header className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 shadow-sm">
        <button type="button" onClick={onBack} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-(--fp-ln-dce8e3) px-3 text-sm font-semibold text-(--fp-tx-31584f) hover:bg-(--fp-bg-edf7f4)">
          <ArrowLeft size={16} className="rtl:rotate-180" aria-hidden="true" />{t("Back to reports")}
        </button>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            {subtitle && <p className="text-sm font-semibold text-(--fp-tx-52736a)">{subtitle}</p>}
            <h2 ref={heading} tabIndex={-1} className="mt-0.5 text-2xl font-bold tracking-tight text-(--fp-tx-153d34)">{title}</h2>
          </div>
          <p className="rounded-lg bg-(--fp-bg-edf7f4) px-3 py-2 text-sm font-medium text-(--fp-tx-31584f)" dir="ltr">{range.from} – {range.to}</p>
        </div>
      </header>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value }) => (
          <div key={label} className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 shadow-sm">
            <dt className="text-sm font-semibold text-(--fp-tx-52736a)">{t(label)}</dt>
            <dd className="mt-1.5 text-xl font-bold tabular-nums text-(--fp-tx-153d34)">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-5 shadow-sm">
        <h3 className="font-bold text-(--fp-tx-153d34)">{t(detailsTitle)}</h3>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {details.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-sm text-(--fp-tx-52736a)">{t(label)}</dt>
              <dd className="mt-1 font-bold tabular-nums text-(--fp-tx-153d34)">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
    </section>
  );
}

// ---------- pieces ----------
function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <CustomSelect variant="compact" aria-label={label} value={value} onValueChange={onChange} options={[{ value: "", label }, ...options]} containerClassName="w-auto min-w-0 max-w-full" className={cn("h-9 max-w-[210px]", value && "border-(--fp-ln-0f5448) bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)")} />
  );
}

function Kpi({ label, value, delta, note, icon: Icon, featured = false, lowerIsBetter = false }: { label: string; value: string; delta: number | null; note: string; icon: typeof Truck; featured?: boolean; lowerIsBetter?: boolean }) {
  const t = useT();
  const good = delta === null ? true : lowerIsBetter ? delta <= 0 : delta >= 0;
  return (
    <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={cn("relative overflow-hidden rounded-[22px] border p-5", featured ? "border-(--fp-ln-ef7040) bg-gradient-to-br from-(--fp-bg-ff8151) to-(--fp-bg-e95b28) text-white" : "border-(--fp-ln-dfe8e4) bg-surface text-(--fp-tx-10211d)")}>
      <div className="flex items-start justify-between">
        <span className={cn("grid size-10 place-items-center rounded-xl", featured ? "bg-white/20" : "bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)")}><Icon size={20} /></span>
        {delta !== null && (
          <span title={t("compared with before")} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold", featured ? "bg-white/20 text-white" : good ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
            {delta >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{delta > 0 ? "+" : ""}{num(delta, 1)}%
          </span>
        )}
      </div>
      <p className={cn("mt-5 text-[13px] font-bold", featured ? "text-fixed-orange-50" : "text-(--fp-tx-698078)")}>{label}</p>
      <p className="mt-1 text-[28px] font-semibold tracking-[-.045em]">{value}</p>
      <p className={cn("mt-2 text-xs", featured ? "text-fixed-orange-50/85" : "text-(--fp-tx-91a29d)")}>{note}</p>
    </motion.article>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[20px] border border-(--fp-ln-dfe8e4) bg-surface">
      <div className="border-b border-(--fp-ln-edf2ef) px-5 py-4"><h3 className="text-base font-semibold tracking-tight text-(--fp-tx-153d34)">{title}</h3>{subtitle && <p className="mt-1 truncate text-xs text-(--fp-tx-789088)">{subtitle}</p>}</div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function ChartBox({ children, empty, loading, height = "h-[320px]" }: { children: React.ReactNode; empty: boolean; loading: boolean; height?: string }) {
  const t = useT();
  if (loading) return <div className={cn(height, "animate-pulse rounded-xl bg-(--fp-bg-f1f6f4)")} />;
  if (empty) return <div className={cn(height, "grid place-items-center rounded-xl border border-dashed border-(--fp-ln-cfdcd7) text-xs font-semibold text-(--fp-tx-8ba099)")}>{t("No data for the selected period and filters")}</div>;
  // Charts always draw left-to-right, also in Urdu.
  return <div dir="ltr" className={cn("keep-ltr", height)}>{children}</div>;
}

function MoneyTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number; name: string; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-(--fp-ln-dfe8e4) bg-surface/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 font-semibold text-(--fp-tx-123f36)">{label}</p>
      {payload.map((item) => <p key={item.name} className="mt-1 font-semibold" style={{ color: item.color }}>{item.name}: {pkr(item.value, false)}</p>)}
    </div>
  );
}

function Meter({ value, warnBelow }: { value: number; warnBelow?: number }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const warn = warnBelow !== undefined && v < warnBelow;
  return (
    <div className="flex min-w-[120px] items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", warn ? "bg-(--fp-bg-ef6c3b)" : "bg-gradient-to-r from-(--fp-bg-0f5448) to-(--fp-bg-3ca58d)")} style={{ width: `${v}%` }} /></div>
      <span className={cn("w-11 text-end text-xs font-semibold", warn ? "text-(--fp-tx-df5d2d)" : "text-(--fp-tx-54736b)")}>{num(v, 1)}%</span>
    </div>
  );
}

type Column<T> = { label: string; align?: "right"; render: (row: T) => React.ReactNode };
function PagedTable<T extends { id: string }>({
  title, subtitle, icon: Icon, rows, columns, loading, search, onViewRow,
}: {
  title: string;
  subtitle?: string;
  icon: typeof Truck;
  rows: T[];
  columns: Column<T>[];
  loading: boolean;
  search?: { label: string; matches: (row: T, query: string) => boolean };
  onViewRow?: (row: T, trigger: HTMLButtonElement | null) => void;
}) {
  const t = useT();
  const viewport = useRef<HTMLDivElement>(null);
  const [batch, setBatch] = useState({ source: rows, limit: REPORT_BATCH_SIZE });
  const [searchText, setSearchText] = useState("");
  const term = searchText.trim().toLowerCase();
  const filteredRows = search && term ? rows.filter((row) => search.matches(row, term)) : rows;
  const limit = batch.source === rows ? batch.limit : REPORT_BATCH_SIZE;
  const visibleCount = Math.min(limit, filteredRows.length);
  const hasMore = visibleCount < filteredRows.length;

  useEffect(() => {
    viewport.current?.scrollTo({ top: 0 });
  }, [rows]);

  function showMore() {
    if (!hasMore) return;
    setBatch({ source: rows, limit: Math.min(limit + REPORT_BATCH_SIZE, filteredRows.length) });
  }

  return (
    <section className="overflow-hidden rounded-[20px] border border-(--fp-ln-dfe8e4) bg-surface">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-(--fp-ln-edf2ef) px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)"><Icon size={17} /></span>
          <div><h3 className="text-base font-semibold tracking-tight text-(--fp-tx-153d34)">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-(--fp-tx-789088)">{subtitle}</p>}</div>
        </div>
        {search && (
          <div className="relative w-64 max-w-full">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-52736a)" />
            <input
              type="search"
              aria-label={search.label}
              placeholder={search.label}
              value={searchText}
              onChange={(event) => {
                setSearchText(event.target.value);
                setBatch({ source: rows, limit: REPORT_BATCH_SIZE });
                viewport.current?.scrollTo({ top: 0 });
              }}
              className="h-9 w-full rounded-lg border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-9 pe-3 text-sm text-(--fp-tx-153d34) outline-none placeholder:text-(--fp-tx-52736a) focus:border-(--fp-ln-66a595) focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        )}
      </div>
      <div
        ref={viewport}
        data-report-viewport
        tabIndex={0}
        role="region"
        aria-label={title}
        className="max-h-[25rem] overflow-auto overscroll-y-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--fp-ln-66a595)"
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          if (scrollHeight - scrollTop - clientHeight < 72) showMore();
        }}
      >
        <table className="w-full min-w-[860px] text-start">
          <thead className="sticky top-0 z-10">
            <tr className={search ? "bg-(--fp-bg-f3f8f6) text-xs font-bold text-(--fp-tx-52736a)" : "bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)"}>
              {columns.map((column) => (
                <th scope="col" key={column.label} className={cn("px-4 py-2.5", column.align === "right" ? "text-end" : "text-start")}>{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-(--fp-ln-edf2ef) text-[13px] text-(--fp-tx-46675e)">
            {filteredRows.slice(0, visibleCount).map((row) => (
              <tr
                key={row.id}
                onClick={onViewRow ? (event) => onViewRow(row, event.currentTarget.querySelector("button")) : undefined}
                className={cn("hover:bg-(--fp-bg-f8fbfa)", onViewRow && "group cursor-pointer transition-colors hover:bg-(--fp-bg-edf7f4) focus-within:bg-(--fp-bg-edf7f4)")}
              >
                {columns.map((column, index) => (
                  <td key={column.label} className={cn("px-4 py-2.5 tabular-nums", column.align === "right" && "text-end")}>
                    {index === 0 && onViewRow ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onViewRow(row, event.currentTarget);
                        }}
                        className="inline-flex items-center gap-2 rounded-sm text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--fp-ln-0f5448)"
                      >
                        <span className="group-hover:underline">{column.render(row)}</span>
                        <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-(--fp-tx-52736a) rtl:rotate-180" />
                      </button>
                    ) : column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
            {loading && <tr><td colSpan={columns.length} className="py-12 text-center text-sm font-semibold text-(--fp-tx-789088)">{t("Loading…")}</td></tr>}
            {!loading && !filteredRows.length && <tr><td colSpan={columns.length} className="py-12 text-center text-sm font-semibold text-(--fp-tx-789088)">{t("Nothing found for the selected filters.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-2 border-t border-(--fp-ln-edf2ef) px-4 py-2 text-xs text-(--fp-tx-52736a)">
        <span role="status">{t("Showing {from}–{to} of {total}", { from: visibleCount ? 1 : 0, to: visibleCount, total: filteredRows.length })}</span>
        {hasMore && (
          <button type="button" onClick={showMore} className="min-h-7 rounded-lg border border-(--fp-ln-dce8e3) px-2.5 font-semibold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-edf7f4)">
            {t("Load more")}
          </button>
        )}
      </div>
    </section>
  );
}

// ---------- report builder ----------
const REPORTS = [
  { key: "executive", label: "Summary", description: "Main numbers compared with before" },
  { key: "clients", label: "Income by customer", description: "Shipments, weight, income and balance due per customer" },
  { key: "corridors", label: "Route report", description: "Shipments, income, weight and on-time per route" },
  { key: "vehicles", label: "Truck report", description: "Loads, income, cost, profit and busy days per truck" },
  { key: "drivers", label: "Driver report", description: "Loads, income, on-time %, safety and accidents" },
  { key: "expenses", label: "Expenses by type", description: "Share of each expense type" },
] as const;
type ReportKey = (typeof REPORTS)[number]["key"];

function buildReport(key: ReportKey, data: Analytics, t: Translate): { headers: string[]; rows: (string | number | null)[][] } {
  const k = data.kpis, p = data.previous;
  switch (key) {
    case "executive": {
      const line = (label: string, a: number | null, b: number | null, money = false) => [label, money ? Math.round(a ?? 0) : a, money ? Math.round(b ?? 0) : b, change(a, b) === null ? "" : `${change(a, b)}%`];
      return {
        headers: [t("Item"), t("This period"), t("Period before"), t("Change")],
        rows: [
          line(t("Income (PKR)"), k.revenue, p.revenue, true), line(t("Expenses (PKR)"), k.expenses, p.expenses, true), line(t("Profit (PKR)"), k.profit, p.profit, true),
          line(t("Profit %"), k.margin, p.margin), line(t("Shipments"), k.shipments, p.shipments), line(t("Delivered"), k.delivered, p.delivered), line(t("Loads"), k.loads, p.loads),
          line(t("On-time delivery %"), k.on_time_rate, p.on_time_rate), line(t("Weight delivered (tons)"), k.tonnage, p.tonnage), line(t("Average income per delivery (PKR)"), k.avg_freight, p.avg_freight, true),
          line(t("Cost per load (PKR)"), k.cost_per_load, p.cost_per_load, true),
          ["", "", "", ""], [t("Period"), t("Income (PKR)"), t("Expenses (PKR)"), t("Shipments")],
          ...data.series.map((r) => [bucketLabel(r.bucket, data.range.granularity, t), Math.round(r.revenue), Math.round(r.expenses), r.shipments]),
        ],
      };
    }
    case "clients": return { headers: [t("Code"), t("Client"), t("Booked"), t("Delivered (tons)"), t("Income (PKR)"), t("Balance due today (PKR)"), t("Credit limit (PKR)")], rows: data.clients.map((r) => [r.code, r.name, r.shipments, num(r.tonnage, 1), Math.round(r.revenue), Math.round(r.outstanding), Math.round(r.credit_limit)]) };
    case "corridors": return { headers: [t("From"), t("To"), t("Booked"), t("Delivered"), t("Income (PKR)"), t("Average weight (tons)"), t("On-time %")], rows: data.corridors.map((r) => [r.origin_city, r.destination_city, r.shipments, r.delivered, Math.round(r.revenue), r.avg_weight, r.on_time_rate]) };
    case "vehicles": return { headers: [t("Vehicle no."), t("Brand / model"), t("Type"), t("Capacity (t)"), t("Loads"), t("Income (PKR)"), t("Expenses (PKR)"), t("Profit (PKR)"), t("Active days"), t("Busy days %")], rows: data.vehicles.map((r) => [r.registration_number, `${r.make} ${r.model}`, r.vehicle_type, r.capacity_tons, r.loads, Math.round(r.revenue), Math.round(r.expenses), Math.round(r.profit), r.active_days, r.utilization]) };
    case "drivers": return { headers: [t("Code"), t("Driver"), t("Status"), t("Loads"), t("Shipments"), t("Income (PKR)"), t("On-time %"), t("Safety score"), t("Accidents")], rows: data.drivers.map((r) => [r.employee_code, r.name, t(codeLabel("driver", r.status)), r.loads, r.shipments, Math.round(r.revenue), r.on_time_rate, r.safety_score, r.incidents]) };
    case "expenses": {
      const total = data.expense_breakdown.reduce((sum, e) => sum + Number(e.amount), 0);
      return { headers: [t("Category"), t("Entries"), t("Amount (PKR)"), t("Share %")], rows: [...data.expense_breakdown.map((e) => [t(expenseLabel(e.category)), e.count, Math.round(Number(e.amount)), total ? num((Number(e.amount) / total) * 100, 1) : 0]), [t("Total"), data.expense_breakdown.reduce((s, e) => s + e.count, 0), Math.round(total), 100]] };
    }
  }
}

function ReportDialog({ open, onOpenChange, data, summary }: { open: boolean; onOpenChange: (open: boolean) => void; data: Analytics; summary: string }) {
  const [type, setType] = useState<ReportKey>("executive");
  const [format, setFormat] = useState<"csv" | "pdf">("csv");
  const meta = REPORTS.find((r) => r.key === type)!;
  const { t, locale, dir } = useLanguage();

  function generate() {
    const { headers, rows } = buildReport(type, data, t);
    if (!rows.length) { toast.error(t("Nothing to report for the selected filters")); return; }
    const fileBase = `fleetpulse-${type}-${data.range.from}-to-${data.range.to}`;
    const title = t(meta.label);
    if (format === "csv") {
      downloadCsv(`${fileBase}.csv`, toCsv(headers, rows));
      toast.success(t("{report} downloaded", { report: title }), { description: t("{count} rows · CSV", { count: rows.length }) });
    } else {
      const win = window.open("", "_blank", "width=1000,height=760");
      if (!win) { toast.error(t("Pop-up blocked"), { description: t("Allow pop-ups for this site to print the report.") }); return; }
      const body = rows.map((row) => `<tr>${row.map((cell, i) => `<td class="${i && typeof cell === "number" ? "n" : ""}">${escapeHtml(typeof cell === "number" ? cell.toLocaleString("en-PK") : cell)}</td>`).join("")}</tr>`).join("");
      win.document.write(`<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8"><title>${escapeHtml(title)} · FleetPulse</title>
<style>body{font-family:Segoe UI,Arial,sans-serif;color:#153d34;margin:32px}html[lang=ur] body{font-family:"Noto Nastaliq Urdu",Segoe UI,Arial,sans-serif;line-height:1.9}h1{margin:0;font-size:22px}p{color:#5f7d74;font-size:12px;margin:6px 0 18px}
table{width:100%;border-collapse:collapse;font-size:12px}th{background:#0f5448;color:#fff;text-align:start;padding:8px}td{padding:7px 8px;border-bottom:1px solid #e3ece8}td.n{text-align:end}
tr:nth-child(even) td{background:#f7faf9}.foot{margin-top:18px;font-size:11px;color:#8ba099}@media print{body{margin:12mm}}</style></head>
<body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(summary)} · ${escapeHtml(t("compared with {from} → {to}", { from: data.range.previous.from, to: data.range.previous.to }))}</p>
<table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
<p class="foot">${escapeHtml(t("Generated by FleetPulse TMS on {date}", { date: new Date().toLocaleString("en-PK") }))}</p>
<script>window.onload=function(){window.focus();window.print();}</script></body></html>`);
      win.document.close();
      toast.success(t("{report} ready to print", { report: title }), { description: t("Choose “Save as PDF” in the print dialog to keep a file.") });
    }
    onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-surface shadow-2xl outline-none">
          <div className="flex items-start justify-between bg-(--fp-bg-0f5448) px-6 py-5 text-white">
            <div><Dialog.Title className="text-xl font-bold tracking-tight">{t("Make report")}</Dialog.Title><Dialog.Description className="mt-1 text-sm text-fixed-emerald-100/80">{t("Uses the period and filters currently applied.")}</Dialog.Description></div>
            <Dialog.Close aria-label={t("Close")} className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close>
          </div>
          <div className="space-y-5 p-6">
            <p className="rounded-xl bg-(--fp-bg-f7faf9) px-3 py-2 text-xs font-semibold text-(--fp-tx-54736b)">{summary}</p>
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-(--fp-tx-23463e)">{t("Report type")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {REPORTS.map((r) => (
                  <label key={r.key} className={cn("cursor-pointer rounded-xl border p-3 transition", type === r.key ? "border-(--fp-ln-0f5448) bg-(--fp-bg-edf7f4)" : "border-(--fp-ln-dce8e3) hover:bg-(--fp-bg-f7faf9)")}>
                    <input type="radio" name="report" value={r.key} checked={type === r.key} onChange={() => setType(r.key)} className="sr-only" />
                    <span className="flex items-center gap-2 text-sm font-semibold text-(--fp-tx-153d34)">{type === r.key ? <Check size={14} className="text-(--fp-tx-0f5448)" /> : <FileText size={14} className="text-(--fp-tx-8ba099)" />}{t(r.label)}</span>
                    <span className="mt-1 block text-[11px] text-(--fp-tx-789088)">{t(r.description)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-(--fp-tx-23463e)">{t("Format")}</legend>
              <div className="flex gap-2">
                {([["csv", "CSV (Excel)", Download], ["pdf", "Print / Save as PDF", Printer]] as const).map(([value, label, Icon]) => (
                  <label key={value} className={cn("flex flex-1 cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold transition", format === value ? "border-(--fp-ln-0f5448) bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)" : "border-(--fp-ln-dce8e3) text-(--fp-tx-54736b) hover:bg-(--fp-bg-f7faf9)")}>
                    <input type="radio" name="format" value={value} checked={format === value} onChange={() => setFormat(value)} className="sr-only" /><Icon size={16} />{t(label)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 border-t border-(--fp-ln-edf2ef) pt-4">
              <Dialog.Close asChild><button type="button" className="h-11 rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d)">{t("Cancel")}</button></Dialog.Close>
              <button onClick={generate} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239)">{format === "csv" ? <Download size={16} /> : <Printer size={16} />}{format === "csv" ? t("Download") : t("Print")}</button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
