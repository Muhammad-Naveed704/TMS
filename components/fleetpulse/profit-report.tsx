"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Download, MapPin, Percent, ReceiptText, RefreshCw, TrendingDown, TrendingUp, Truck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Badge, Card } from "@/components/ui/primitives";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput } from "@/components/ui/floating-input";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { label } from "@/lib/labels";
import { tr } from "@/lib/i18n";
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
  summary: { kiraya: number; expenses: number; profit: number; margin: number; other_expenses: number; other_count: number; rows: number };
  rows: ProfitRow[];
  truncated: boolean;
};

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value);
const percent = (value: number) => `${value.toLocaleString("en-PK", { maximumFractionDigits: 1 })}%`;
const shortDate = (value: string | null) => value ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium" }).format(new Date(value)) : "—";
const profitTone = (value: number) => value < 0 ? "text-rose-600" : value > 0 ? "text-emerald-700" : "text-[#153d34]";
const loadTone = (status: string | null) => status === "completed" ? "success" : status === "in_transit" ? "info" : status === "planned" ? "warning" : "neutral";
const route = (row: ProfitRow) => row.origin_city && row.destination_city ? `${row.origin_city} → ${row.destination_city}` : "—";

// Dates are local calendar days (YYYY-MM-DD), so "this month" matches the user's own calendar.
const pad = (value: number) => String(value).padStart(2, "0");
const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
function presetRange(preset: Exclude<Preset, "custom">): { from: string; to: string } {
  const today = new Date();
  const year = today.getFullYear(), month = today.getMonth();
  switch (preset) {
    case "last_month": return { from: isoDay(new Date(year, month - 1, 1)), to: isoDay(new Date(year, month, 0)) };
    case "quarter": return { from: isoDay(new Date(year, month - 2, 1)), to: isoDay(today) };
    case "year": return { from: isoDay(new Date(year, 0, 1)), to: isoDay(today) };
    default: return { from: isoDay(new Date(year, month, 1)), to: isoDay(today) };
  }
}

const PRESETS: { value: Preset; label: string }[] = [
  { value: "month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "quarter", label: "Last 3 months" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom dates" },
];
const GROUPS: { value: Group; label: string }[] = [
  { value: "trip", label: "Trip" },
  { value: "vehicle", label: "Truck" },
  { value: "route", label: "Route" },
  { value: "client", label: "Customer" },
];
// One short line per view so users know which dates and costs are counted.
const GROUP_HINT: Record<Group, string> = {
  trip: "Trips are counted by the day they finished (or left). Expenses are those booked on the trip or its bookings.",
  vehicle: "Kiraya of bookings in this period. Expenses are all the truck's costs spent in this period, including diesel, toll and workshop.",
  route: "Each booking's own costs plus its share of the trip's costs, split by kiraya.",
  client: "Each booking's own costs plus its share of the trip's costs, split by kiraya.",
};

/** A table column: header, width, how to show the value, and the plain value for CSV. */
type Column = { header: string; width: string; cell: (row: ProfitRow) => ReactNode; csv: (row: ProfitRow) => string | number };

export function ProfitReport() {
  const t = useT();
  const [preset, setPreset] = useState<Preset>("month");
  const [range, setRange] = useState(() => presetRange("month"));
  const [group, setGroup] = useState<Group>("trip");
  const [data, setData] = useState<ProfitReport | null>(null);
  const [loading, setLoading] = useState(true);
  const requestRef = useRef(0);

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

  const amountCell = (value: number, className?: string) => <span className={cn("whitespace-nowrap text-sm font-semibold tabular-nums text-[#153d34]", className)}>{money(value)}</span>;
  const nameCell = (main: string, sub: string | null) => (
    <>
      <p className="truncate text-sm font-semibold text-[#153d34]" title={main}>{main}</p>
      {sub && <p className="mt-1 truncate text-xs text-[#89a099]" title={sub}>{sub}</p>}
    </>
  );
  const countCell = (value: number | null) => <span className="text-sm font-bold tabular-nums text-[#46675e]">{value ?? "—"}</span>;

  // Money columns are the same for every view.
  const moneyColumns: Column[] = [
    { header: "Kiraya", width: "w-[11%]", cell: (row) => amountCell(row.kiraya), csv: (row) => row.kiraya },
    { header: "Expenses", width: "w-[11%]", cell: (row) => amountCell(row.expenses, "text-[#54736b]"), csv: (row) => row.expenses },
    { header: "Profit", width: "w-[11%]", cell: (row) => amountCell(row.profit, profitTone(row.profit)), csv: (row) => row.profit },
    { header: "Margin", width: "w-[8%]", cell: (row) => <span className={cn("text-sm font-semibold tabular-nums", profitTone(row.profit))}>{percent(row.margin)}</span>, csv: (row) => row.margin },
  ];
  const countColumns: Column[] = [
    { header: "Trips", width: "w-[8%]", cell: (row) => countCell(row.trips), csv: (row) => row.trips ?? "" },
    { header: "Shipments", width: "w-[9%]", cell: (row) => countCell(row.shipments), csv: (row) => row.shipments },
  ];
  const columnsByGroup: Record<Group, Column[]> = {
    trip: [
      { header: "Trip", width: "w-[13%]", cell: (row) => nameCell(row.name, shortDate(row.date)), csv: (row) => row.name },
      { header: "Date", width: "hidden", cell: () => null, csv: (row) => row.date ? isoDay(new Date(row.date)) : "" },
      { header: "Truck & driver", width: "w-[15%]", cell: (row) => nameCell(row.truck ?? "—", row.driver), csv: (row) => [row.truck, row.driver].filter(Boolean).join(" · ") },
      { header: "Route", width: "w-[15%]", cell: (row) => <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[#46675e]"><MapPin size={13} className="shrink-0 text-[#9fb2ac]" /><span className="truncate" title={route(row)}>{route(row)}</span></p>, csv: route },
      { header: "Shipments", width: "w-[8%]", cell: (row) => countCell(row.shipments), csv: (row) => row.shipments },
      { header: "Status", width: "w-[10%]", cell: (row) => <Badge tone={loadTone(row.status)}>{t(label("load", row.status))}</Badge>, csv: (row) => t(label("load", row.status)) },
      ...moneyColumns,
    ],
    vehicle: [
      { header: "Truck", width: "w-[24%]", cell: (row) => nameCell(row.name, [row.detail, row.truck].filter(Boolean).join(" · ") || null), csv: (row) => row.name },
      ...countColumns, ...moneyColumns,
    ],
    route: [
      { header: "Route", width: "w-[24%]", cell: (row) => <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-[#153d34]"><MapPin size={14} className="shrink-0 text-[#9fb2ac]" /><span className="truncate" title={row.name}>{row.name}</span></p>, csv: (row) => row.name },
      ...countColumns, ...moneyColumns,
    ],
    client: [
      { header: "Customer", width: "w-[24%]", cell: (row) => nameCell(row.name, row.detail), csv: (row) => row.name },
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

  const statCards = [
    { label: "Kiraya", value: money(summary.kiraya), icon: Wallet, color: "bg-[#f2f6f4] text-[#5f7e75]", valueClass: "" },
    { label: "Trip expenses", value: money(summary.expenses), icon: ReceiptText, color: "bg-[#f2f6f4] text-[#5f7e75]", valueClass: "" },
    { label: summary.profit < 0 ? "Loss" : "Profit", value: money(summary.profit), icon: summary.profit < 0 ? TrendingDown : TrendingUp, color: summary.profit < 0 ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-700", valueClass: profitTone(summary.profit) },
    { label: "Margin", value: percent(summary.margin), icon: Percent, color: "bg-[#f2f6f4] text-[#5f7e75]", valueClass: profitTone(summary.profit) },
  ];
  const otherNote = shownGroup === "vehicle"
    ? t("Other expenses not linked to any truck: {amount} ({count} entries)", { amount: money(summary.other_expenses), count: summary.other_count })
    : t("Other expenses not linked to any trip or booking: {amount} ({count} entries)", { amount: money(summary.other_expenses), count: summary.other_count });

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{t("Trip profit")}</h2>
          <p className="mt-1 text-sm text-[#789088]">{t("Kiraya minus trip expenses, by trip, truck, route or customer.")}</p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={loading || !rows.length}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#dce8e3] bg-white px-4 text-sm font-semibold text-[#0f5448] transition hover:bg-[#f2f7f5] disabled:opacity-50"
        >
          <Download size={17} />
          {t("Export CSV")}
        </button>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map(({ label: title, value, icon: Icon, color, valueClass }, index) => (
          <motion.div
            key={index}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.06 }}
            className="flex min-w-0 items-center gap-3 rounded-[20px] border border-[#dce8e3] bg-white p-3 sm:p-4"
          >
            <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", color)}><Icon size={19} /></div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#789088]">{t(title)}</p>
              <p className={cn("mt-0.5 truncate text-lg font-bold tracking-tight text-[#153d34] tabular-nums sm:text-2xl", valueClass)}>{value}</p>
            </div>
          </motion.div>
        ))}
      </div>
      {summary.other_count > 0 && <p className="-mt-3 text-xs font-semibold text-[#789088]">{otherNote}</p>}

      <Card className="overflow-hidden border-[#dce8e3]">
        <div className="flex flex-col gap-3 border-b border-[#edf2ef] p-3 sm:p-4 lg:flex-row lg:items-center">
          {/* Group switch */}
          <div role="radiogroup" aria-label={t("Show profit by")} className="grid h-11 shrink-0 grid-cols-4 gap-1 rounded-xl bg-[#f1f6f4] p-1 lg:w-[360px]">
            {GROUPS.map((item) => (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={group === item.value}
                onClick={() => { if (group !== item.value) { setGroup(item.value); setLoading(true); } }}
                className={cn("rounded-lg px-2 text-sm font-semibold transition", group === item.value ? "bg-white text-[#0f5448] shadow-sm" : "text-[#6b847c] hover:text-[#0f5448]")}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center lg:justify-end">
            <CustomSelect
              variant="compact"
              aria-label={t("Period")}
              value={preset}
              onValueChange={choosePreset}
              options={PRESETS.map((item) => ({ value: item.value, label: t(item.label) }))}
              containerClassName="min-w-0 sm:w-auto sm:flex-none"
              className="h-11 w-full text-sm sm:min-w-[170px]"
            />
            <div className="flex min-w-0 gap-2 sm:gap-3">
              <FloatingInput type="date" label={t("From")} value={range.from} max={range.to} onChange={(event) => changeDate("from", event.target.value)} containerClassName="min-w-0 flex-1 sm:w-[160px] sm:flex-none" className="h-11" />
              <FloatingInput type="date" label={t("To")} value={range.to} min={range.from} onChange={(event) => changeDate("to", event.target.value)} containerClassName="min-w-0 flex-1 sm:w-[160px] sm:flex-none" className="h-11" />
              <button
                type="button"
                onClick={load}
                aria-label={t("Refresh")}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#dce8e3] text-[#54736b] transition hover:bg-[#f2f7f5]"
              >
                <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              </button>
            </div>
          </div>
        </div>
        <p className="border-b border-[#edf2ef] px-4 py-2.5 text-xs text-[#789088] sm:px-5">{t(GROUP_HINT[shownGroup])}</p>

        {loading && (
          <div role="status" className="flex items-center gap-2 border-b border-[#edf2ef] px-5 py-2.5 text-xs font-semibold text-[#54736b]">
            <RefreshCw size={14} className="animate-spin" />
            {t("Working out profit…")}
          </div>
        )}

        <div className="max-h-[65vh] overflow-auto">
          {/* Phones: one card per row */}
          <ul className="divide-y divide-[#edf2ef] md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="space-y-3 px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#153d34]">{row.name}</p>
                    <p className="mt-0.5 truncate text-xs text-[#89a099]">
                      {shownGroup === "trip" ? `${shortDate(row.date)} · ${route(row)}` : shownGroup === "route" ? t("{trips} trips · {shipments} shipments", { trips: row.trips ?? 0, shipments: row.shipments }) : [row.detail, t("{trips} trips · {shipments} shipments", { trips: row.trips ?? 0, shipments: row.shipments })].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {shownGroup === "trip"
                    ? <Badge tone={loadTone(row.status)}>{t(label("load", row.status))}</Badge>
                    : <span className={cn("shrink-0 text-sm font-semibold tabular-nums", profitTone(row.profit))}>{percent(row.margin)}</span>}
                </div>
                {shownGroup === "trip" && (
                  <p className="flex min-w-0 items-center gap-1.5 text-xs text-[#54736b]">
                    <Truck size={13} className="shrink-0" />
                    <span className="truncate">{row.truck ?? "—"} · {row.driver ?? "—"} · {t("{count} shipments", { count: row.shipments })}</span>
                  </p>
                )}
                <dl className="grid grid-cols-3 gap-2 text-start">
                  {[
                    { label: "Kiraya", value: row.kiraya, className: "text-[#153d34]" },
                    { label: "Expenses", value: row.expenses, className: "text-[#54736b]" },
                    { label: row.profit < 0 ? "Loss" : "Profit", value: row.profit, className: profitTone(row.profit) },
                  ].map((item) => (
                    <div key={item.label} className="min-w-0">
                      <dt className="text-[10px] font-bold uppercase tracking-[.08em] text-[#89a099]">{t(item.label)}</dt>
                      <dd className={cn("mt-0.5 truncate text-sm font-semibold tabular-nums", item.className)}>{money(item.value)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
            {!loading && !rows.length && <li className="py-16 text-center text-sm font-semibold text-[#789088]">{t("Nothing found for these dates.")}</li>}
          </ul>

          {/* Tablets and up: fixed column widths so every row lines up */}
          <table className="hidden w-full min-w-[980px] table-fixed text-start md:table">
            <colgroup>
              {tableColumns.map((column) => <col key={column.header} className={column.width} />)}
            </colgroup>
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#f7faf9] text-[11px] font-semibold uppercase tracking-[.08em] text-[#89a099]">
                {tableColumns.map((column, index) => (
                  <th key={column.header} className={cn("px-3 py-3.5 text-start align-middle", index === 0 && "ps-4 lg:ps-5", index === tableColumns.length - 1 && "pe-4 lg:pe-5")}>{t(column.header)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {rows.map((row) => (
                <tr key={row.id} className="transition hover:bg-[#f4f9f7]">
                  {tableColumns.map((column, index) => (
                    <td key={column.header} className={cn("px-3 py-3.5 text-start align-middle", index === 0 && "ps-4 lg:ps-5", index === tableColumns.length - 1 && "pe-4 lg:pe-5")}>{column.cell(row)}</td>
                  ))}
                </tr>
              ))}
              {!loading && !rows.length && (
                <tr><td colSpan={tableColumns.length} className="py-16 text-center text-sm font-semibold text-[#789088]">{t("Nothing found for these dates.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[#edf2ef] px-4 py-3 text-xs text-[#789088] sm:px-5">
          <span>{t("Showing {count} of {total} rows · best profit first", { count: rows.length, total: summary.rows })}</span>
          {data.truncated && <span>{t("Only the first {count} rows are shown. Pick fewer dates to see the rest.", { count: rows.length })}</span>}
        </div>
      </Card>
    </div>
  );
}
