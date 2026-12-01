"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import {
  ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, Check, Clock3, Download, FileText,
  Layers, Package, Printer, RefreshCw, RotateCcw, Sparkles, TrendingUp, Truck, Wallet, X,
} from "lucide-react";
import {
  Area, AreaChart, Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart,
} from "recharts";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Pagination, paginate } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { PageLoader } from "@/components/ui/app-loader";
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
type SeriesRow = { bucket: string; revenue: number; expenses: number; profit: number; shipments: number; delivered: number };
type Corridor = { origin_city: string; destination_city: string; shipments: number; revenue: number; avg_weight: number; on_time_rate: number | null };
type ClientRow = { id: string; code: string; name: string; outstanding: number; credit_limit: number; shipments: number; revenue: number; tonnage: number };
type VehicleRow = { id: string; registration_number: string; make: string; model: string; vehicle_type: string; capacity_tons: number; status: string; revenue: number; shipments: number; loads: number; expenses: number; profit: number; active_days: number; utilization: number };
type DriverRow = { id: string; name: string; employee_code: string; safety_score: number; status: string; loads: number; shipments: number; revenue: number; on_time_rate: number | null; incidents: number };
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
const localIso = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const todayIso = () => localIso(new Date());
const shift = (iso: string, days: number) => localIso(new Date(new Date(`${iso}T12:00:00`).getTime() + days * DAY));
const pkr = (value: number, compact = true) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", notation: compact && Math.abs(value) >= 100_000 ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(Number(value ?? 0));
const num = (value: number, digits = 0) => Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: digits });
const pct = (value: number | null | undefined) => value === null || value === undefined ? "—" : `${num(value, 1)}%`;
const pretty = (text: string) => text.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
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
const palette = ["#0f5448", "#ef6c3b", "#0ea5e9", "#eab308", "#6366f1", "#8b5cf6", "#94a3b8"];

const PRESETS = [
  { key: "7d", label: "7 days", granularity: "day" as Granularity },
  { key: "30d", label: "30 days", granularity: "day" as Granularity },
  { key: "90d", label: "90 days", granularity: "week" as Granularity },
  { key: "12m", label: "12 months", granularity: "month" as Granularity },
  { key: "ytd", label: "This year", granularity: "month" as Granularity },
  { key: "all", label: "All (2 years)", granularity: "month" as Granularity },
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
  const [preset, setPreset] = useState<PresetKey>("12m");
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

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
  function choosePreset(key: PresetKey) {
    const item = PRESETS.find((p) => p.key === key);
    setPreset(key);
    set({ ...presetRange(key, data?.data_range.min ?? null), ...(item ? { granularity: item.granularity } : {}) });
  }
  function reset() { setPreset("12m"); setFilters(defaultFilters()); }
  const activeFilters = [filters.client_id, filters.vehicle_type, filters.origin, filters.destination].filter(Boolean).length;

  const k = data?.kpis; const p = data?.previous;
  const series = useMemo(() => (data?.series ?? []).map((row) => ({ ...row, label: bucketLabel(row.bucket, data!.range.granularity, t) })), [data, t]);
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
      data.series.map((row) => [bucketLabel(row.bucket, data.range.granularity, t), row.revenue, row.expenses, row.profit, row.shipments, row.delivered]),
    ));
    toast.success(t("Trend exported"), { description: t("{count} rows downloaded as CSV", { count: data.series.length }) });
  }

  if (!ready) return <PageLoader message={t("Loading reports")} />;
  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#e8f5f1] text-[#0f5448]"><BarChart3 size={21} /></span>
          <div>
            <h2 className="text-2xl font-black tracking-[-.035em] text-[#102d27]">{t("Business reports")}</h2>
            <p className="mt-1 text-sm text-[#789088]">{t("Income, costs, trucks and drivers.")}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={load} aria-label={t("Refresh")} className="grid size-11 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#54736b]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
          <button onClick={exportSeries} disabled={!data} className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#dce8e3] bg-white px-4 text-sm font-bold text-[#45665d] disabled:opacity-50"><Download size={16} />{t("Export")}</button>
          <button onClick={() => setReportOpen(true)} disabled={!data} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(239,108,59,.25)] transition hover:bg-[#db5729] disabled:opacity-50"><Sparkles size={16} />{t("Make report")}</button>
        </div>
      </div>

      {/* filters */}
      <section className="rounded-[22px] border border-[#dce8e3] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#edf2ef] p-4">
          <span className="me-1 text-[11px] font-black uppercase tracking-[.12em] text-[#8ba099]">{t("Period")}</span>
          {PRESETS.map((item) => (
            <button key={item.key} onClick={() => choosePreset(item.key)} className={cn("min-h-9 rounded-xl px-3 text-xs font-bold transition", preset === item.key ? "bg-[#0f5448] text-white shadow-lg shadow-emerald-950/15" : "bg-[#f2f7f5] text-[#54736b] hover:bg-[#e8f1ee]")}>{t(item.label)}</button>
          ))}
          <div className="flex items-center gap-1.5">
            <label className="flex h-9 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-2 text-xs font-bold text-[#31584f]"><CalendarDays size={14} />
              <input type="date" aria-label={t("From date")} value={filters.from} max={filters.to} onChange={(e) => { if (e.target.value) { setPreset("custom"); set({ from: e.target.value }); } }} className="bg-transparent outline-none" />
            </label>
            <span className="text-[#9ab0a9]">—</span>
            <label className="flex h-9 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-2 text-xs font-bold text-[#31584f]"><CalendarDays size={14} />
              <input type="date" aria-label={t("To date")} value={filters.to} min={filters.from} max={todayIso()} onChange={(e) => { if (e.target.value) { setPreset("custom"); set({ to: e.target.value }); } }} className="bg-transparent outline-none" />
            </label>
          </div>
          <div className="ms-auto flex rounded-lg bg-[#f1f6f4] p-1">
            {(["day", "week", "month"] as const).map((g) => (
              <button key={g} onClick={() => set({ granularity: g })} className={cn("rounded-md px-3 py-1.5 text-xs font-extrabold capitalize", filters.granularity === g ? "bg-[#ef6c3b] text-white shadow" : "text-[#698078]")}>{t(g)}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <span className="me-1 text-[11px] font-black uppercase tracking-[.12em] text-[#8ba099]">{t("Filters")}</span>
          <FilterSelect label={t("All clients")} value={filters.client_id} onChange={(client_id) => set({ client_id })} options={(data?.options.clients ?? []).map((c) => ({ value: c.id, label: c.name }))} />
          <FilterSelect label={t("All truck types")} value={filters.vehicle_type} onChange={(vehicle_type) => set({ vehicle_type })} options={(data?.options.vehicle_types ?? []).map((v) => ({ value: v, label: v }))} />
          <FilterSelect label={t("All from-cities")} value={filters.origin} onChange={(origin) => set({ origin })} options={(data?.options.origins ?? []).map((v) => ({ value: v, label: t("From {city}", { city: v }) }))} />
          <FilterSelect label={t("All to-cities")} value={filters.destination} onChange={(destination) => set({ destination })} options={(data?.options.destinations ?? []).map((v) => ({ value: v, label: t("To {city}", { city: v }) }))} />
          <button onClick={reset} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[#df5d2d] hover:bg-orange-50"><RotateCcw size={13} />{t("Reset")}{activeFilters ? ` (${activeFilters})` : ""}</button>
          {data && <span className="ms-auto hidden text-xs font-medium text-[#8ba099] lg:block">{t("Compared with {from} → {to} ({days} days)", { from: data.range.previous.from, to: data.range.previous.to, days: data.range.days })}</span>}
        </div>
      </section>

      {/* KPIs */}
      <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4 transition-opacity", loading && data && "opacity-60")}>
        <Kpi featured label={t("Transport income")} value={k ? pkr(k.revenue) : "—"} delta={k && p ? change(k.revenue, p.revenue) : null} note={k ? t("{shipments} shipments · {tons} t moved", { shipments: num(k.shipments), tons: num(k.tonnage) }) : ""} icon={TrendingUp} />
        <Kpi label={t("Expenses")} value={k ? pkr(k.expenses) : "—"} delta={k && p ? change(k.expenses, p.expenses) : null} lowerIsBetter note={k ? t("{amount} average cost per load", { amount: pkr(k.cost_per_load) }) : ""} icon={Wallet} />
        <Kpi label={t("Profit")} value={k ? pkr(k.profit) : "—"} delta={k && p ? change(k.profit, p.profit) : null} note={k ? t("Profit {margin} of income (before: {before})", { margin: pct(k.margin), before: pct(p?.margin) }) : ""} icon={BarChart3} />
        <Kpi label={t("On-time delivery")} value={k ? pct(k.on_time_rate) : "—"} delta={k && p ? change(k.on_time_rate, p.on_time_rate) : null} note={k ? t("{delivered} delivered · {loads} loads", { delivered: num(k.delivered), loads: num(k.loads) }) : ""} icon={Clock3} />
      </div>

      {/* charts */}
      <div className="grid gap-5 xl:grid-cols-[1.55fr_.85fr]">
        <Panel title={t("Income, expenses & profit")} subtitle={t("Per {period} · {summary}", { period: t(filters.granularity), summary: filterSummary })}>
          <ChartBox empty={!series.some((r) => r.revenue || r.expenses)} loading={loading && !data}>
            <ResponsiveContainer>
              <ComposedChart data={series}>
                <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9efec" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={16} tick={{ fill: "#87a098", fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} width={56} tick={{ fill: "#87a098", fontSize: 10 }} tickFormatter={(v) => pkr(v).replace("PKR", "").trim()} />
                <Tooltip content={<MoneyTooltip />} cursor={{ fill: "#f4f8f6" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name={t("Income")} fill="#0f5448" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expenses" name={t("Expenses")} fill="#ef6c3b" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Line dataKey="profit" name={t("Profit")} stroke="#0ea5e9" strokeWidth={2.5} dot={false} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartBox>
        </Panel>
        <Panel title={t("Expenses by type")} subtitle={t("Share of each expense type")}>
          <ChartBox empty={!data?.expense_breakdown.length} loading={loading && !data} height="h-[220px]">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={(data?.expense_breakdown ?? []).map((e) => ({ ...e, amount: Number(e.amount) }))} dataKey="amount" nameKey="category" innerRadius="58%" outerRadius="88%" paddingAngle={2}>
                  {(data?.expense_breakdown ?? []).map((e, i) => <Cell key={e.category} fill={palette[i % palette.length]} />)}
                </Pie>
                <Tooltip formatter={(value, name) => [pkr(Number(value), false), t(pretty(String(name)))]} />
              </PieChart>
            </ResponsiveContainer>
          </ChartBox>
          <ul className="mt-3 space-y-2">
            {(data?.expense_breakdown ?? []).map((e, i) => {
              const total = data!.expense_breakdown.reduce((sum, x) => sum + Number(x.amount), 0);
              const share = total ? (Number(e.amount) / total) * 100 : 0;
              return <li key={e.category} className="text-xs">
                <div className="flex justify-between font-bold text-[#46675e]"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: palette[i % palette.length] }} />{t(pretty(e.category))} <span className="font-medium text-[#8ba099]">· {e.count}</span></span><span>{pkr(Number(e.amount))} · {num(share, 1)}%</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-[#edf3f1]"><div className="h-full rounded-full" style={{ width: `${share}%`, background: palette[i % palette.length] }} /></div>
              </li>;
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={t("Number of shipments")} subtitle={t("Booked vs delivered per {period}", { period: t(filters.granularity) })}>
          <ChartBox empty={!series.some((r) => r.shipments)} loading={loading && !data} height="h-[260px]">
            <ResponsiveContainer>
              <AreaChart data={series}>
                <defs><linearGradient id="shipFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0f5448" stopOpacity={0.35} /><stop offset="100%" stopColor="#0f5448" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9efec" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={16} tick={{ fill: "#87a098", fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} width={36} allowDecimals={false} tick={{ fill: "#87a098", fontSize: 10 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area dataKey="shipments" name={t("Booked")} stroke="#0f5448" strokeWidth={2} fill="url(#shipFill)" type="monotone" />
                <Line dataKey="delivered" name={t("Delivered")} stroke="#ef6c3b" strokeWidth={2} dot={false} type="monotone" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartBox>
        </Panel>
        <Panel title={t("Top routes")} subtitle={t("Income by route (from → to)")}>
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
        title={t("Income by customer")} subtitle={t("Biggest customers and what they owe")} icon={Layers}
        rows={data?.clients ?? []} loading={loading && !data}
        columns={[
          { label: t("Client"), render: (r) => <><p className="font-black text-[#153d34]">{r.name}</p><p className="text-xs text-[#89a099]">{r.code}</p></> },
          { label: t("Shipments"), align: "right", render: (r) => num(r.shipments) },
          { label: t("Weight (tons)"), align: "right", render: (r) => `${num(r.tonnage)} t` },
          { label: t("Income"), align: "right", render: (r) => <b className="text-[#153d34]">{pkr(r.revenue)}</b> },
          { label: t("Share"), render: (r) => { const total = data!.kpis.revenue || 1; return <Meter value={(Number(r.revenue) / total) * 100} />; } },
          { label: t("Balance due"), align: "right", render: (r) => <span className={Number(r.outstanding) > Number(r.credit_limit) * 0.5 ? "font-bold text-[#df5d2d]" : ""}>{pkr(r.outstanding)}</span> },
        ]}
      />
      <PagedTable<VehicleRow>
        title={t("Truck report")} subtitle={t("Income, cost and busy days (days on trip out of all days)")} icon={Truck}
        rows={data?.vehicles ?? []} loading={loading && !data}
        columns={[
          { label: t("Vehicle"), render: (r) => <><p className="font-black text-[#153d34]">{r.registration_number}</p><p className="text-xs text-[#89a099]">{r.make} {r.model} · {r.vehicle_type}</p></> },
          { label: t("Loads"), align: "right", render: (r) => num(r.loads) },
          { label: t("Income"), align: "right", render: (r) => pkr(r.revenue) },
          { label: t("Expenses"), align: "right", render: (r) => pkr(r.expenses) },
          { label: t("Profit"), align: "right", render: (r) => <b className={r.profit < 0 ? "text-rose-600" : "text-[#153d34]"}>{pkr(r.profit)}</b> },
          { label: t("Busy days %"), render: (r) => <Meter value={r.utilization} /> },
        ]}
      />
      <PagedTable<DriverRow>
        title={t("Driver report")} subtitle={t("Trips, on-time, safety and accidents in the period")} icon={Package}
        rows={data?.drivers ?? []} loading={loading && !data}
        columns={[
          { label: t("Driver"), render: (r) => <><p className="font-black text-[#153d34]">{r.name}</p><p className="text-xs text-[#89a099]">{r.employee_code} · {t(codeLabel("driver", r.status))}</p></> },
          { label: t("Loads"), align: "right", render: (r) => num(r.loads) },
          { label: t("Income"), align: "right", render: (r) => pkr(r.revenue) },
          { label: t("On-time"), render: (r) => r.on_time_rate === null ? <span className="text-xs text-[#8ba099]">{t("No deliveries")}</span> : <Meter value={Number(r.on_time_rate)} warnBelow={75} /> },
          { label: t("Safety score"), render: (r) => <Meter value={Number(r.safety_score)} warnBelow={85} /> },
          { label: t("Accidents"), align: "right", render: (r) => <span className={r.incidents ? "font-bold text-[#df5d2d]" : "text-[#8ba099]"}>{r.incidents}</span> },
        ]}
      />

      {data && <ReportDialog open={reportOpen} onOpenChange={setReportOpen} data={data} summary={filterSummary} />}
    </div>
  );
}

// ---------- pieces ----------
function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <CustomSelect variant="compact" aria-label={label} value={value} onValueChange={onChange} options={[{ value: "", label }, ...options]} className={cn("h-9 max-w-[210px]", value && "border-[#0f5448] bg-[#edf7f4] text-[#0f5448]")} />
  );
}

function Kpi({ label, value, delta, note, icon: Icon, featured = false, lowerIsBetter = false }: { label: string; value: string; delta: number | null; note: string; icon: typeof Truck; featured?: boolean; lowerIsBetter?: boolean }) {
  const t = useT();
  const good = delta === null ? true : lowerIsBetter ? delta <= 0 : delta >= 0;
  return (
    <motion.article initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={cn("relative overflow-hidden rounded-[22px] border p-5 shadow-[0_10px_35px_rgba(17,70,59,.06)]", featured ? "border-[#ef7040] bg-gradient-to-br from-[#ff8151] to-[#e95b28] text-white" : "border-[#dfe8e4] bg-white text-[#10211d]")}>
      <div className="flex items-start justify-between">
        <span className={cn("grid size-10 place-items-center rounded-xl", featured ? "bg-white/20" : "bg-[#edf7f4] text-[#0f5448]")}><Icon size={20} /></span>
        {delta !== null && (
          <span title={t("compared with before")} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-extrabold", featured ? "bg-white/20 text-white" : good ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
            {delta >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{delta > 0 ? "+" : ""}{num(delta, 1)}%
          </span>
        )}
      </div>
      <p className={cn("mt-5 text-[13px] font-bold", featured ? "text-orange-50" : "text-[#698078]")}>{label}</p>
      <p className="mt-1 text-[28px] font-black tracking-[-.045em]">{value}</p>
      <p className={cn("mt-2 text-xs", featured ? "text-orange-50/85" : "text-[#91a29d]")}>{note}</p>
    </motion.article>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[20px] border border-[#dfe8e4] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]">
      <div className="border-b border-[#edf2ef] px-5 py-4"><h3 className="text-base font-black tracking-tight text-[#153d34]">{title}</h3>{subtitle && <p className="mt-1 truncate text-xs text-[#789088]">{subtitle}</p>}</div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function ChartBox({ children, empty, loading, height = "h-[320px]" }: { children: React.ReactNode; empty: boolean; loading: boolean; height?: string }) {
  const t = useT();
  if (loading) return <div className={cn(height, "animate-pulse rounded-xl bg-[#f1f6f4]")} />;
  if (empty) return <div className={cn(height, "grid place-items-center rounded-xl border border-dashed border-[#cfdcd7] text-xs font-semibold text-[#8ba099]")}>{t("No data for the selected period and filters")}</div>;
  // Charts always draw left-to-right, also in Urdu.
  return <div dir="ltr" className={cn("keep-ltr", height)}>{children}</div>;
}

function MoneyTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number; name: string; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-[#dfe8e4] bg-white/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 font-extrabold text-[#123f36]">{label}</p>
      {payload.map((item) => <p key={item.name} className="mt-1 font-semibold" style={{ color: item.color }}>{item.name}: {pkr(item.value, false)}</p>)}
    </div>
  );
}

function Meter({ value, warnBelow }: { value: number; warnBelow?: number }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const warn = warnBelow !== undefined && v < warnBelow;
  return (
    <div className="flex min-w-[120px] items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#edf3f1]"><div className={cn("h-full rounded-full", warn ? "bg-[#ef6c3b]" : "bg-gradient-to-r from-[#0f5448] to-[#3ca58d]")} style={{ width: `${v}%` }} /></div>
      <span className={cn("w-11 text-end text-xs font-black", warn ? "text-[#df5d2d]" : "text-[#54736b]")}>{num(v, 1)}%</span>
    </div>
  );
}

type Column<T> = { label: string; align?: "right"; render: (row: T) => React.ReactNode };
function PagedTable<T extends { id: string }>({ title, subtitle, icon: Icon, rows, columns, loading }: { title: string; subtitle: string; icon: typeof Truck; rows: T[]; columns: Column<T>[]; loading: boolean }) {
  const t = useT();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages); // new filters can shrink the list
  return (
    <section className="overflow-hidden rounded-[20px] border border-[#dfe8e4] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]">
      <div className="flex items-center gap-3 border-b border-[#edf2ef] px-5 py-4">
        <span className="grid size-9 place-items-center rounded-xl bg-[#edf7f4] text-[#0f5448]"><Icon size={17} /></span>
        <div><h3 className="text-base font-black tracking-tight text-[#153d34]">{title}</h3><p className="mt-0.5 text-xs text-[#789088]">{subtitle}</p></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-start">
          <thead><tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">{columns.map((c) => <th key={c.label} className={cn("px-5 py-3", c.align === "right" && "text-end")}>{c.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-[#edf2ef] text-[13px] text-[#46675e]">
            {paginate(rows, current, pageSize).map((row) => <tr key={row.id} className="hover:bg-[#f8fbfa]">{columns.map((c) => <td key={c.label} className={cn("px-5 py-3.5", c.align === "right" && "text-end")}>{c.render(row)}</td>)}</tr>)}
            {loading && <tr><td colSpan={columns.length} className="py-12 text-center text-sm font-semibold text-[#789088]">{t("Loading…")}</td></tr>}
            {!loading && !rows.length && <tr><td colSpan={columns.length} className="py-12 text-center text-sm font-semibold text-[#789088]">{t("Nothing found for the selected filters.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={current} pageSize={pageSize} total={rows.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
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
          line(t("On-time delivery %"), k.on_time_rate, p.on_time_rate), line(t("Weight (tons)"), k.tonnage, p.tonnage), line(t("Average transport charges per shipment (PKR)"), k.avg_freight, p.avg_freight, true),
          line(t("Cost per load (PKR)"), k.cost_per_load, p.cost_per_load, true),
          ["", "", "", ""], [t("Period"), t("Income (PKR)"), t("Expenses (PKR)"), t("Shipments")],
          ...data.series.map((r) => [bucketLabel(r.bucket, data.range.granularity, t), Math.round(r.revenue), Math.round(r.expenses), r.shipments]),
        ],
      };
    }
    case "clients": return { headers: [t("Code"), t("Client"), t("Shipments"), t("Weight (tons)"), t("Income (PKR)"), t("Balance due (PKR)"), t("Credit limit (PKR)")], rows: data.clients.map((r) => [r.code, r.name, r.shipments, num(r.tonnage, 1), Math.round(r.revenue), Math.round(r.outstanding), Math.round(r.credit_limit)]) };
    case "corridors": return { headers: [t("From"), t("To"), t("Shipments"), t("Income (PKR)"), t("Average weight (tons)"), t("On-time %")], rows: data.corridors.map((r) => [r.origin_city, r.destination_city, r.shipments, Math.round(r.revenue), r.avg_weight, r.on_time_rate]) };
    case "vehicles": return { headers: [t("Vehicle no."), t("Brand / model"), t("Type"), t("Capacity (t)"), t("Loads"), t("Income (PKR)"), t("Expenses (PKR)"), t("Profit (PKR)"), t("Active days"), t("Busy days %")], rows: data.vehicles.map((r) => [r.registration_number, `${r.make} ${r.model}`, r.vehicle_type, r.capacity_tons, r.loads, Math.round(r.revenue), Math.round(r.expenses), Math.round(r.profit), r.active_days, r.utilization]) };
    case "drivers": return { headers: [t("Code"), t("Driver"), t("Status"), t("Loads"), t("Shipments"), t("Income (PKR)"), t("On-time %"), t("Safety score"), t("Accidents")], rows: data.drivers.map((r) => [r.employee_code, r.name, t(codeLabel("driver", r.status)), r.loads, r.shipments, Math.round(r.revenue), r.on_time_rate, r.safety_score, r.incidents]) };
    case "expenses": {
      const total = data.expense_breakdown.reduce((sum, e) => sum + Number(e.amount), 0);
      return { headers: [t("Category"), t("Entries"), t("Amount (PKR)"), t("Share %")], rows: [...data.expense_breakdown.map((e) => [t(pretty(e.category)), e.count, Math.round(Number(e.amount)), total ? num((Number(e.amount) / total) * 100, 1) : 0]), [t("Total"), data.expense_breakdown.reduce((s, e) => s + e.count, 0), Math.round(total), 100]] };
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
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-white shadow-2xl outline-none">
          <div className="flex items-start justify-between bg-gradient-to-r from-[#0d4d42] to-[#17675a] px-6 py-5 text-white">
            <div><Dialog.Title className="text-xl font-black tracking-tight">{t("Make report")}</Dialog.Title><Dialog.Description className="mt-1 text-sm text-emerald-100/80">{t("Uses the period and filters currently applied.")}</Dialog.Description></div>
            <Dialog.Close aria-label={t("Close")} className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close>
          </div>
          <div className="space-y-5 p-6">
            <p className="rounded-xl bg-[#f7faf9] px-3 py-2 text-xs font-semibold text-[#54736b]">{summary}</p>
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-[#23463e]">{t("Report type")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {REPORTS.map((r) => (
                  <label key={r.key} className={cn("cursor-pointer rounded-xl border p-3 transition", type === r.key ? "border-[#0f5448] bg-[#edf7f4]" : "border-[#dce8e3] hover:bg-[#f7faf9]")}>
                    <input type="radio" name="report" value={r.key} checked={type === r.key} onChange={() => setType(r.key)} className="sr-only" />
                    <span className="flex items-center gap-2 text-sm font-black text-[#153d34]">{type === r.key ? <Check size={14} className="text-[#0f5448]" /> : <FileText size={14} className="text-[#8ba099]" />}{t(r.label)}</span>
                    <span className="mt-1 block text-[11px] text-[#789088]">{t(r.description)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-[#23463e]">{t("Format")}</legend>
              <div className="flex gap-2">
                {([["csv", "CSV (Excel)", Download], ["pdf", "Print / Save as PDF", Printer]] as const).map(([value, label, Icon]) => (
                  <label key={value} className={cn("flex flex-1 cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold transition", format === value ? "border-[#0f5448] bg-[#edf7f4] text-[#0f5448]" : "border-[#dce8e3] text-[#54736b] hover:bg-[#f7faf9]")}>
                    <input type="radio" name="format" value={value} checked={format === value} onChange={() => setFormat(value)} className="sr-only" /><Icon size={16} />{t(label)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-4">
              <Dialog.Close asChild><button type="button" className="h-11 rounded-xl border border-[#dce8e3] px-4 text-sm font-bold text-[#45665d]">{t("Cancel")}</button></Dialog.Close>
              <button onClick={generate} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-5 text-sm font-black text-white transition hover:bg-[#db5729]">{format === "csv" ? <Download size={16} /> : <Printer size={16} />}{format === "csv" ? t("Download") : t("Print")}</button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
