"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarClock, Check, CheckCircle2, ChevronDown, ChevronRight, CircleDot, Clock3, Filter, Hourglass, LayoutGrid, Layers, List, MapPin, Package, Pencil, Plus, RefreshCw, Route, Search, Sparkles, Truck, UserRound, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { LoadView, type LoadBanner } from "./load-view";
import { readUrlParam, useUrlSync } from "@/lib/url-state";

type PendingShipment = {
  id: string; shipment_number: string; consignment_number: string; client_name: string;
  origin_city: string; destination_city: string; cargo_description: string;
  cargo_weight_tons: number; freight_amount: number;
};
type LoadShipment = PendingShipment & { status: string; progress: number };
type Load = {
  id: string; load_number: string; status: "planned" | "in_transit" | "completed" | "cancelled";
  origin_city: string; destination_city: string; planned_departure_at: string | null; departed_at: string | null;
  completed_at: string | null; notes: string | null; vehicle_id: string; driver_id: string;
  registration_number: string; vehicle_make: string; vehicle_model: string; capacity_tons: number;
  driver_name: string; driver_phone: string; shipments: LoadShipment[]; expense_total: number;
};
type VehicleOption = { id: string; registration_number: string; make: string; model: string; vehicle_type: string; capacity_tons: number };
type DriverOption = { id: string; name: string; employee_code: string };
type Board = { loads: Load[]; unassigned: PendingShipment[]; vehicles: VehicleOption[]; drivers: DriverOption[]; route_optimization?: boolean };

const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const tons = (value: number) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : null;
const toLocalInput = (value?: string | null) => { if (!value) return ""; const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const weightOf = (rows: { cargo_weight_tons: number }[]) => rows.reduce((sum, row) => sum + Number(row.cargo_weight_tons), 0);
const empty: Board = { loads: [], unassigned: [], vehicles: [], drivers: [] };
/** Put bold values into a translated sentence: "Best truck for {weight}: {truck}" → text with <b> parts. */
const rich = (text: string, parts: Record<string, React.ReactNode>) => text.split(/(\{\w+\})/).map((piece, index) => { const key = piece.match(/^\{(\w+)\}$/)?.[1]; return key && key in parts ? <b key={index}>{parts[key]}</b> : piece; });

type StatusKey = "all" | "waiting" | "planned" | "in_transit" | "completed" | "cancelled";
type ViewMode = "board" | "list";
const STATUS: Record<Exclude<StatusKey, "all">, { title: string; short: string; dot: string; pill: string; edge: string; soft: string; icon: typeof Truck }> = {
  waiting: { title: "Shipments waiting for truck", short: "Waiting", dot: "bg-amber-500", pill: "bg-amber-50 text-amber-700 ring-amber-200", edge: "before:bg-amber-400", soft: "bg-amber-50 text-amber-600", icon: Hourglass },
  planned: { title: "Planned loads", short: "Planned", dot: "bg-cyan-500", pill: "bg-cyan-50 text-cyan-700 ring-cyan-200", edge: "before:bg-cyan-500", soft: "bg-cyan-50 text-cyan-600", icon: CalendarClock },
  in_transit: { title: "On trip", short: "On trip", dot: "bg-(--fp-bg-0f5448)", pill: "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448) ring-(--fp-ln-b9d8ce)", edge: "before:bg-(--fp-bg-0f5448)", soft: "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)", icon: Truck },
  completed: { title: "Completed", short: "Completed", dot: "bg-emerald-500", pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", edge: "before:bg-emerald-500", soft: "bg-emerald-50 text-emerald-600", icon: CheckCircle2 },
  cancelled: { title: "Cancelled", short: "Cancelled", dot: "bg-rose-400", pill: "bg-rose-50 text-rose-700 ring-rose-200", edge: "before:bg-rose-400", soft: "bg-rose-50 text-rose-500", icon: XCircle },
};
const PERIODS = [{ value: "all", label: "All time" }, { value: "1", label: "Today" }, { value: "3", label: "Last 3 days" }, { value: "7", label: "Last 7 days" }, { value: "14", label: "Last 14 days" }, { value: "30", label: "Last 30 days" }];
const statusOfLoad = (row: Load): Exclude<StatusKey, "all" | "waiting"> => row.status;
const freightOf = (row: Load) => row.shipments.reduce((sum, s) => sum + Number(s.freight_amount), 0);
const loadWeight = (row: Load) => weightOf(row.shipments.filter((s) => s.status !== "cancelled"));
type Groups = { waiting: PendingShipment[]; planned: Load[]; in_transit: Load[]; completed: Load[]; cancelled: Load[] };
type ListRow = { key: "waiting"; shipment: PendingShipment } | { key: Exclude<StatusKey, "all" | "waiting">; load: Load };
const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");

export function DispatchBoard() {
  const t = useT();
  const [board, setBoard] = useState<Board>(empty);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Sub-pages live in the URL (?load=, ?new=1, ?edit=) so a refresh reopens them. Read on the client only;
  // the first render is the loading skeleton on both server and client, so this cannot cause a mismatch.
  const [dialogState, setDialog] = useState<{ mode: "create"; preselect?: string } | { mode: "edit"; load: Load } | null>(() => (readUrlParam("new") === "1" ? { mode: "create", preselect: readUrlParam("shipment") ?? undefined } : null));
  const [pendingEdit, setPendingEdit] = useState<string | null>(() => readUrlParam("edit"));
  const [period, setPeriod] = useState("all");
  const [viewing, setViewing] = useState<{ id: string; banner?: LoadBanner; completing?: boolean } | null>(() => { const id = readUrlParam("load"); return id ? { id } : null; });
  // An edit link waits until the board has loaded the load it points to.
  const pendingLoad = pendingEdit ? board.loads.find((row) => row.id === pendingEdit && row.status === "planned") : undefined;
  const dialog = dialogState ?? (pendingLoad ? { mode: "edit" as const, load: pendingLoad } : null);
  useUrlSync({
    load: viewing?.id,
    new: dialog?.mode === "create" && "1",
    shipment: dialog?.mode === "create" ? dialog.preselect : null,
    edit: dialog?.mode === "edit" ? dialog.load.id : pendingEdit,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try { setBoard(await api.get<Board>(`/api/loads?done=${period}`)); }
    catch (error) { toast.error(error instanceof Error ? error.message : tr("Could not load trip planning")); }
    finally { setLoading(false); setReady(true); }
  }, [period]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);

  const [view, setView] = useState<ViewMode>("board");
  const [status, setStatus] = useState<StatusKey>("all");
  const [search, setSearch] = useState("");
  const [city, setCity] = useState(""); const [driver, setDriver] = useState(""); const [truck, setTruck] = useState("");
  const [limits, setLimits] = useState<Record<string, number>>({});
  const PAGE = 15;
  const q = search.trim().toLowerCase();

  // Options for the filters come from what is on the board.
  const cities = useMemo(() => [...new Set([...board.loads.flatMap((l) => [l.origin_city, l.destination_city, ...l.shipments.map((s) => s.destination_city)]), ...board.unassigned.flatMap((s) => [s.origin_city, s.destination_city])].filter(Boolean))].sort(), [board]);
  const driverOptions = useMemo(() => [...new Map(board.loads.map((l) => [l.driver_id, l.driver_name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [board.loads]);
  const truckOptions = useMemo(() => [...new Map(board.loads.map((l) => [l.vehicle_id, l.registration_number])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [board.loads]);

  const matchesLoad = (row: Load) => (!q || [row.load_number, row.registration_number, row.driver_name, row.origin_city, row.destination_city, ...row.shipments.flatMap((s) => [s.shipment_number, s.client_name, s.destination_city])].some((v) => v?.toLowerCase().includes(q)))
    && (!city || [row.origin_city, row.destination_city, ...row.shipments.map((s) => s.destination_city)].includes(city))
    && (!driver || row.driver_id === driver) && (!truck || row.vehicle_id === truck);
  const matchesShipment = (s: PendingShipment) => !driver && !truck
    && (!q || [s.shipment_number, s.client_name, s.origin_city, s.destination_city, s.cargo_description].some((v) => v?.toLowerCase().includes(q)))
    && (!city || s.origin_city === city || s.destination_city === city);

  const groups: Groups = {
    waiting: board.unassigned.filter(matchesShipment),
    planned: board.loads.filter((row) => row.status === "planned" && matchesLoad(row)),
    in_transit: board.loads.filter((row) => row.status === "in_transit" && matchesLoad(row)),
    completed: board.loads.filter((row) => row.status === "completed" && matchesLoad(row)),
    cancelled: board.loads.filter((row) => row.status === "cancelled" && matchesLoad(row)),
  };
  const activeFilters = [q, city, driver, truck].filter(Boolean).length + (status !== "all" ? 1 : 0) + (period !== "all" ? 1 : 0);
  function clearFilters() { setSearch(""); setCity(""); setDriver(""); setTruck(""); setStatus("all"); setPeriod("all"); setLimits({}); }
  const shown = (key: string) => limits[key] ?? PAGE;
  const more = (key: string) => setLimits((old) => ({ ...old, [key]: (old[key] ?? PAGE) + PAGE }));

  async function act(target: { id: string; load_number: string }, action: "start" | "complete" | "cancel", confirmed = false) {
    if (action === "cancel" && !(await confirmToast(t("Cancel {load}?", { load: target.load_number }), { danger: true, description: t("Its shipments will wait for a truck again.") }))) return false;
    if (action === "complete" && !confirmed && !(await confirmToast(t("Complete {load}?", { load: target.load_number }), { description: t("All shipments still on the truck will be marked delivered.") }))) return false;
    setBusyId(target.id);
    try {
      await api.patch(`/api/loads/${target.id}`, { action });
      toast.success(action === "start" ? t("Trip started") : action === "complete" ? t("Load completed") : t("Load cancelled"), { description: target.load_number });
      load();
      return true;
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Action failed")); return false; }
    finally { setBusyId(null); }
  }
  /** From the board: start / complete, then open the load page with the documents for that step. */
  async function actAndOpen(target: Load, action: "start") {
    if (await act(target, action)) setViewing({ id: target.id, banner: "started" });
  }

  /** Buttons for a load, same on the board and in the list. */
  function loadActions(row: Load, size: "md" | "sm" = "md") {
    const h = size === "md" ? "h-9 px-3" : "h-8 px-2.5";
    if (row.status === "planned") return <>
      <button type="button" onClick={() => setDialog({ mode: "edit", load: row })} className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-xs font-bold text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)", h)}><Pencil size={13} />{t("Edit")}</button>
      <button type="button" onClick={() => act(row, "cancel")} className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-xl text-xs font-bold text-(--fp-tx-789088) transition hover:bg-rose-50 hover:text-rose-600", h)}>{t("Cancel")}</button>
      <button type="button" disabled={busyId === row.id} onClick={() => actAndOpen(row, "start")} className={cn("ms-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-(--fp-bg-0f5448) text-xs font-bold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50", h)}>{t("Start trip")}<ChevronRight size={14} className="rtl:rotate-180" /></button>
    </>;
    if (row.status === "in_transit") return <button type="button" disabled={busyId === row.id} onClick={() => setViewing({ id: row.id, completing: true })} className={cn("ms-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-solid text-xs font-bold text-white shadow-sm transition hover:bg-emerald-solid-strong disabled:opacity-50", h)}><Check size={14} />{t("Complete load")}</button>;
    return null;
  }

  function renderItems(key: Exclude<StatusKey, "all">) {
    if (key === "waiting") return groups.waiting.slice(0, shown(key)).map((shipment) => <ShipmentCard key={shipment.id} shipment={shipment} planned={groups.planned} onNew={() => setDialog({ mode: "create", preselect: shipment.id })} onAdded={load} />);
    return groups[key].slice(0, shown(key)).map((row) => <LoadCard key={row.id} load={row} busy={busyId === row.id} compact={key === "completed" || key === "cancelled"} onOpen={() => setViewing({ id: row.id })}>{loadActions(row)}</LoadCard>);
  }
  function moreButton(key: Exclude<StatusKey, "all">) {
    const count = groups[key].length;
    return count > shown(key) && <button onClick={() => more(key)} className="w-full rounded-xl border border-dashed border-(--fp-ln-b8cec7) bg-surface/70 py-2.5 text-xs font-bold text-(--fp-tx-0f5448) transition hover:bg-surface">{t("Show {count} more of {total}", { count: Math.min(PAGE, count - shown(key)), total: count - shown(key) })}</button>;
  }
  function emptyState(key: Exclude<StatusKey, "all">) {
    const Icon = STATUS[key].icon;
    return !loading && groups[key].length === 0 && <div className="grid place-items-center rounded-2xl border border-dashed border-(--fp-ln-cfdcd7) bg-surface/50 px-4 py-10 text-center">
      <span className={cn("grid size-10 place-items-center rounded-xl", STATUS[key].soft)}><Icon size={18} /></span>
      <p className="mt-2 text-xs font-bold text-(--fp-tx-6b8a81)">{activeFilters ? t("No matches") : t("Nothing here")}</p>
      {key === "waiting" && !activeFilters && <p className="mt-0.5 text-[11px] text-(--fp-tx-9aaea8)">{t("New bookings show up here.")}</p>}
    </div>;
  }

  if (!ready) return <PageSkeleton kind="board" stats={0} message={t("Loading trip planning")} />;
  if (dialog) return <LoadDialog key={dialog.mode === "edit" ? dialog.load.id : `new-${dialog.preselect ?? ""}`} state={dialog} board={board} onClose={() => { setDialog(null); setPendingEdit(null); }}
    onSaved={(id) => { const wasEdit = dialog.mode === "edit"; setDialog(null); setPendingEdit(null); load(); if (id) setViewing({ id, banner: wasEdit ? undefined : "created" }); }} />;
  if (viewing) {
    const boardLoad = board.loads.find((row) => row.id === viewing.id);
    return <LoadView key={viewing.id} loadId={viewing.id} banner={viewing.banner} startCompleting={viewing.completing} onBack={() => { setViewing(null); load(); }} onAction={act}
      onEdit={boardLoad?.status === "planned" ? () => { setViewing(null); setDialog({ mode: "edit", load: boardLoad }); } : undefined} />;
  }

  const kpis: { key: Exclude<StatusKey, "all" | "cancelled">; value: number; sub: string }[] = [
    { key: "waiting", value: groups.waiting.length, sub: t("{weight} · {money}", { weight: tons(weightOf(groups.waiting)), money: money(groups.waiting.reduce((s, x) => s + Number(x.freight_amount), 0)) }) },
    { key: "planned", value: groups.planned.length, sub: t("{weight} ready to leave", { weight: tons(groups.planned.reduce((s, l) => s + loadWeight(l), 0)) }) },
    { key: "in_transit", value: groups.in_transit.length, sub: t("{weight} on the road", { weight: tons(groups.in_transit.reduce((s, l) => s + loadWeight(l), 0)) }) },
    { key: "completed", value: groups.completed.length, sub: t("{money} charges", { money: money(groups.completed.reduce((s, l) => s + freightOf(l), 0)) }) },
  ];
  const tabs: StatusKey[] = ["all", "waiting", "planned", "in_transit", "completed", "cancelled"];
  const countOf = (key: StatusKey) => key === "all" ? groups.waiting.length + groups.planned.length + groups.in_transit.length + groups.completed.length : groups[key].length;
  const boardColumns: Exclude<StatusKey, "all">[] = status === "all" ? ["waiting", "planned", "in_transit", "completed"] : [status];

  return <div className="space-y-5">
    {/* title + actions */}
    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
      <div>
        <h2 className="text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{t("Trip planning")}</h2>
        <p className="mt-1 text-sm text-(--fp-tx-789088)">{t("Put shipments on a truck, pick a driver, start the trip.")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={t("View")} className="flex rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-1">
          {([["board", LayoutGrid, "Board"], ["list", List, "List"]] as const).map(([key, Icon, text]) => <button key={key} role="tab" aria-selected={view === key} onClick={() => setView(key)} className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition", view === key ? "bg-(--fp-bg-0f5448) text-white shadow-sm" : "text-(--fp-tx-54736b) hover:bg-(--fp-bg-f2f7f5)")}><Icon size={14} />{t(text)}</button>)}
        </div>
        <button onClick={load} aria-label={t("Refresh")} title={t("Refresh")} className="grid size-11 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) transition hover:bg-(--fp-bg-f2f7f5)"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
        <button onClick={() => setDialog({ mode: "create" })} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239)"><Plus size={17} />{t("Create load")}</button>
      </div>
    </div>

    {/* KPI cards double as quick filters */}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {kpis.map((k) => {
        const meta = STATUS[k.key]; const on = status === k.key;
        return <button key={k.key} type="button" onClick={() => { setStatus(on ? "all" : k.key); setLimits({}); }} aria-pressed={on}
          className={cn("group relative flex items-center gap-3 overflow-hidden rounded-2xl border bg-surface p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md sm:gap-4", on ? "border-(--fp-ln-0f5448) ring-2 ring-(--fp-ln-0f5448)/15" : "border-(--fp-ln-dce8e3)")}>
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", meta.soft)}><meta.icon size={20} /></span>
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t(meta.short)}</span>
            <span className="block text-2xl font-bold leading-tight text-(--fp-tx-102d27)">{k.value}</span>
            <span className="block truncate text-[11px] text-(--fp-tx-91a49f)">{k.sub}</span>
          </span>
          {on && <span className="absolute end-3 top-3 grid size-5 place-items-center rounded-full bg-(--fp-bg-0f5448) text-white"><Check size={12} /></span>}
        </button>;
      })}
    </div>

    {/* filters */}
    <div className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1"><Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-8ba099)" /><input value={search} onChange={(e) => { setSearch(e.target.value); setLimits({}); }} placeholder={t("Search load, truck, driver, city, client…")} className="h-10 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-9 pe-8 text-sm outline-none placeholder:text-(--fp-tx-a9bbb5) focus:border-(--fp-ln-66a595) focus:bg-surface" />{search && <button type="button" onClick={() => setSearch("")} aria-label={t("Clear")} className="absolute end-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-(--fp-tx-8ba099) hover:bg-(--fp-bg-eef3f1)"><X size={13} /></button>}</label>
        <CustomSelect variant="compact" aria-label={t("City")} placeholder={t("All cities")} value={city} onValueChange={(v) => { setCity(v); setLimits({}); }} options={[{ value: "", label: t("All cities") }, ...cities.map((c) => ({ value: c, label: c }))]} className="h-10 text-sm" containerClassName="w-full sm:w-auto sm:min-w-[150px]" />
        <CustomSelect variant="compact" aria-label={t("Driver")} placeholder={t("All drivers")} value={driver} onValueChange={(v) => { setDriver(v); setLimits({}); }} options={[{ value: "", label: t("All drivers") }, ...driverOptions.map(([id, name]) => ({ value: id, label: name }))]} className="h-10 text-sm" containerClassName="w-full sm:w-auto sm:min-w-[150px]" />
        <CustomSelect variant="compact" aria-label={t("Truck")} placeholder={t("All trucks")} value={truck} onValueChange={(v) => { setTruck(v); setLimits({}); }} options={[{ value: "", label: t("All trucks") }, ...truckOptions.map(([id, reg]) => ({ value: id, label: reg }))]} className="h-10 text-sm" containerClassName="w-full sm:w-auto sm:min-w-[140px]" />
        <CustomSelect variant="compact" aria-label={t("Finished loads period")} value={period} onValueChange={(v) => { setPeriod(v); setLimits({}); }} options={PERIODS.map((p) => ({ value: p.value, label: t("Finished: {period}", { period: t(p.label) }) }))} className="h-10 text-sm" containerClassName="w-full sm:w-auto sm:min-w-[170px]" />
        {activeFilters > 0 && <button type="button" onClick={clearFilters} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-rose-600 transition hover:bg-rose-50"><X size={14} />{t("Clear ({count})", { count: activeFilters })}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-(--fp-ln-edf2ef) pt-3">
        <span className="me-1 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.08em] text-(--fp-tx-8ba099)"><Filter size={12} />{t("Status")}</span>
        {tabs.map((key) => <button key={key} type="button" onClick={() => { setStatus(key); setLimits({}); }} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition", status === key ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white" : "border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-54736b) hover:border-(--fp-ln-9ebdb2)")}>
          {key !== "all" && <span className={cn("size-1.5 rounded-full", STATUS[key].dot)} />}{key === "all" ? t("All") : t(STATUS[key].short)}
          <span className={cn("rounded-full px-1.5 text-[10px] font-bold", status === key ? "bg-white/20" : "bg-(--fp-bg-eef3f1) text-(--fp-tx-698078)")}>{countOf(key)}</span>
        </button>)}
        <span className="ms-auto hidden items-center gap-3 text-[11px] font-semibold text-(--fp-tx-789088) md:flex">
          <span className="inline-flex items-center gap-1.5"><UserRound size={13} className="text-emerald-600" />{t("{count} drivers free", { count: board.drivers.length })}</span>
          <span className="inline-flex items-center gap-1.5"><Truck size={13} className="text-sky-600" />{t("{count} trucks free", { count: board.vehicles.length })}</span>
        </span>
      </div>
    </div>

    {view === "board" ? (status === "all"
      ? <div className="scrollbar-thin -mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2 xl:mx-0 xl:grid xl:grid-cols-4 xl:overflow-visible xl:px-0">
        {boardColumns.map((key) => { const meta = STATUS[key]; return <section key={key} className="flex h-[calc(100vh-360px)] min-h-[460px] w-[86vw] max-w-[340px] shrink-0 snap-start flex-col rounded-2xl border border-(--fp-ln-e3ece8) bg-(--fp-bg-f3f7f5) p-3 sm:w-[320px] xl:w-auto xl:max-w-none">
          <header className="mb-3 flex shrink-0 items-center gap-2 rounded-xl bg-surface px-3 py-2.5 shadow-sm">
            <span className={cn("grid size-7 place-items-center rounded-lg", meta.soft)}><meta.icon size={14} /></span>
            <h3 className="truncate text-sm font-bold text-(--fp-tx-2a4a42)">{t(meta.title)}</h3>
            <span className="ms-auto rounded-full bg-(--fp-bg-eef3f1) px-2 py-0.5 text-[11px] font-bold text-(--fp-tx-557269)">{groups[key].length}</span>
          </header>
          <div className="scrollbar-thin -me-1.5 min-h-0 flex-1 space-y-3 overflow-y-auto pe-1.5"
            onScroll={(event) => { const el = event.currentTarget; if (groups[key].length > shown(key) && el.scrollHeight - el.scrollTop - el.clientHeight < 160) more(key); }}>{renderItems(key)}{moreButton(key)}{emptyState(key)}</div>
        </section>; })}
      </div>
      : <div className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{renderItems(status)}</div>
        {moreButton(status)}{emptyState(status)}
      </div>)
    : <ListView status={status} groups={groups} shown={shown} more={more} loadActions={loadActions} onNew={(id) => setDialog({ mode: "create", preselect: id })} onOpen={(id) => setViewing({ id })} loading={loading} filtered={activeFilters > 0} />}
  </div>;
}

/** origin ── truck ──▶ destination */
function RouteLine({ from, to, className }: { from: string; to: string; className?: string }) {
  return <div className={cn("flex items-center gap-2 text-xs font-semibold text-(--fp-tx-31584f)", className)}>
    <span className="flex min-w-0 items-center gap-1.5"><CircleDot size={12} className="shrink-0 text-(--fp-tx-0f5448)" /><span className="truncate">{from}</span></span>
    <span className="relative h-px min-w-[28px] flex-1 border-t border-dashed border-(--fp-ln-b8cec7)"><Truck size={11} className="absolute start-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-surface px-0.5 text-(--fp-tx-8aa098) rtl:translate-x-1/2" /></span>
    <span className="flex min-w-0 items-center gap-1.5"><MapPin size={12} className="shrink-0 text-(--fp-tx-ef6c3b)" /><span className="truncate">{to}</span></span>
  </div>;
}

function ShipmentCard({ shipment, planned, onNew, onAdded }: { shipment: PendingShipment; planned: Load[]; onNew: () => void; onAdded: () => void }) {
  const t = useT();
  return <article className={cn("relative overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md", "before:absolute before:inset-y-0 before:start-0 before:w-1", STATUS.waiting.edge)}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><strong className="block truncate text-sm text-(--fp-tx-153d34)" title={shipment.shipment_number}>{shipment.shipment_number}</strong><p className="mt-0.5 truncate text-xs text-(--fp-tx-789088)">{shipment.client_name}</p></div>
      <span className="shrink-0 rounded-lg bg-(--fp-bg-f4f8f6) px-2 py-1 text-xs font-bold text-(--fp-tx-153d34)">{money(shipment.freight_amount)}</span>
    </div>
    <RouteLine from={shipment.origin_city} to={shipment.destination_city} className="mt-3 rounded-xl bg-(--fp-bg-f8fbfa) px-3 py-2" />
    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-semibold text-(--fp-tx-54736b)">
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded-md bg-(--fp-bg-f4f8f6) px-2 py-0.5"><Package size={12} />{shipment.cargo_description || "—"}</span>
      <span className="inline-flex items-center gap-1 rounded-md bg-(--fp-bg-f4f8f6) px-2 py-0.5">{tons(shipment.cargo_weight_tons)}</span>
    </div>
    <div className="mt-3 flex items-center gap-2 border-t border-(--fp-ln-edf2ef) pt-3">
      <button type="button" onClick={onNew} className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-(--fp-bg-e8f5f1) px-3 text-xs font-bold text-(--fp-tx-0f5448) transition hover:bg-(--fp-bg-d7ede6)"><Plus size={14} />{t("New load")}</button>
      {planned.length > 0 && <AddToLoadMenu shipment={shipment} loads={planned} onDone={onAdded} />}
    </div>
  </article>;
}

function LoadCard({ load, busy, children, compact = false, onOpen }: { load: Load; busy: boolean; children?: React.ReactNode; compact?: boolean; onOpen: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(!compact);
  const [showShipments, setShowShipments] = useState(load.shipments.length <= 2);
  const meta = STATUS[statusOfLoad(load)];
  const weight = loadWeight(load);
  const fill = Math.min(100, Math.round((weight / Math.max(Number(load.capacity_tons), 0.01)) * 100));
  const freight = freightOf(load); const expenses = Number(load.expense_total); const profit = freight - expenses;
  const timeLabel = load.status === "planned" ? when(load.planned_departure_at) && t("Leaves {time}", { time: when(load.planned_departure_at) }) : load.status === "in_transit" ? t("Left {time}", { time: when(load.departed_at) }) : load.status === "completed" ? t("Done {time}", { time: when(load.completed_at) }) : null;

  if (!open) return <button onClick={onOpen} title={t("Open load")} className={cn("relative flex w-full items-center gap-3 overflow-hidden rounded-xl border border-(--fp-ln-dce8e3) bg-surface py-2.5 pe-3 ps-4 text-start shadow-sm transition hover:border-(--fp-ln-9ebdb2) hover:shadow", "before:absolute before:inset-y-0 before:start-0 before:w-1", meta.edge)}>
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", meta.soft)}><meta.icon size={15} /></span>
    <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 truncate text-xs font-bold text-(--fp-tx-153d34)">{load.load_number}<span className="font-semibold text-(--fp-tx-789088)">· {load.registration_number}</span></span><span className="mt-0.5 block truncate text-[11px] text-(--fp-tx-54736b)">{load.origin_city} → {load.destination_city} · {money(freight)}</span></span>
    <span className="shrink-0 text-end text-[10px] text-(--fp-tx-8ba099)">{when(load.completed_at ?? load.departed_at)}<ChevronRight size={13} className="ms-auto mt-0.5 rtl:rotate-180" /></span>
  </button>;

  return <article className={cn("relative overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 ps-5 shadow-sm transition hover:shadow-md", "before:absolute before:inset-y-0 before:start-0 before:w-1", meta.edge, busy && "pointer-events-none opacity-60")}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <button type="button" onClick={onOpen} title={t("Open load")} className="flex max-w-full items-center gap-1.5 truncate text-sm font-bold text-(--fp-tx-153d34) hover:text-(--fp-tx-0f5448) hover:underline"><Layers size={14} className="shrink-0 text-(--fp-tx-9fb2ac)" />{load.load_number}</button>
        <span className={cn("mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1", meta.pill)}><span className={cn("size-1.5 rounded-full", meta.dot)} />{t(meta.short)}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span className="rounded-md bg-(--fp-bg-edf7f4) px-1.5 py-0.5 text-[10px] font-bold text-(--fp-tx-0f5448)">{load.shipments.length === 1 ? t("{count} shipment", { count: 1 }) : t("{count} shipments", { count: load.shipments.length })}</span>
        <button type="button" onClick={onOpen} className="grid size-6 place-items-center rounded-md text-(--fp-tx-8ba099) hover:bg-(--fp-bg-e8f5f1) hover:text-(--fp-tx-0f5448)" aria-label={t("Open load")} title={t("Open load")}><ChevronRight size={14} className="rtl:rotate-180" /></button>
        {compact && <button onClick={() => setOpen(false)} className="grid size-6 place-items-center rounded-md text-(--fp-tx-8ba099) hover:bg-(--fp-bg-f2f7f5)" aria-label={t("Collapse")}><ChevronDown size={14} className="rotate-180" /></button>}
      </div>
    </div>

    <RouteLine from={load.origin_city} to={load.destination_city} className="mt-3 rounded-xl bg-(--fp-bg-f8fbfa) px-3 py-2" />

    <div className="mt-2.5 grid grid-cols-2 gap-2">
      <span className="flex min-w-0 items-center gap-2 rounded-xl border border-(--fp-ln-edf2ef) px-2.5 py-1.5"><Truck size={14} className="shrink-0 text-(--fp-tx-0f5448)" /><span className="min-w-0"><span className="block truncate text-[11px] font-bold text-(--fp-tx-153d34)">{load.registration_number}</span><span className="block truncate text-[10px] text-(--fp-tx-8ba099)">{load.vehicle_make} {load.vehicle_model}</span></span></span>
      <span className="flex min-w-0 items-center gap-2 rounded-xl border border-(--fp-ln-edf2ef) px-2.5 py-1.5"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-(--fp-bg-e8f5f1) text-[9px] font-black text-(--fp-tx-0f5448)">{initialsOf(load.driver_name)}</span><span className="min-w-0"><span className="block truncate text-[11px] font-bold text-(--fp-tx-153d34)">{load.driver_name}</span>{load.driver_phone && <a href={`tel:${load.driver_phone.replace(/\s/g, "")}`} className="block truncate text-[10px] text-(--fp-tx-8ba099) hover:text-(--fp-tx-0f5448)">{load.driver_phone}</a>}</span></span>
    </div>

    <div className="mt-3">
      <div className="flex justify-between text-[10px] font-bold text-(--fp-tx-789088)"><span>{tons(weight)} / {tons(load.capacity_tons)}</span><span className={fill > 90 ? "text-(--fp-tx-df5d2d)" : ""}>{fill}% {t("full")}</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><motion.div initial={{ width: 0 }} animate={{ width: `${fill}%` }} transition={{ duration: .6, ease: "easeOut" }} className={cn("h-full rounded-full", fill > 90 ? "bg-gradient-to-r from-(--fp-bg-f59e0b) to-(--fp-bg-ef6c3b)" : "bg-gradient-to-r from-(--fp-bg-14866f) to-(--fp-bg-0f5448)")} /></div>
    </div>

    {load.shipments.length > 0 && <div className="mt-3">
      <button type="button" onClick={() => setShowShipments((v) => !v)} className="flex w-full items-center justify-between text-[11px] font-bold text-(--fp-tx-54736b) hover:text-(--fp-tx-0f5448)"><span>{t("Shipments")}</span><ChevronDown size={13} className={cn("transition", showShipments && "rotate-180")} /></button>
      {showShipments && <ul className="mt-1.5 space-y-1">
        {load.shipments.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-(--fp-bg-f8fbfa) px-2 py-1.5 text-[11px]"><span className="min-w-0 truncate text-(--fp-tx-54736b)"><b className="text-(--fp-tx-153d34)">{s.shipment_number}</b> · {s.client_name} → {s.destination_city}</span><span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase", s.status === "delivered" ? "bg-emerald-50 text-emerald-700" : s.status === "cancelled" ? "bg-rose-50 text-rose-600" : "bg-surface text-slate-500")}>{t(label("shipment", s.status))}</span></li>)}
      </ul>}
    </div>}

    <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
      <div className="rounded-lg bg-(--fp-bg-f8fbfa) px-1 py-1.5"><p className="text-[9px] font-semibold uppercase tracking-[.06em] text-(--fp-tx-8ba099)">{t("Charges")}</p>{freight > 0 ? <p className="truncate text-[11px] font-bold text-(--fp-tx-153d34)">{money(freight)}</p> : <p className="truncate text-[11px] font-bold text-amber-600" title={t("Charges were left empty at booking")}>{t("Not set")}</p>}</div>
      <div className="rounded-lg bg-(--fp-bg-f8fbfa) px-1 py-1.5"><p className="text-[9px] font-semibold uppercase tracking-[.06em] text-(--fp-tx-8ba099)">{t("Expenses")}</p><p className={cn("truncate text-[11px] font-bold", expenses > 0 ? "text-(--fp-tx-df5d2d)" : "text-(--fp-tx-9aaea8)")}>{expenses > 0 ? money(expenses) : "—"}</p></div>
      <div className={cn("rounded-lg px-1 py-1.5", expenses > 0 ? (profit < 0 ? "bg-rose-50" : "bg-emerald-50") : "bg-(--fp-bg-f8fbfa)")}><p className="text-[9px] font-semibold uppercase tracking-[.06em] text-(--fp-tx-8ba099)">{expenses > 0 && profit < 0 ? t("Loss") : t("Profit")}</p><p className={cn("truncate text-[11px] font-bold", expenses > 0 ? (profit < 0 ? "text-rose-600" : "text-emerald-700") : "text-(--fp-tx-9aaea8)")}>{expenses > 0 ? money(Math.abs(profit)) : "—"}</p></div>
    </div>
    {timeLabel && <p className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-(--fp-tx-8ba099)"><Clock3 size={11} />{timeLabel}</p>}
    <div className="mt-3 flex items-center gap-1.5 border-t border-(--fp-ln-edf2ef) pt-3">
      {children}
      {!children && <button type="button" onClick={onOpen} className="ms-auto inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-f2f7f5)">{t("Documents")}<ChevronRight size={14} className="rtl:rotate-180" /></button>}
    </div>
  </article>;
}

/** Table view: every waiting shipment and load in one sortable-looking list, easy to scan. */
function ListView({ status, groups, shown, more, loadActions, onNew, onOpen, loading, filtered }: {
  status: StatusKey; groups: Groups;
  shown: (key: string) => number; more: (key: string) => void; loadActions: (row: Load, size?: "md" | "sm") => React.ReactNode; onNew: (id: string) => void; onOpen: (id: string) => void; loading: boolean; filtered: boolean;
}) {
  const t = useT();
  const keys: Exclude<StatusKey, "all">[] = status === "all" ? ["waiting", "planned", "in_transit", "completed"] : [status];
  const listKey = `list-${status}`;
  const rows: ListRow[] = keys.flatMap((key): ListRow[] => key === "waiting" ? groups.waiting.map((s) => ({ key, shipment: s })) : groups[key].map((l) => ({ key, load: l })));
  const visible = rows.slice(0, shown(listKey) * 2);
  const hasMore = rows.length > visible.length;
  return <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-sm">
    {/* Scroll-based paging: reaching the bottom shows the next rows. */}
    <div className="scrollbar-thin max-h-[calc(100vh-320px)] min-h-[360px] overflow-auto"
      onScroll={(event) => { const el = event.currentTarget; if (hasMore && el.scrollHeight - el.scrollTop - el.clientHeight < 160) more(listKey); }}>
      <table className="w-full min-w-[980px] text-sm">
        <thead className="sticky top-0 z-10"><tr className="border-b border-(--fp-ln-edf2ef) bg-(--fp-bg-f8fbfa) text-start text-[11px] font-semibold uppercase tracking-[.06em] text-(--fp-tx-89a099) shadow-[0_1px_0_#edf2ef]">
          {["Load / shipment", "Status", "Route", "Truck · driver", "Weight", "Charges", "Time", ""].map((h) => <th key={h} className="px-4 py-3 text-start font-semibold">{t(h)}</th>)}
        </tr></thead>
        <tbody>
          {visible.map((row) => {
            const meta = STATUS[row.key];
            if ("shipment" in row) { const s = row.shipment; return <tr key={s.id} className="border-b border-(--fp-ln-f1f5f3) transition hover:bg-(--fp-bg-fafcfb)">
              <td className="px-4 py-3"><p className="font-bold text-(--fp-tx-153d34)">{s.shipment_number}</p><p className="text-xs text-(--fp-tx-789088)">{s.client_name}</p></td>
              <td className="px-4 py-3"><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1", meta.pill)}><span className={cn("size-1.5 rounded-full", meta.dot)} />{t(meta.short)}</span></td>
              <td className="px-4 py-3"><RouteLine from={s.origin_city} to={s.destination_city} className="max-w-[260px]" /></td>
              <td className="px-4 py-3 text-xs text-(--fp-tx-9aaea8)">{t("Not assigned")}</td>
              <td className="px-4 py-3 text-xs font-bold text-(--fp-tx-46675e)">{tons(s.cargo_weight_tons)}</td>
              <td className="px-4 py-3 text-xs font-bold text-(--fp-tx-153d34)">{money(s.freight_amount)}</td>
              <td className="px-4 py-3 text-xs text-(--fp-tx-9aaea8)">—</td>
              <td className="px-4 py-3 text-end"><button type="button" onClick={() => onNew(s.id)} className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-(--fp-bg-e8f5f1) px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-d7ede6)"><Plus size={13} />{t("New load")}</button></td>
            </tr>; }
            const l = row.load; const w = loadWeight(l); const fill = Math.min(100, Math.round((w / Math.max(Number(l.capacity_tons), 0.01)) * 100));
            return <tr key={l.id} onClick={() => onOpen(l.id)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(l.id); }} tabIndex={0} title={t("Open load")} className="cursor-pointer border-b border-(--fp-ln-f1f5f3) transition hover:bg-(--fp-bg-f4faf8) focus:bg-(--fp-bg-f4faf8) focus:outline-none">
              <td className="px-4 py-3"><p className="font-bold text-(--fp-tx-153d34)">{l.load_number}</p><p className="text-xs text-(--fp-tx-789088)">{l.shipments.length === 1 ? t("{count} shipment", { count: 1 }) : t("{count} shipments", { count: l.shipments.length })}</p></td>
              <td className="px-4 py-3"><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1", meta.pill)}><span className={cn("size-1.5 rounded-full", meta.dot)} />{t(meta.short)}</span></td>
              <td className="px-4 py-3"><RouteLine from={l.origin_city} to={l.destination_city} className="max-w-[260px]" /></td>
              <td className="px-4 py-3"><p className="text-xs font-bold text-(--fp-tx-153d34)">{l.registration_number}</p><p className="text-xs text-(--fp-tx-789088)">{l.driver_name}</p></td>
              <td className="px-4 py-3"><p className="text-xs font-bold text-(--fp-tx-46675e)">{tons(w)} / {tons(l.capacity_tons)}</p><div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", fill > 90 ? "bg-(--fp-bg-ef6c3b)" : "bg-(--fp-bg-0f5448)")} style={{ width: `${fill}%` }} /></div></td>
              <td className="px-4 py-3"><p className="text-xs font-bold text-(--fp-tx-153d34)">{money(freightOf(l))}</p>{Number(l.expense_total) > 0 && <p className="text-[11px] text-(--fp-tx-df5d2d)">−{money(l.expense_total)}</p>}</td>
              <td className="px-4 py-3 text-xs text-(--fp-tx-789088)">{when(l.completed_at ?? l.departed_at ?? l.planned_departure_at) ?? "—"}</td>
              <td className="px-4 py-3"><div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="flex items-center justify-end gap-1.5">{loadActions(l, "sm")}<ChevronRight size={15} className="shrink-0 text-(--fp-tx-9fb2ac) rtl:rotate-180" /></div></td>
            </tr>;
          })}
          {!loading && rows.length === 0 && <tr><td colSpan={8} className="px-4 py-14 text-center"><Route size={26} className="mx-auto text-(--fp-tx-b3c6c0)" /><p className="mt-2 text-sm font-bold text-(--fp-tx-6b8a81)">{filtered ? t("No matches") : t("Nothing here")}</p></td></tr>}
          {hasMore && <tr><td colSpan={8} className="py-3 text-center text-xs font-semibold text-(--fp-tx-8ba099)"><span className="inline-flex items-center gap-2"><RefreshCw size={13} className="animate-spin" />{t("Scroll to load more")}</span></td></tr>}
        </tbody>
      </table>
    </div>
    <div className="flex items-center justify-between gap-2 border-t border-(--fp-ln-edf2ef) px-4 py-3 text-xs text-(--fp-tx-789088)">
      <span>{t("Showing {shown} of {total}", { shown: visible.length, total: rows.length })}</span>
      <span>{hasMore ? t("Scroll down for more") : rows.length ? t("All entries loaded") : ""}</span>
    </div>
  </div>;
}

function AddToLoadMenu({ shipment, loads, onDone }: { shipment: PendingShipment; loads: Load[]; onDone: () => void }) {
  const t = useT();
  const [saving, setSaving] = useState(false);
  async function add(loadId: string) {
    setSaving(true);
    try { await api.patch(`/api/loads/${loadId}`, { action: "update", add_shipment_ids: [shipment.id] }); toast.success(t("{shipment} added to trip", { shipment: shipment.shipment_number })); onDone(); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Could not add to trip")); }
    finally { setSaving(false); }
  }
  return <CustomSelect variant="compact" aria-label={t("Add to planned trip")} placeholder={t("Add to trip…")} disabled={saving} value="" onValueChange={(v) => v && add(v)} options={loads.map((row) => {
    const used = loadWeight(row);
    const fits = used + Number(shipment.cargo_weight_tons) <= Number(row.capacity_tons);
    return { value: row.id, label: `${row.load_number} · ${row.registration_number}`, description: fits ? t("{used} / {capacity} used", { used: tons(used), capacity: tons(row.capacity_tons) }) : t("No space: {used} / {capacity} used", { used: tons(used), capacity: tons(row.capacity_tons) }), disabled: !fits };
  })} className="h-8 max-w-[160px] bg-(--fp-bg-f7faf9) text-(--fp-tx-0f5448)" containerClassName="ms-auto w-auto" />;
}

function Step({ n, icon: Icon, title, hint, children, aside }: { n: number; icon: typeof Truck; title: string; hint: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 shadow-[0_1px_2px_rgba(16,45,39,.04)] sm:p-6">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Icon size={18} /><span className="absolute -end-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-(--fp-bg-0f5448) text-[10px] font-bold text-white ring-2 ring-surface">{n}</span></span>
        <div><h3 className="text-[15px] font-bold text-(--fp-tx-102d27)">{title}</h3><p className="mt-0.5 text-xs text-(--fp-tx-789088)">{hint}</p></div>
      </div>
      {aside}
    </div>
    {children}
  </section>;
}

/** Create / edit load page. Mounted fresh (keyed) each time it opens, so initial state comes straight from props. */
function LoadDialog({ state, board, onClose, onSaved }: { state: { mode: "create"; preselect?: string } | { mode: "edit"; load: Load }; board: Board; onClose: () => void; onSaved: (loadId?: string) => void }) {
  const t = useT();
  const editing = state.mode === "edit" ? state.load : null;
  const [vehicleId, setVehicleId] = useState(editing?.vehicle_id ?? "");
  const [driverId, setDriverId] = useState(editing?.driver_id ?? "");
  const [selected, setSelected] = useState<string[]>(() => editing ? editing.shipments.filter((s) => s.status === "assigned").map((s) => s.id) : state.mode === "create" && state.preselect ? [state.preselect] : []);
  const [departure, setDeparture] = useState(toLocalInput(editing?.planned_departure_at));
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [find, setFind] = useState("");

  // In edit mode the load's own vehicle/driver/shipments are valid choices too.
  const vehicles = useMemo(() => editing ? [{ id: editing.vehicle_id, registration_number: editing.registration_number, make: editing.vehicle_make, model: editing.vehicle_model, vehicle_type: "", capacity_tons: editing.capacity_tons }, ...board.vehicles] : board.vehicles, [editing, board.vehicles]);
  const drivers = useMemo(() => editing ? [{ id: editing.driver_id, name: editing.driver_name, employee_code: "current" }, ...board.drivers] : board.drivers, [editing, board.drivers]);
  const candidates = useMemo(() => [...(editing?.shipments.filter((s) => s.status === "assigned") ?? []), ...board.unassigned], [editing, board.unassigned]);
  const vehicle = vehicles.find((v) => v.id === vehicleId);
  const driver = drivers.find((d) => d.id === driverId);
  const capacity = Number(vehicle?.capacity_tons ?? 0);
  const picked = candidates.filter((s) => selected.includes(s.id));
  const weight = weightOf(picked);
  const freight = picked.reduce((sum, s) => sum + Number(s.freight_amount), 0);
  const over = capacity > 0 && weight > capacity;
  const fill = capacity ? Math.min(100, Math.round((weight / capacity) * 100)) : 0;
  const stops = [...new Set(picked.map((s) => s.destination_city))];
  const origin = picked[0]?.origin_city;
  // Settings → Tracking → Automatic route optimization: suggest the smallest truck that carries the load.
  const suggestion = board.route_optimization !== false && weight > 0
    ? [...vehicles].filter((v) => Number(v.capacity_tons) >= weight).sort((a, b) => Number(a.capacity_tons) - Number(b.capacity_tons))[0]
    : undefined;
  const f = find.trim().toLowerCase();
  const list = candidates.filter((s) => !f || [s.shipment_number, s.client_name, s.origin_city, s.destination_city, s.cargo_description].some((v) => v?.toLowerCase().includes(f)));
  const canSave = !saving && vehicleId && driverId && (editing || selected.length) && !over;

  function toggle(id: string) { setSelected((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]); }
  function quickTime(kind: "now" | "2h" | "tomorrow") {
    const d = new Date();
    if (kind === "2h") d.setHours(d.getHours() + 2, 0, 0, 0);
    if (kind === "tomorrow") { d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); }
    setDeparture(toLocalInput(d.toISOString()));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const planned_departure_at = departure ? new Date(departure).toISOString() : null;
      if (editing) {
        const original = editing.shipments.filter((s) => s.status === "assigned").map((s) => s.id);
        await api.patch(`/api/loads/${editing.id}`, {
          action: "update", vehicle_id: vehicleId, driver_id: driverId, planned_departure_at, notes: notes || null,
          add_shipment_ids: selected.filter((id) => !original.includes(id)),
          remove_shipment_ids: original.filter((id) => !selected.includes(id)),
        });
        toast.success(t("Load updated"), { description: editing.load_number });
        onSaved(editing.id);
      } else {
        const saved = await api.post<{ id: string }>("/api/loads", { vehicle_id: vehicleId, driver_id: driverId, shipment_ids: selected, planned_departure_at, notes: notes || null });
        toast.success(t("Load created"), { description: t("{count} shipment(s) planned on the truck", { count: selected.length }) });
        onSaved(saved?.id);
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not save load")); }
    finally { setSaving(false); }
  }

  // Opens as its own page (like New booking / Add vehicle), with a Back button.
  return <div className="space-y-6">
    <header className="flex items-center gap-3">
      <button type="button" onClick={onClose} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5)">
        <ArrowLeft size={17} className="rtl:rotate-180" />
      </button>
      <div className="min-w-0">
        <h2 className="truncate text-2xl font-bold tracking-[-.035em] text-(--fp-tx-102d27)">{editing ? t("Edit {load}", { load: editing.load_number }) : t("Create load")}</h2>
        <p className="mt-1 text-sm text-(--fp-tx-789088)">{t("Pick a truck and driver, then choose the shipments that travel together.")}</p>
      </div>
    </header>

    <form onSubmit={submit} className="grid w-full gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-5">
        <Step n={1} icon={Package} title={t("Shipments on this load")} hint={t("Tick the shipments that travel together on one truck.")}
          aside={candidates.length > 0 && <div className="flex items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-(--fp-bg-e8f5f1) px-2.5 py-1 text-(--fp-tx-0f5448)">{t("{count} selected", { count: selected.length })}</span>
            {selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="text-(--fp-tx-789088) hover:text-rose-600">{t("Clear")}</button>}
          </div>}>
          {!candidates.length ? <div className="grid place-items-center rounded-xl border border-dashed border-(--fp-ln-cfdcd7) p-8 text-center"><Package size={24} className="text-(--fp-tx-b3c6c0)" /><p className="mt-2 text-sm font-semibold text-(--fp-tx-6b8a81)">{t("No pending shipments. Create a booking on the Shipments page first.")}</p></div>
          : <>
            {candidates.length > 4 && <label className="relative mb-3 block"><Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-8ba099)" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("Find shipment, client or city…")} className="h-10 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-9 pe-3 text-sm outline-none placeholder:text-(--fp-tx-a9bbb5) focus:border-(--fp-ln-66a595) focus:bg-surface" /></label>}
            <div className="scrollbar-thin grid max-h-[460px] gap-2.5 overflow-y-auto pe-1 2xl:grid-cols-2">
              {list.map((s) => { const on = selected.includes(s.id); const wouldOver = !on && capacity > 0 && weight + Number(s.cargo_weight_tons) > capacity;
                return <label key={s.id} className={cn("relative flex cursor-pointer items-start gap-3 rounded-xl border-[1.5px] p-3.5 transition", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-f0f8f5) shadow-sm" : "border-(--fp-ln-e1ebe7) bg-surface hover:border-(--fp-ln-9ebdb2)")}>
                  <input type="checkbox" checked={on} onChange={() => toggle(s.id)} className="peer sr-only" />
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] transition peer-focus-visible:ring-4 peer-focus-visible:ring-(--fp-ln-0f5448)/15", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white" : "border-(--fp-ln-c5d6d0) bg-surface")}>{on && <Check size={13} strokeWidth={3} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2"><span className="min-w-0"><span className="block truncate text-sm font-bold text-(--fp-tx-153d34)">{s.shipment_number}</span><span className="block truncate text-xs text-(--fp-tx-789088)">{s.client_name}</span></span><span className="shrink-0 text-end"><span className="block text-sm font-bold text-(--fp-tx-153d34)">{tons(s.cargo_weight_tons)}</span><span className="block text-[11px] font-semibold text-(--fp-tx-8ba099)">{money(s.freight_amount)}</span></span></span>
                    <RouteLine from={s.origin_city} to={s.destination_city} className="mt-2" />
                    {s.cargo_description && <span className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-(--fp-tx-8ba099)"><Package size={11} />{s.cargo_description}</span>}
                    {wouldOver && <span className="mt-1.5 block text-[11px] font-semibold text-amber-700">{t("Will not fit on this truck")}</span>}
                  </span>
                </label>; })}
              {!list.length && <p className="rounded-xl border border-dashed border-(--fp-ln-cfdcd7) p-4 text-center text-xs text-(--fp-tx-789088) 2xl:col-span-2">{t("No matches")}</p>}
            </div>
          </>}
        </Step>

        <Step n={2} icon={Truck} title={t("Truck & driver")} hint={t("Only free trucks and drivers are listed.")}>
          <div className="grid gap-4 md:grid-cols-2">
            <CustomSelect required label={t("Vehicle")} placeholder={t("Select a truck that can carry the weight")} value={vehicleId} onValueChange={setVehicleId} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model}`, description: `${tons(v.capacity_tons)}${weight > 0 ? (Number(v.capacity_tons) >= weight ? ` · ${t("fits")}` : ` · ${t("too small")}`) : ""}` }))} />
            <CustomSelect required label={t("Driver")} placeholder={t("Select an available driver")} value={driverId} onValueChange={setDriverId} options={drivers.map((d) => ({ value: d.id, label: d.name, description: d.employee_code === "current" ? t("Current driver") : d.employee_code }))} />
          </div>
          {suggestion && suggestion.id !== vehicleId && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-surface px-4 py-3 text-xs text-emerald-800">
            <span className="flex items-center gap-2"><Sparkles size={15} className="shrink-0 text-emerald-600" /><span>{rich(t("Best truck for {weight}: {truck} ({capacity})"), { weight: tons(weight), truck: suggestion.registration_number, capacity: tons(suggestion.capacity_tons) })}</span></span>
            <button type="button" onClick={() => setVehicleId(suggestion.id)} className="rounded-lg bg-(--fp-bg-0f5448) px-3 py-1.5 font-bold text-white hover:bg-(--fp-bg-0b4239)">{t("Use this truck")}</button>
          </div>}
          {(!board.vehicles.length || !board.drivers.length) && !editing && <p className="mt-3 text-xs font-semibold text-amber-700">{!board.vehicles.length ? t("No free truck right now.") : t("No free driver right now.")}</p>}
        </Step>

        <Step n={3} icon={CalendarClock} title={t("Leaving time & notes")} hint={t("Optional. The driver sees the notes.")}>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <FloatingInput type="datetime-local" label={t("Leaving time")} value={departure} onChange={(event) => setDeparture(event.target.value)} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {([["now", "Now"], ["2h", "In 2 hours"], ["tomorrow", "Tomorrow 8 AM"]] as const).map(([k, text]) => <button key={k} type="button" onClick={() => quickTime(k)} className="rounded-full border border-(--fp-ln-dce8e3) bg-surface px-2.5 py-1 text-[11px] font-semibold text-(--fp-tx-54736b) transition hover:border-(--fp-ln-9ebdb2) hover:text-(--fp-tx-0f5448)">{t(text)}</button>)}
                {departure && <button type="button" onClick={() => setDeparture("")} className="rounded-full px-2 py-1 text-[11px] font-semibold text-(--fp-tx-9aaea8) hover:text-rose-600">{t("Clear")}</button>}
              </div>
            </div>
            <FloatingTextarea label={t("Notes for driver / office")} placeholder={t("e.g. Loading at Gate 3, call client 30 min before arrival")} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </div>
        </Step>
      </div>

      {/* live summary */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-[0_8px_30px_rgba(16,45,39,.06)]">
          <div className="relative bg-gradient-to-br from-(--fp-bg-0f5448) to-(--fp-bg-0b3d34) p-5 text-white">
            <Truck size={96} strokeWidth={1} className="absolute -bottom-4 -end-3 text-white/10" />
            <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-white/60">{t("Load summary")}</p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="min-w-0"><p className="text-3xl font-bold leading-none">{tons(weight)}</p><p className="mt-1 text-xs text-white/70">{capacity ? t("of {capacity} capacity", { capacity: tons(capacity) }) : t("Pick a truck to check space")}</p></div>
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", over ? "bg-rose-500 text-white" : "bg-white/15")}>{capacity ? `${fill}%` : "—"}</span>
            </div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/15"><motion.div animate={{ width: `${capacity ? Math.min(100, (weight / capacity) * 100) : 0}%` }} transition={{ type: "spring", stiffness: 140, damping: 20 }} className={cn("h-full rounded-full", over ? "bg-rose-400" : fill > 90 ? "bg-amber-300" : "bg-emerald-300")} /></div>
            {over && <p className="mt-2 text-xs font-bold text-fixed-rose-200">{t("Too heavy by {weight}. Remove a shipment or pick a bigger truck.", { weight: tons(weight - capacity) })}</p>}
          </div>
          <div className="space-y-3 p-5 text-sm">
            <div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Truck size={16} /></span><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Truck")}</p><p className="truncate font-bold text-(--fp-tx-153d34)">{vehicle ? `${vehicle.registration_number} · ${vehicle.make} ${vehicle.model}` : <span className="text-(--fp-tx-a9bbb5)">{t("Not picked")}</span>}</p></div></div>
            <div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-xs font-black text-(--fp-tx-0f5448)">{driver ? initialsOf(driver.name) : <UserRound size={16} />}</span><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Driver")}</p><p className="truncate font-bold text-(--fp-tx-153d34)">{driver?.name ?? <span className="text-(--fp-tx-a9bbb5)">{t("Not picked")}</span>}</p></div></div>
            <div className="flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Route size={16} /></span><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Route")}</p>{origin ? <p className="text-xs font-bold leading-relaxed text-(--fp-tx-153d34)">{[origin, ...stops].join(" → ")}</p> : <p className="font-bold text-(--fp-tx-a9bbb5)">{t("Pick shipments")}</p>}</div></div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-(--fp-bg-f8fbfa) p-3"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Shipments")}</p><p className="mt-0.5 text-lg font-bold text-(--fp-tx-153d34)">{selected.length}</p></div>
              <div className="rounded-xl bg-(--fp-bg-f8fbfa) p-3"><p className="text-[10px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">{t("Charges")}</p><p className="mt-0.5 truncate text-lg font-bold text-(--fp-tx-153d34)">{money(freight)}</p></div>
            </div>
            {departure && <p className="flex items-center gap-1.5 text-xs font-semibold text-(--fp-tx-54736b)"><Clock3 size={13} />{t("Leaves {time}", { time: when(new Date(departure).toISOString()) })}</p>}
            <div className="grid gap-2 border-t border-(--fp-ln-edf2ef) pt-4">
              <button disabled={!canSave} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{editing ? t("Save load") : t("Create load")}</button>
              <button type="button" onClick={onClose} className="inline-flex h-11 items-center justify-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button>
              {!canSave && !saving && <p className="text-center text-[11px] text-(--fp-tx-9aaea8)">{!editing && !selected.length ? t("Tick at least one shipment") : !vehicleId ? t("Pick a truck") : !driverId ? t("Pick a driver") : over ? t("Load is too heavy for this truck") : ""}</p>}
            </div>
          </div>
        </div>
      </aside>
    </form>
  </div>;
}
