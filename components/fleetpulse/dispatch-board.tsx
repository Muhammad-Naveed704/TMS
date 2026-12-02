"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Clock3, Layers, MapPin, Package, Pencil, Plus, RefreshCw, Search, Truck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";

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

export function DispatchBoard() {
  const t = useT();
  const [board, setBoard] = useState<Board>(empty);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [dialog, setDialog] = useState<{ mode: "create"; preselect?: string } | { mode: "edit"; load: Load } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setBoard(await api.get<Board>("/api/loads")); setLoadedAt(Date.now()); }
    catch (error) { toast.error(error instanceof Error ? error.message : tr("Could not load trip planning")); }
    finally { setLoading(false); setReady(true); }
  }, []);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);

  const [search, setSearch] = useState("");
  const [doneDays, setDoneDays] = useState(3);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const PAGE = 15;
  const q = search.trim().toLowerCase();
  const matchesLoad = (row: Load) => !q || [row.load_number, row.registration_number, row.driver_name, row.origin_city, row.destination_city, ...row.shipments.flatMap((s) => [s.shipment_number, s.client_name, s.destination_city])].some((v) => v?.toLowerCase().includes(q));
  const matchesShipment = (s: PendingShipment) => !q || [s.shipment_number, s.client_name, s.origin_city, s.destination_city, s.cargo_description].some((v) => v?.toLowerCase().includes(q));
  const doneSince = loadedAt - doneDays * 86_400_000;
  const planned = board.loads.filter((row) => row.status === "planned" && matchesLoad(row));
  const active = board.loads.filter((row) => row.status === "in_transit" && matchesLoad(row));
  const done = board.loads.filter((row) => row.status === "completed" && matchesLoad(row) && (!row.completed_at || new Date(row.completed_at).getTime() >= doneSince));
  const unassigned = board.unassigned.filter(matchesShipment);
  const shown = (key: string) => limits[key] ?? PAGE;
  const more = (key: string) => setLimits((old) => ({ ...old, [key]: (old[key] ?? PAGE) + PAGE }));

  async function act(target: Load, action: "start" | "complete" | "cancel") {
    if (action === "cancel" && !(await confirmToast(t("Cancel {load}?", { load: target.load_number }), { danger: true, description: t("Its shipments will wait for a truck again.") }))) return;
    if (action === "complete" && !(await confirmToast(t("Complete {load}?", { load: target.load_number }), { description: t("All shipments still on the truck will be marked delivered.") }))) return;
    setBusyId(target.id);
    try {
      await api.patch(`/api/loads/${target.id}`, { action });
      toast.success(action === "start" ? t("Trip started") : action === "complete" ? t("Load completed") : t("Load cancelled"), { description: target.load_number });
      load();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Action failed")); }
    finally { setBusyId(null); }
  }

  const columns = [
    { key: "unassigned", title: "Shipments waiting for truck", tone: "bg-amber-500", count: unassigned.length },
    { key: "planned", title: "Planned loads", tone: "bg-cyan-500", count: planned.length },
    { key: "active", title: "On trip", tone: "bg-[#0f5448]", count: active.length },
    { key: "done", title: "Completed", tone: "bg-emerald-500", count: done.length },
  ] as const;

  if (!ready) return <PageSkeleton kind="board" stats={0} message={t("Loading trip planning")} />;
  if (dialog) return <LoadDialog key={dialog.mode === "edit" ? dialog.load.id : `new-${dialog.preselect ?? ""}`} state={dialog} board={board} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />;
  return <>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{t("Trip planning")}</h2>
        <p className="mt-1 text-sm text-[#789088]">{t("Put shipments on a truck, pick a driver, start the trip.")}</p>
      </div>
      <div className="flex gap-2">
        <button onClick={load} aria-label={t("Refresh")} className="grid size-11 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#54736b]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
        <button onClick={() => setDialog({ mode: "create" })} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white transition hover:bg-[#0b4239]"><Plus size={17} />{t("Create load")}</button>
      </div>
    </div>

    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[#dce8e3] bg-white p-3 shadow-sm">
      <span className="flex h-10 items-center gap-2 rounded-xl bg-[#edf7f4] px-3 text-sm font-bold text-[#0f5448]"><Clock3 size={16} />{new Intl.DateTimeFormat("en-PK", { weekday: "short", day: "2-digit", month: "short" }).format(new Date())}</span>
      <div className="h-6 w-px bg-[#dce8e3]" />
      <Badge tone="success">{t("{count} drivers available", { count: board.drivers.length })}</Badge>
      <Badge tone="info">{t("{count} vehicles available", { count: board.vehicles.length })}</Badge>
      <Badge tone="warning">{t("{count} shipments waiting", { count: board.unassigned.length })}</Badge>
      <label className="relative ms-auto w-full sm:w-72"><Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-[#8ba099]" /><input value={search} onChange={(e) => { setSearch(e.target.value); setLimits({}); }} placeholder={t("Search load, truck, driver, city, client…")} className="h-10 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] ps-9 pe-3 text-sm outline-none placeholder:text-[#a9bbb5] focus:border-[#66a595]" /></label>
      <CustomSelect variant="compact" aria-label={t("Completed period")} value={String(doneDays)} onValueChange={(v) => { setDoneDays(Number(v)); setLimits((old) => ({ ...old, done: PAGE })); }} options={[{ value: "1", label: t("Completed: today") }, { value: "3", label: t("Completed: last 3 days") }, { value: "7", label: t("Completed: last 7 days") }, { value: "14", label: t("Completed: last 14 days") }]} className="h-10 min-w-[190px] text-sm" />
    </div>

    <div className="scrollbar-thin flex gap-4 overflow-x-auto pb-2 xl:grid xl:grid-cols-4 xl:overflow-visible">
      {columns.map((column) => <section key={column.key} className="flex h-[calc(100vh-290px)] min-h-[440px] w-[310px] shrink-0 flex-col rounded-2xl bg-[#f1f6f4] p-3 xl:w-auto">
        <div className="mb-3 flex shrink-0 items-center gap-2 px-1">
          <span className={cn("size-2.5 rounded-full", column.tone)} />
          <h3 className="text-sm font-semibold text-[#2a4a42]">{t(column.title)}</h3>
          <span className="ms-auto rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#698078] shadow-sm">{column.count}</span>
        </div>
        <div className="scrollbar-thin -me-1 min-h-0 flex-1 space-y-3 overflow-y-auto pe-1">
          {column.key === "unassigned" && unassigned.slice(0, shown("unassigned")).map((shipment) => <article key={shipment.id} className="rounded-2xl border border-[#dce8e3] bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2"><strong className="text-sm text-[#153d34]">{shipment.shipment_number}</strong><span className="text-xs font-semibold text-[#153d34]">{money(shipment.freight_amount)}</span></div>
            <p className="mt-1 text-xs text-[#789088]">{shipment.client_name}</p>
            <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#54736b]"><MapPin size={13} className="text-[#9fb2ac]" />{shipment.origin_city} → {shipment.destination_city}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-[#849b94]"><Package size={13} />{shipment.cargo_description} · {tons(shipment.cargo_weight_tons)}</p>
            <div className="mt-3 flex gap-2 border-t border-[#edf2ef] pt-3">
              <button onClick={() => setDialog({ mode: "create", preselect: shipment.id })} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f5448] hover:underline"><Plus size={14} />{t("New load")}</button>
              {planned.length > 0 && <AddToLoadMenu shipment={shipment} loads={planned} onDone={load} />}
            </div>
          </article>)}
          {column.key === "planned" && planned.slice(0, shown("planned")).map((row) => <LoadCard key={row.id} load={row} busy={busyId === row.id}>
            <button type="button" onClick={() => setDialog({ mode: "edit", load: row })} className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition-colors border border-[#dce8e3] bg-white text-[#45665d] hover:bg-[#f2f7f5]"><Pencil size={13} />{t("Edit")}</button>
            <button type="button" onClick={() => act(row, "cancel")} className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition-colors text-[#789088] hover:bg-rose-50 hover:text-rose-600">{t("Cancel")}</button>
            <button type="button" disabled={busyId === row.id} onClick={() => act(row, "start")} className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition-colors ms-auto bg-[#0f5448] font-semibold text-white hover:bg-[#0b4239] disabled:opacity-50">{t("Start trip")}<ChevronRight size={14} className="rtl:rotate-180" /></button>
          </LoadCard>)}
          {column.key === "active" && active.slice(0, shown("active")).map((row) => <LoadCard key={row.id} load={row} busy={busyId === row.id}>
            <button type="button" disabled={busyId === row.id} onClick={() => act(row, "complete")} className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition-colors ms-auto border border-[#cfe0da] bg-white text-[#0f5448] hover:border-[#0f5448] hover:bg-[#f2f7f5] disabled:opacity-50"><Check size={14} />{t("Complete load")}</button>
          </LoadCard>)}
          {column.key === "done" && done.slice(0, shown("done")).map((row) => <LoadCard key={row.id} load={row} busy={false} compact />)}
          {column.count > shown(column.key) && <button onClick={() => more(column.key)} className="w-full rounded-xl border border-dashed border-[#b8cec7] bg-white/60 py-2.5 text-xs font-bold text-[#0f5448] hover:bg-white">{t("Show {count} more of {total}", { count: Math.min(PAGE, column.count - shown(column.key)), total: column.count - shown(column.key) })}</button>}
          {!loading && column.count === 0 && <p className="rounded-2xl border border-dashed border-[#cfdcd7] px-4 py-8 text-center text-xs font-semibold text-[#8ba099]">{q ? t("No matches") : t("Nothing here")}</p>}
        </div>
      </section>)}
    </div>

  </>;
}

function LoadCard({ load, busy, children, compact = false }: { load: Load; busy: boolean; children?: React.ReactNode; compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(!compact);
  const weight = weightOf(load.shipments.filter((s) => s.status !== "cancelled"));
  const fill = Math.min(100, Math.round((weight / Number(load.capacity_tons)) * 100));
  const freight = load.shipments.reduce((sum, s) => sum + Number(s.freight_amount), 0);
  const timeLabel = load.status === "planned" ? when(load.planned_departure_at) && t("Leaves {time}", { time: when(load.planned_departure_at) }) : load.status === "in_transit" ? t("Left {time}", { time: when(load.departed_at) }) : t("Done {time}", { time: when(load.completed_at) });
  if (!open) return <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-xl border border-[#dce8e3] bg-white px-3 py-2.5 text-start shadow-sm transition hover:border-[#9ebdb2]">
    <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-xs font-semibold text-[#153d34]"><Layers size={12} className="text-[#9fb2ac]" />{load.load_number}<span className="font-semibold text-[#789088]">· {load.registration_number}</span></span><span className="mt-0.5 block truncate text-[11px] text-[#54736b]">{load.origin_city} → {load.destination_city} · {t("{count} shipments", { count: load.shipments.length })} · {money(freight)}</span></span>
    <span className="shrink-0 text-end text-[10px] text-[#8ba099]">{when(load.completed_at)}<ChevronDown size={13} className="ms-auto mt-0.5" /></span>
  </button>;
  return <article className={cn("rounded-2xl border border-[#dce8e3] bg-white p-4 shadow-sm transition", busy && "opacity-60")}>
    {compact && <button onClick={() => setOpen(false)} className="float-end -me-1 -mt-1 grid size-6 place-items-center rounded-md text-[#8ba099] hover:bg-[#f2f7f5]" aria-label={t("Collapse")}><ChevronDown size={14} className="rotate-180" /></button>}
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0"><strong className="flex items-center gap-1.5 text-sm text-[#153d34]"><Layers size={14} className="text-[#9fb2ac]" />{load.load_number}</strong><p className="mt-1 text-xs font-semibold text-[#54736b]">{load.origin_city} → {load.destination_city}</p></div>
      <span className="rounded-md bg-[#edf7f4] px-1.5 py-0.5 text-[10px] font-bold text-[#0f5448]">{load.shipments.length === 1 ? t("{count} shipment", { count: 1 }) : t("{count} shipments", { count: load.shipments.length })}</span>
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
      <p className="flex items-center gap-1.5 font-bold text-[#46675e]"><Truck size={13} />{load.registration_number}</p>
      <p className="flex items-center gap-1.5 truncate font-bold text-[#46675e]"><UserRound size={13} />{load.driver_name}</p>
    </div>
    <div className="mt-3">
      <div className="flex justify-between text-[10px] font-bold text-[#789088]"><span>{tons(weight)} / {tons(load.capacity_tons)}</span><span>{fill}%</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-[#edf3f1]"><div className={cn("h-full rounded-full", fill > 90 ? "bg-[#ef6c3b]" : "bg-[#0f5448]")} style={{ width: `${fill}%` }} /></div>
    </div>
    <ul className="mt-3 space-y-1">
      {load.shipments.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 text-[11px]"><span className="truncate text-[#54736b]"><b className="text-[#153d34]">{s.shipment_number}</b> · {s.client_name} → {s.destination_city}</span><span className={cn("shrink-0 rounded px-1 text-[9px] font-semibold uppercase", s.status === "delivered" ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-500")}>{t(label("shipment", s.status))}</span></li>)}
    </ul>
    <div className="mt-3 flex justify-between text-[11px] text-[#789088]"><span>{t("Charges")} <b className="text-[#153d34]">{money(freight)}</b></span>{Number(load.expense_total) > 0 && <span>{t("Expenses")} <b className="text-[#df5d2d]">{money(load.expense_total)}</b></span>}</div>
    {/* Profit = kiraya minus this trip's expenses (more detail on the Trip profit page). */}
    {Number(load.expense_total) > 0 && <p className={cn("mt-1 text-[11px] font-bold", freight - Number(load.expense_total) < 0 ? "text-rose-600" : "text-emerald-700")}>{freight - Number(load.expense_total) < 0 ? t("Loss") : t("Profit")} {money(Math.abs(freight - Number(load.expense_total)))}</p>}
    {timeLabel && <p className="mt-1 text-[10px] text-[#8ba099]">{timeLabel}</p>}
    {children && <div className="mt-3 flex items-center gap-1.5 border-t border-[#edf2ef] pt-3">{children}</div>}
  </article>;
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
    const used = weightOf(row.shipments.filter((s) => s.status !== "cancelled"));
    const fits = used + Number(shipment.cargo_weight_tons) <= Number(row.capacity_tons);
    return { value: row.id, label: `${row.load_number} · ${row.registration_number}`, description: fits ? t("{used} / {capacity} used", { used: tons(used), capacity: tons(row.capacity_tons) }) : t("No space: {used} / {capacity} used", { used: tons(used), capacity: tons(row.capacity_tons) }), disabled: !fits };
  })} className="ms-auto h-8 max-w-[150px] bg-[#f7faf9] text-[#0f5448]" containerClassName="ms-auto w-auto" />;
}

/** Create / edit load page. Mounted fresh (keyed) each time it opens, so initial state comes straight from props. */
function LoadDialog({ state, board, onClose, onSaved }: { state: { mode: "create"; preselect?: string } | { mode: "edit"; load: Load }; board: Board; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const editing = state.mode === "edit" ? state.load : null;
  const [vehicleId, setVehicleId] = useState(editing?.vehicle_id ?? "");
  const [driverId, setDriverId] = useState(editing?.driver_id ?? "");
  const [selected, setSelected] = useState<string[]>(() => editing ? editing.shipments.filter((s) => s.status === "assigned").map((s) => s.id) : state.mode === "create" && state.preselect ? [state.preselect] : []);
  const [departure, setDeparture] = useState(toLocalInput(editing?.planned_departure_at));
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [saving, setSaving] = useState(false);

  // In edit mode the load's own vehicle/driver/shipments are valid choices too.
  const vehicles = useMemo(() => editing ? [{ id: editing.vehicle_id, registration_number: editing.registration_number, make: editing.vehicle_make, model: editing.vehicle_model, vehicle_type: "", capacity_tons: editing.capacity_tons }, ...board.vehicles] : board.vehicles, [editing, board.vehicles]);
  const drivers = useMemo(() => editing ? [{ id: editing.driver_id, name: editing.driver_name, employee_code: "current" }, ...board.drivers] : board.drivers, [editing, board.drivers]);
  const candidates = useMemo(() => [...(editing?.shipments.filter((s) => s.status === "assigned") ?? []), ...board.unassigned], [editing, board.unassigned]);
  const capacity = Number(vehicles.find((v) => v.id === vehicleId)?.capacity_tons ?? 0);
  const weight = weightOf(candidates.filter((s) => selected.includes(s.id)));
  const over = capacity > 0 && weight > capacity;
  // Settings → Tracking → Automatic route optimization: suggest the smallest truck that carries the load.
  const suggestion = board.route_optimization !== false && weight > 0
    ? [...vehicles].filter((v) => Number(v.capacity_tons) >= weight).sort((a, b) => Number(a.capacity_tons) - Number(b.capacity_tons))[0]
    : undefined;

  function toggle(id: string) { setSelected((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]); }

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
      } else {
        await api.post("/api/loads", { vehicle_id: vehicleId, driver_id: driverId, shipment_ids: selected, planned_departure_at, notes: notes || null });
        toast.success(t("Load created"), { description: t("{count} shipment(s) planned on the truck", { count: selected.length }) });
      }
      onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not save load")); }
    finally { setSaving(false); }
  }

  // Opens as its own page (like New booking / Add vehicle), with a Back button.
  return <div className="space-y-6">
    <header className="flex items-center gap-3">
      <button type="button" onClick={onClose} aria-label={t("Back")} className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce8e3] bg-white text-[#45665d] transition hover:bg-[#f2f7f5]">
        <ArrowLeft size={17} className="rtl:rotate-180" />
      </button>
      <div>
        <h2 className="text-2xl font-bold tracking-[-.035em] text-[#102d27]">{editing ? t("Edit {load}", { load: editing.load_number }) : t("Create load")}</h2>
        <p className="mt-1 text-sm text-[#789088]">{t("Pick a truck and driver, then choose the shipments that travel together.")}</p>
      </div>
    </header>
    <Card className="mx-auto w-full max-w-5xl overflow-hidden border-[#dce8e3]">
        <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7">
          <CustomSelect required label={t("Vehicle")} placeholder={t("Select a truck that can carry the weight")} value={vehicleId} onValueChange={setVehicleId} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model} · ${tons(v.capacity_tons)}` }))} />
          <CustomSelect required label={t("Driver")} placeholder={t("Select an available driver")} value={driverId} onValueChange={setDriverId} options={drivers.map((d) => ({ value: d.id, label: `${d.name} · ${d.employee_code}` }))} />
          <FloatingInput type="datetime-local" label={t("Leaving time")} value={departure} onChange={(event) => setDeparture(event.target.value)} />
          <div className={cn("flex flex-col justify-center rounded-xl border px-3 py-2", over ? "border-rose-200 bg-rose-50" : "border-[#dce8e3] bg-[#f7faf9]")}>
            <div className="flex justify-between text-xs font-bold"><span className={over ? "text-rose-700" : "text-[#54736b]"}>{t("Load weight")}</span><span className={over ? "text-rose-700" : "text-[#153d34]"}>{tons(weight)} / {tons(capacity)}</span></div>
            <div className="mt-1.5 h-1.5 rounded-full bg-white"><div className={cn("h-full rounded-full", over ? "bg-rose-500" : "bg-[#0f5448]")} style={{ width: `${capacity ? Math.min(100, (weight / capacity) * 100) : 0}%` }} /></div>
          </div>
          {suggestion && suggestion.id !== vehicleId && <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 sm:col-span-2"><span>{rich(t("Best truck for {weight}: {truck} ({capacity})"), { weight: tons(weight), truck: suggestion.registration_number, capacity: tons(suggestion.capacity_tons) })}</span><button type="button" onClick={() => setVehicleId(suggestion.id)} className="rounded-lg bg-[#0f5448] px-2.5 py-1 font-bold text-white">{t("Use this truck")}</button></div>}
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-sm font-bold text-[#23463e]">{t("Shipments on this load")}</legend>
            {!candidates.length && <p className="rounded-xl border border-dashed border-[#cfdcd7] p-4 text-center text-xs text-[#789088]">{t("No pending shipments. Create a booking on the Shipments page first.")}</p>}
            <div className="max-h-[420px] space-y-2 overflow-y-auto pe-1">
              {candidates.map((s) => <label key={s.id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition", selected.includes(s.id) ? "border-[#0f5448] bg-[#edf7f4]" : "border-[#dce8e3] hover:bg-[#f7faf9]")}>
                <input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)} className="size-4 accent-[#0f5448]" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#153d34]">{s.shipment_number} · {s.client_name}</span><span className="block truncate text-xs text-[#789088]">{s.origin_city} → {s.destination_city} · {s.cargo_description}</span></span>
                <span className="shrink-0 text-end text-xs font-bold text-[#46675e]">{tons(s.cargo_weight_tons)}<span className="block text-[10px] font-semibold text-[#8ba099]">{money(s.freight_amount)}</span></span>
              </label>)}
            </div>
          </fieldset>
          <FloatingTextarea label={t("Notes for driver / office")} placeholder={t("e.g. Loading at Gate 3, call client 30 min before arrival")} containerClassName="sm:col-span-2" value={notes} onChange={(event) => setNotes(event.target.value)} />
          <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-4 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
            <button disabled={saving || !vehicleId || !driverId || (!editing && !selected.length) || over} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-semibold text-white transition hover:bg-[#0b4239] disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{editing ? t("Save load") : t("Create load")}</button>
          </div>
        </form>
    </Card>
  </div>;
}
