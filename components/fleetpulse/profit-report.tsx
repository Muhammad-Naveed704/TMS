"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { AlertTriangle, ArrowUpRight, Download, Info, MapPin, Percent, ReceiptText, RefreshCw, TrendingDown, TrendingUp, Truck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput } from "@/components/ui/floating-input";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { label } from "@/lib/labels";
import { tr } from "@/lib/i18n";
import { readUrlParam, useUrlSync } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Group = "trip" | "vehicle" | "route" | "client";
type Preset = "month" | "last_month" | "quarter" | "year" | "custom";
type ProfitRow = {
  id: string; name: string; detail: string | null; truck: string | null; driver: string | null;
  origin_city: string | null; destination_city: string | null; status: string | null; date: string | null;
  trips: number | null; shipments: number; kiraya: number; expenses: number; profit: number; margin: number;
};
type ProfitReport = {
  range: { from: string; to: string; group: Group };
  summary: {
    kiraya: number; expenses: number; profit: number; margin: number; other_expenses: number; other_count: number; rows: number;
    open_trips: number; open_kiraya: number; no_expense_rows: number;
  };
  rows: ProfitRow[];
  truncated: boolean;
};

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value);
const percent = (value: number) => `${value.toLocaleString("en-PK", { maximumFractionDigits: 1 })}%`;
const shortDate = (value: string | null) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" }).format(new Date(value)) : "—";
const profitTone = (value: number) => value < 0 ? "text-rose-600" : "text-slate-900";
const route = (row: ProfitRow) => row.origin_city && row.destination_city ? `${row.origin_city} → ${row.destination_city}` : "—";
/** A trip that is not finished yet: its costs are not all in, so its profit is not final. */
const isOpen = (row: ProfitRow) => row.status === "planned" || row.status === "in_transit";
/** A finished row that earned kiraya but has no expense entered: its 100% margin is not real. */
const noExpenses = (row: ProfitRow) => !isOpen(row) && row.kiraya > 0 && row.expenses === 0;

const STATUS_UI: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  in_transit: "bg-sky-50 text-sky-700 ring-sky-200",
  planned: "bg-indigo-50 text-indigo-700 ring-indigo-200",
};

// Dates are Pakistan calendar days (YYYY-MM-DD), the same days the server counts.
const karachiDate = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const pad = (value: number) => String(value).padStart(2, "0");
function presetRange(preset: Exclude<Preset, "custom">): { from: string; to: string } {
  const today = karachiDate(new Date());
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7)); // 1-12
  const first = (y: number, m: number) => { const d = new Date(Date.UTC(y, m - 1, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`; };
  switch (preset) {
    case "last_month": {
      const end = new Date(Date.UTC(year, month - 1, 0));
      return { from: first(year, month - 1), to: `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}` };
    }
    case "quarter": return { from: first(year, month - 2), to: today };
    case "year": return { from: `${year}-01-01`, to: today };
    default: return { from: first(year, month), to: today };
  }
}

const PRESETS: { value: Preset; label: string }[] = [
  { value: "month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "quarter", label: "Last 3 months" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom dates" },
];
const GROUPS: { value: Group; label: string; icon: typeof Truck }[] = [
  { value: "trip", label: "Trip", icon: ArrowUpRight },
  { value: "vehicle", label: "Truck", icon: Truck },
  { value: "route", label: "Route", icon: MapPin },
  { value: "client", label: "Customer", icon: Wallet },
];
// One short line per view so users know which dates and costs are counted.
const GROUP_HINT: Record<Group, string> = {
  trip: "Trips by the day they finished (or left, if still on the road). Totals count only completed trips. Expenses are the ones added on the trip or its bookings.",
  vehicle: "Kiraya of bookings delivered in this period. Expenses are all the truck's costs in this period, including diesel, toll and workshop.",
  route: "Kiraya of bookings delivered in this period. Costs are each booking's own costs plus its share of the trip's costs, split by kiraya.",
  client: "Kiraya of bookings delivered in this period. Costs are each booking's own costs plus its share of the trip's costs, split by kiraya.",
};

const isGroup = (value: string | null): value is Group => GROUPS.some((item) => item.value === value);
const isPreset = (value: string | null): value is Preset => PRESETS.some((item) => item.value === value);
const isDay = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** A table column: header, width, alignment, how to show the value, and the plain value for CSV. */
type Column = { header: string; width: string; align?: "end"; cell: (row: ProfitRow) => ReactNode; csv: (row: ProfitRow) => string | number };

function MarginCell({ row }: { row: ProfitRow }) {
  const t = useT();
  if (isOpen(row)) return <span className="text-xs font-medium text-slate-400">{t("Not final")}</span>;
  if (noExpenses(row)) return <span className="text-sm font-semibold tabular-nums text-slate-400" title={t("No expenses added yet")}>—</span>;
  const width = Math.max(0, Math.min(100, row.margin));
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-slate-100 lg:block"><span className={cn("block h-full rounded-full", row.margin < 0 ? "bg-rose-500" : "bg-ink-700")} style={{ width: `${row.margin < 0 ? 100 : width}%` }} /></span>
      <span className={cn("w-12 text-end text-sm font-semibold tabular-nums", profitTone(row.profit))}>{percent(row.margin)}</span>
    </div>
  );
}

export function ProfitReport() {
  const t = useT();
  const [preset, setPreset] = useState<Preset>(() => { const p = readUrlParam("period"); return isPreset(p) ? p : "month"; });
  const [range, setRange] = useState(() => {
    const p = readUrlParam("period"), from = readUrlParam("from"), to = readUrlParam("to");
    if (p === "custom" && isDay(from) && isDay(to)) return { from, to };
    return presetRange(isPreset(p) && p !== "custom" ? p : "month");
  });
  const [group, setGroup] = useState<Group>(() => { const g = readUrlParam("by"); return isGroup(g) ? g : "trip"; });
  const [data, setData] = useState<ProfitReport | null>(null);
  const [loading, setLoading] = useState(true);
  const requestRef = useRef(0);
  // Refresh keeps the same view and dates.
  useUrlSync({ by: group === "trip" ? null : group, period: preset === "month" ? null : preset, from: preset === "custom" ? range.from : null, to: preset === "custom" ? range.to : null });

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ from: range.from, to: range.to, group });
      const result = await api.get<ProfitReport>(`/api/reports/profit?${params}`);
      if (requestRef.current === requestId) setData(result);
    } catch (error) {
      if (requestRef.current === requestId) toast.error(error instanceof Error ? error.message : tr("Could not load the profit report"));
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, [range.from, range.to, group]);
  useEffect(() => {
    // Wait a moment so typing a custom date does not fire a request per keystroke.
    const timer = setTimeout(load, 220);
    return () => clearTimeout(timer);
  }, [load]);

  function choosePreset(value: string) {
    const next = value as Preset;
    setPreset(next);
    if (next !== "custom") { setRange(presetRange(next)); setLoading(true); }
  }
  function changeDate(field: "from" | "to", value: string) {
    if (!value) return;
    setPreset("custom");
    setRange((current) => ({ ...current, [field]: value }));
    setLoading(true);
  }

  if (!data) return <PageSkeleton message={t("Loading profit report")} />;

  const { summary, range: reportRange } = data;
  const rows = data.rows; // while another view loads, the last result stays on screen
  const shownGroup = data.range.group;

  const amountCell = (value: number, className?: string) => <span className={cn("whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900", className)}>{money(value)}</span>;
  const nameCell = (main: string, sub: string | null) => (
    <>
      <p className="truncate text-sm font-semibold text-slate-900" title={main}>{main}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-slate-500" title={sub}>{sub}</p>}
    </>
  );
  const countCell = (value: number | null) => <span className="text-sm font-semibold tabular-nums text-slate-600">{value ?? "—"}</span>;

  // Money columns are the same for every view.
  const moneyColumns: Column[] = [
    { header: "Kiraya", width: "w-[11%]", align: "end", cell: (row) => amountCell(row.kiraya), csv: (row) => row.kiraya },
    {
      header: "Expenses", width: "w-[12%]", align: "end",
      cell: (row) => noExpenses(row)
        ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200" title={t("No expenses added yet")}><AlertTriangle size={11} />{t("Not added")}</span>
        : amountCell(row.expenses, "text-slate-600"),
      csv: (row) => row.expenses,
    },
    { header: "Profit", width: "w-[11%]", align: "end", cell: (row) => amountCell(row.profit, isOpen(row) || noExpenses(row) ? "text-slate-400" : profitTone(row.profit)), csv: (row) => row.profit },
    { header: "Margin", width: "w-[10%]", align: "end", cell: (row) => <MarginCell row={row} />, csv: (row) => isOpen(row) || noExpenses(row) ? "" : row.margin },
  ];
  const countColumns: Column[] = [
    { header: "Trips", width: "w-[8%]", align: "end", cell: (row) => countCell(row.trips), csv: (row) => row.trips ?? "" },
    { header: "Shipments", width: "w-[9%]", align: "end", cell: (row) => countCell(row.shipments), csv: (row) => row.shipments },
  ];
  const columnsByGroup: Record<Group, Column[]> = {
    trip: [
      {
        header: "Trip", width: "w-[15%]",
        cell: (row) => <Link href={`/routes?load=${row.id}`} className="group block min-w-0" title={t("Open trip")}>
          <p className="flex items-center gap-1 truncate font-mono text-[13px] font-semibold text-slate-900 group-hover:text-indigo-700">{row.name}<ArrowUpRight size={12} className="shrink-0 opacity-0 transition group-hover:opacity-100" /></p>
          <p className="mt-0.5 text-xs text-slate-500">{shortDate(row.date)}</p>
        </Link>,
        csv: (row) => row.name,
      },
      { header: "Date", width: "hidden", cell: () => null, csv: (row) => row.date ? karachiDate(new Date(row.date)) : "" },
      { header: "Truck & driver", width: "w-[14%]", cell: (row) => nameCell(row.truck ?? "—", row.driver), csv: (row) => [row.truck, row.driver].filter(Boolean).join(" · ") },
      { header: "Route", width: "w-[15%]", cell: (row) => <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-600"><MapPin size={13} className="shrink-0 text-slate-400" /><span className="truncate" title={route(row)}>{route(row)}</span></p>, csv: route },
      { header: "Shipments", width: "w-[8%]", align: "end", cell: (row) => countCell(row.shipments), csv: (row) => row.shipments },
      { header: "Status", width: "w-[10%]", cell: (row) => <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", STATUS_UI[row.status ?? ""] ?? "bg-slate-100 text-slate-600 ring-slate-200")}><span className="size-1.5 rounded-full bg-current" />{t(label("load", row.status))}</span>, csv: (row) => t(label("load", row.status)) },
      ...moneyColumns,
    ],
    vehicle: [
      { header: "Truck", width: "w-[26%]", cell: (row) => nameCell(row.name, [row.detail, row.truck].filter(Boolean).join(" · ") || null), csv: (row) => row.name },
      ...countColumns, ...moneyColumns,
    ],
    route: [
      { header: "Route", width: "w-[26%]", cell: (row) => <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-900"><MapPin size={14} className="shrink-0 text-slate-400" /><span className="truncate" title={row.name}>{row.name}</span></p>, csv: (row) => row.name },
      ...countColumns, ...moneyColumns,
    ],
    client: [
      { header: "Customer", width: "w-[26%]", cell: (row) => nameCell(row.name, row.detail), csv: (row) => row.name },
      ...countColumns, ...moneyColumns,
    ],
  };
  const columns = columnsByGroup[shownGroup];
  const tableColumns = columns.filter((column) => column.width !== "hidden");

  function exportCsv() {
    if (!rows.length) { toast.error(t("Nothing to export")); return; }
    const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const lines = [columns.map((column) => cell(t(column.header))).join(","), ...rows.map((row) => columns.map((column) => cell(column.csv(row))).join(","))];
    // BOM so Excel opens Urdu text correctly.
    const blob = new Blob([`﻿${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `trip-profit-${shownGroup}-${reportRange.from}-to-${reportRange.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const loss = summary.profit < 0;
  const scope = shownGroup === "trip" ? t("completed trips") : t("delivered bookings");
  const statCards = [
    { label: "Kiraya", value: money(summary.kiraya), note: scope, icon: Wallet, iconClass: "bg-slate-100 text-slate-600", valueClass: "text-slate-900" },
    { label: shownGroup === "vehicle" ? "Truck expenses" : "Trip expenses", value: money(summary.expenses), note: summary.kiraya > 0 ? t("{pct} of kiraya", { pct: percent(Math.round((summary.expenses / summary.kiraya) * 1000) / 10) }) : "", icon: ReceiptText, iconClass: "bg-slate-100 text-slate-600", valueClass: "text-slate-900" },
    { label: loss ? "Loss" : "Profit", value: money(summary.profit), note: t("Kiraya minus expenses"), icon: loss ? TrendingDown : TrendingUp, iconClass: loss ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-700", valueClass: loss ? "text-rose-600" : "text-slate-900" },
    { label: "Margin", value: percent(summary.margin), note: t("Profit out of every Rs 100 kiraya"), icon: Percent, iconClass: "bg-slate-100 text-slate-600", valueClass: loss ? "text-rose-600" : "text-slate-900" },
  ];
  const notes: { tone: "amber" | "sky" | "slate"; text: string }[] = [];
  if (summary.no_expense_rows > 0) notes.push({ tone: "amber", text: shownGroup === "trip"
    ? t("{count} completed trips have no expenses added, so their profit shows the full kiraya. Add their diesel, toll etc. for a true profit.", { count: summary.no_expense_rows })
    : t("{count} rows have no expenses added, so their profit shows the full kiraya.", { count: summary.no_expense_rows }) });
  if (shownGroup === "trip" && summary.open_trips > 0) notes.push({ tone: "sky", text: t("{count} trips are still planned or on the road ({amount} kiraya). They are listed but not counted in the totals until completed.", { count: summary.open_trips, amount: money(summary.open_kiraya) }) });
  if (summary.other_count > 0) notes.push({ tone: "slate", text: shownGroup === "vehicle"
    ? t("Other expenses not linked to any truck: {amount} ({count} entries). Not counted above.", { amount: money(summary.other_expenses), count: summary.other_count })
    : t("Other expenses not linked to any trip or booking: {amount} ({count} entries). Not counted above.", { amount: money(summary.other_expenses), count: summary.other_count }) });
  const NOTE_UI = { amber: "border-amber-200 bg-amber-50/70 text-amber-800", sky: "border-sky-200 bg-sky-50/70 text-sky-800", slate: "border-slate-200 bg-slate-50 text-slate-600" } as const;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map(({ label: title, value, note, icon: Icon, iconClass, valueClass }, index) => (
          <motion.div
            key={index}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
            className={cn("min-w-0 rounded-2xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,.04)] transition-opacity", loading && "opacity-60")}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-semibold uppercase tracking-[.06em] text-slate-500">{t(title)}</p>
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", iconClass)}><Icon size={16} /></span>
            </div>
            <p className={cn("mt-2 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl", valueClass)}>{value}</p>
            {note && <p className="mt-0.5 truncate text-xs text-slate-500">{note}</p>}
          </motion.div>
        ))}
      </div>

      {notes.length > 0 && (
        <div className="grid gap-2">
          {notes.map((note) => (
            <p key={note.text} className={cn("flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium leading-relaxed", NOTE_UI[note.tone])}>
              {note.tone === "amber" ? <AlertTriangle size={14} className="mt-px shrink-0" /> : <Info size={14} className="mt-px shrink-0" />}
              {note.text}
            </p>
          ))}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 sm:p-4 xl:flex-row xl:items-center">
          {/* Group switch */}
          <div role="radiogroup" aria-label={t("Show profit by")} className="grid h-10 shrink-0 grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 xl:w-[400px]">
            {GROUPS.map((item) => (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={group === item.value}
                onClick={() => { if (group !== item.value) { setGroup(item.value); setLoading(true); } }}
                className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition", group === item.value ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900")}
              >
                <item.icon size={14} className="hidden sm:block" />
                {t(item.label)}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
            <CustomSelect
              variant="compact"
              aria-label={t("Period")}
              value={preset}
              onValueChange={choosePreset}
              options={PRESETS.map((item) => ({ value: item.value, label: t(item.label) }))}
              containerClassName="min-w-0 sm:w-auto sm:flex-none"
              className="h-10 w-full text-sm sm:min-w-[160px]"
            />
            <div className="flex min-w-0 gap-2">
              <FloatingInput type="date" label={t("From")} value={range.from} max={range.to} onChange={(event) => changeDate("from", event.target.value)} containerClassName="min-w-0 flex-1 sm:w-[150px] sm:flex-none" className="h-10" />
              <FloatingInput type="date" label={t("To")} value={range.to} min={range.from} onChange={(event) => changeDate("to", event.target.value)} containerClassName="min-w-0 flex-1 sm:w-[150px] sm:flex-none" className="h-10" />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50">
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              </button>
              <button type="button" onClick={exportCsv} disabled={loading || !rows.length} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:flex-none">
                <Download size={15} />{t("Export CSV")}
              </button>
            </div>
          </div>
        </div>
        <p className="flex items-start gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2 text-xs text-slate-500 sm:px-5"><Info size={13} className="mt-px shrink-0" />{t(GROUP_HINT[shownGroup])}</p>

        <div className={cn("max-h-[65vh] overflow-auto transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          {/* Phones: one card per row */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="space-y-3 px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {shownGroup === "trip"
                      ? <Link href={`/routes?load=${row.id}`} className="truncate font-mono text-sm font-semibold text-slate-900">{row.name}</Link>
                      : <p className="truncate text-sm font-semibold text-slate-900">{row.name}</p>}
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {shownGroup === "trip" ? `${shortDate(row.date)} · ${route(row)}` : [row.detail, t("{trips} trips · {shipments} shipments", { trips: row.trips ?? 0, shipments: row.shipments })].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {shownGroup === "trip"
                    ? <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", STATUS_UI[row.status ?? ""] ?? "bg-slate-100 text-slate-600 ring-slate-200")}>{t(label("load", row.status))}</span>
                    : <MarginCell row={row} />}
                </div>
                {shownGroup === "trip" && (
                  <p className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                    <Truck size={13} className="shrink-0" />
                    <span className="truncate">{row.truck ?? "—"} · {row.driver ?? "—"} · {t("{count} shipments", { count: row.shipments })}</span>
                  </p>
                )}
                <dl className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-start">
                  {[
                    { label: "Kiraya", value: money(row.kiraya), className: "text-slate-900" },
                    { label: "Expenses", value: noExpenses(row) ? t("Not added") : money(row.expenses), className: noExpenses(row) ? "text-amber-700" : "text-slate-600" },
                    { label: row.profit < 0 ? "Loss" : "Profit", value: money(row.profit), className: isOpen(row) || noExpenses(row) ? "text-slate-400" : profitTone(row.profit) },
                  ].map((item) => (
                    <div key={item.label} className="min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-slate-400">{t(item.label)}</dt>
                      <dd className={cn("mt-0.5 truncate text-sm font-semibold tabular-nums", item.className)}>{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
            {!loading && !rows.length && <li className="py-16 text-center text-sm font-semibold text-slate-500">{t("Nothing found for these dates.")}</li>}
          </ul>

          {/* Tablets and up: fixed column widths so every row lines up */}
          <table className="hidden w-full min-w-[980px] table-fixed text-start md:table">
            <colgroup>
              {tableColumns.map((column) => <col key={column.header} className={column.width} />)}
            </colgroup>
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">
                {tableColumns.map((column, index) => (
                  <th key={column.header} className={cn("px-3 py-3 align-middle", column.align === "end" ? "text-end" : "text-start", index === 0 && "ps-4 lg:ps-5", index === tableColumns.length - 1 && "pe-4 lg:pe-5")}>{t(column.header)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id} className={cn("transition hover:bg-slate-50/80", isOpen(row) && "bg-slate-50/40")}>
                  {tableColumns.map((column, index) => (
                    <td key={column.header} className={cn("px-3 py-3 align-middle", column.align === "end" ? "text-end" : "text-start", index === 0 && "ps-4 lg:ps-5", index === tableColumns.length - 1 && "pe-4 lg:pe-5")}>{column.cell(row)}</td>
                  ))}
                </tr>
              ))}
              {!loading && !rows.length && (
                <tr><td colSpan={tableColumns.length} className="py-16 text-center text-sm font-semibold text-slate-500">{t("Nothing found for these dates.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-5">
          <span>{t(shownGroup === "trip" ? "Showing {count} of {total} trips · newest first" : "Showing {count} of {total} rows · best profit first", { count: rows.length, total: summary.rows })}</span>
          {data.truncated && <span>{t("Only the first {count} rows are shown. Pick fewer dates to see the rest.", { count: rows.length })}</span>}
        </div>
      </section>
    </div>
  );
}
