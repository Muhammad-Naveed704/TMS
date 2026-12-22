"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronUp, Fuel, Gauge, Layers, MapPin, Maximize2, Navigation, Phone, Radio, RefreshCw, Search, Truck, UserRound, Wrench, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { CustomSelect } from "@/components/ui/custom-select";
import type { MapStop } from "./leaflet-map";
import { PageSkeleton } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";
import { toast } from "sonner";

type TrackedVehicle = {
  id: string; registration_number: string; make: string; model: string; vehicle_type: string; capacity_tons: number;
  status: "on_route" | "available" | "maintenance" | "offline"; latitude: number | null; longitude: number | null;
  current_location: string | null; fuel_level: number; odometer_km: number; next_service_on: string | null; updated_at: string;
  gps_device_id: string | null; gps_status: "online" | "offline" | "unknown" | null; gps_fix_time: string | null; gps_speed_kmh: number | null; gps_ignition: boolean | null;
  load_id: string | null; load_number: string | null; load_status: "planned" | "in_transit" | null; origin_city: string | null; destination_city: string | null;
  planned_departure_at: string | null; departed_at: string | null; driver_name: string | null; driver_phone: string | null;
  shipment_count: number; progress: number; load_weight: number; stops: MapStop[];
};
type TrackingData = { vehicles: TrackedVehicle[]; counts: Record<"on_route" | "available" | "maintenance" | "offline", number>; live_tracking: boolean; fetched_at: string };

// Real map (OpenStreetMap via Leaflet) is client-only.
const LeafletMap = dynamic(() => import("./leaflet-map"), { ssr: false, loading: () => <div className="grid size-full place-items-center text-sm font-semibold text-(--fp-tx-789088)">{tr("Loading map…")}</div> });

const statusColor: Record<TrackedVehicle["status"], string> = { on_route: "#0f5448", available: "#0ea5e9", maintenance: "#ef6c3b", offline: "#94a3b8" };
const statusLabel: Record<TrackedVehicle["status"], string> = { on_route: label("vehicle", "on_route"), available: label("vehicle", "available"), maintenance: label("vehicle", "maintenance"), offline: label("vehicle", "offline") };
const statusTone = (s: TrackedVehicle["status"]) => (s === "on_route" ? "success" : s === "available" ? "info" : s === "maintenance" ? "warning" : "neutral");
const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";

export function TrackingWorkspace() {
  const t = useT();
  const [data, setData] = useState<TrackingData | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | TrackedVehicle["status"]>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    const vehicleId = new URLSearchParams(window.location.search).get("vehicle_id");
    if (vehicleId) setSelectedId(vehicleId);
  }, []);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const inFlight = useRef(false);
  const historyRequestRef = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  const [detailOpen, setDetailOpen] = useState(true);
  const [fitAll, setFitAll] = useState(0);
  const [history, setHistory] = useState<{ latitude: number; longitude: number; fix_time: string; speed_kmh: number | null }[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [historyTruncated, setHistoryTruncated] = useState(false);
  const [historyQueried, setHistoryQueried] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const hasGps = data?.vehicles.some((vehicle) => Boolean(vehicle.gps_device_id)) ?? false;

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      setData(await api.get<TrackingData>("/api/tracking"));
      setRefreshFailed(false);
    } catch {
      setRefreshFailed(true);
    } finally {
      inFlight.current = false;
      setLoading(false);
      setReady(true);
    }
  }, []);

  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  // Auto-refresh only when the organization has live tracking enabled (Settings → Tracking).
  useEffect(() => {
    if (!data?.live_tracking) return;
    const timer = setInterval(load, hasGps ? 10_000 : 30_000);
    return () => clearInterval(timer);
  }, [data?.live_tracking, hasGps, load]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const vehicles = useMemo(() => data?.vehicles ?? [], [data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vehicles.filter((v) => (status === "all" || v.status === status) && (!q || [v.registration_number, v.make, v.model, v.current_location, v.driver_name, v.origin_city, v.destination_city, v.load_number].some((field) => field?.toLowerCase().includes(q))));
  }, [vehicles, query, status]);
  const selected = vehicles.find((v) => v.id === selectedId) ?? null;
  const mapVehicles = selected && !filtered.some((v) => v.id === selected.id) ? [...filtered, selected] : filtered;
  const secondsAgo = data ? Math.max(0, Math.round((now - new Date(data.fetched_at).getTime()) / 1000)) : null;
  const choose = (id: string) => { historyRequestRef.current += 1; setSelectedId(id); setDetailOpen(true); setHistory([]); setHistoryCount(0); setHistoryQueried(false); setHistoryTruncated(false); setHistoryLoading(false); };
  const showHistory = async (days: number) => {
    if (!selected?.gps_device_id) return;
    const requestId = ++historyRequestRef.current;
    setHistoryLoading(true);
    setHistoryQueried(false);
    try {
      const end = new Date(); const start = new Date(end.getTime() - days * 86400000);
      const params = new URLSearchParams({ vehicle_id: selected.id, from: start.toISOString(), to: end.toISOString() });
      const points: typeof history = [];
      let offset: number | null = 0;
      while (offset !== null && offset < 50000) {
        params.set("offset", String(offset));
        const page: { positions: typeof history; next_offset: number | null } = await api.get(`/api/gps/history?${params}`);
        if (historyRequestRef.current !== requestId) return;
        points.push(...page.positions.filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude)));
        offset = page.next_offset;
      }
      setHistoryCount(points.length);
      setHistoryTruncated(offset !== null);
      setHistoryQueried(true);
      const stride = Math.max(1, Math.ceil(points.length / 8000));
      setHistory(points.filter((_, index) => index % stride === 0 || index === points.length - 1));
    } catch (error) { if (historyRequestRef.current === requestId) { setHistory([]); setHistoryCount(0); toast.error(error instanceof Error ? error.message : "Could not load GPS history"); } }
    finally { if (historyRequestRef.current === requestId) setHistoryLoading(false); }
  };
  const fitFleet = () => {
    setSelectedId(null);
    setStatus("all");
    setQuery("");
    setFitAll((value) => value + 1);
  };

  if (!ready) return <PageSkeleton kind="map" stats={0} message={t("Loading trucks")} />;
  return <div className="flex h-[calc(100dvh-108px)] min-h-[520px] gap-3 sm:h-[calc(100dvh-124px)] lg:h-[calc(100dvh-132px)]">
    <aside aria-label={t("Fleet vehicles")} className="hidden w-[270px] shrink-0 overflow-hidden rounded-2xl border border-(--fp-ln-d4e2dd) bg-surface shadow-sm lg:flex lg:flex-col 2xl:w-[300px]">
      <div className="border-b border-(--fp-ln-e2ebe8) bg-(--fp-bg-fbfdfc) p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-semibold text-(--fp-tx-163d35)"><Truck size={17} />{t("Fleet vehicles")}</h2><span className="rounded-md bg-(--fp-bg-e9f3ef) px-2 py-1 text-xs font-semibold tabular-nums text-(--fp-tx-315b4f)">{filtered.length} / {vehicles.length}</span></div>
        <div className="relative"><Search size={17} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-57776e)" /><input aria-label={t("Find vehicle, driver, city or load...")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Vehicle, driver or load")} className="h-11 w-full rounded-xl border border-(--fp-ln-d4e2dd) bg-surface ps-9 pe-8 text-sm text-(--fp-tx-183a31) outline-none transition motion-reduce:transition-none placeholder:text-(--fp-tx-637e75) focus:border-(--fp-ln-368573) focus:ring-3 focus:ring-emerald-100" />{query && <button type="button" aria-label={t("Clear search")} onClick={() => setQuery("")} className="absolute end-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-(--fp-tx-57776e) hover:bg-(--fp-bg-e9f3ef)"><X size={14} /></button>}</div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(["all", "on_route", "available", "maintenance", "offline"] as const).map((item) => <button key={item} type="button" aria-pressed={status === item} onClick={() => setStatus(item)} className={cn("min-h-8 rounded-lg px-2.5 text-xs font-bold transition motion-reduce:transition-none", status === item ? "bg-(--fp-bg-0f5448) text-white" : "bg-(--fp-bg-edf4f1) text-(--fp-tx-315b4f) hover:bg-(--fp-bg-e0ede9)")}>
            {item === "all" ? t("All ({count})", { count: vehicles.length }) : `${t(statusLabel[item])} (${data?.counts[item] ?? 0})`}
          </button>)}
        </div>
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto">
        {filtered.map((vehicle) => <button key={vehicle.id} type="button" aria-pressed={selected?.id === vehicle.id} onClick={() => choose(vehicle.id)} className={cn("flex w-full gap-2.5 border-b border-(--fp-ln-e9efec) border-s-3 p-3 text-start transition motion-reduce:transition-none", selected?.id === vehicle.id ? "border-s-(--fp-ln-0f5448) bg-(--fp-bg-eaf6f2)" : "border-s-transparent hover:bg-(--fp-bg-f3f8f6)")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: statusColor[vehicle.status] }}><Truck size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2"><strong className="text-sm text-(--fp-tx-153d34)">{vehicle.registration_number}</strong><Badge tone={statusTone(vehicle.status)}>{t(statusLabel[vehicle.status])}</Badge></span>
            <span className="mt-1 block truncate text-xs text-(--fp-tx-789088)">{vehicle.driver_name ?? t("No driver assigned")} · {vehicle.make} {vehicle.model}</span>
            <span className="mt-1 flex items-center gap-1 truncate text-xs text-(--fp-tx-54736b)"><MapPin size={12} className="shrink-0 text-(--fp-tx-9fb2ac)" />{vehicle.current_location ?? t("Location not known")}</span>
            {vehicle.load_status === "in_transit" && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><span className="block h-full rounded-full bg-(--fp-bg-0f5448)" style={{ width: `${vehicle.progress}%` }} /></span>}
          </span>
        </button>)}
        {!loading && !filtered.length && <p className="p-8 text-center text-sm font-semibold text-(--fp-tx-54736b)">{t(refreshFailed && !data ? "Could not load truck locations" : "No vehicles match.")}</p>}
      </div>
    </aside>

    <section aria-label={t("Fleet map")} className="relative isolate min-w-0 flex-1 overflow-hidden rounded-2xl border border-(--fp-ln-cbdad5) bg-(--fp-bg-eef5f2) shadow-sm">
      <LeafletMap vehicles={mapVehicles} selected={selected} onSelect={choose} fitAll={fitAll} history={history} />
      <button type="button" onClick={fitFleet} className="absolute bottom-7 start-3 z-[500] inline-flex h-10 items-center gap-2 rounded-xl border border-(--fp-ln-cbdad5) bg-surface px-3 text-xs font-bold text-(--fp-tx-25483f) shadow-md hover:bg-(--fp-bg-edf6f2)"><Maximize2 size={15} />{t("Show all trucks")}</button>

      <div className="pointer-events-none absolute inset-x-4 top-4 z-[500] flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) bg-surface/95 px-3 py-2 text-xs font-semibold text-(--fp-tx-54736b) shadow-lg backdrop-blur">
          <Radio size={15} className={refreshFailed ? "text-amber-600" : data?.live_tracking ? "text-emerald-600" : "text-slate-500"} />
          {t(refreshFailed ? "Refresh failed" : !data?.live_tracking ? "Manual refresh" : hasGps ? "GPS sync · 10 sec" : "Saved positions · 30 sec")}
          {secondsAgo != null && <span className="hidden text-(--fp-tx-54736b) sm:inline">· {t("synced {seconds}s ago", { seconds: secondsAgo })}</span>}
          <button type="button" disabled={loading} onClick={load} aria-label={t("Refresh positions")} className="ms-1 grid size-7 place-items-center rounded-lg border border-(--fp-ln-dce8e3) hover:bg-(--fp-bg-edf6f2) disabled:opacity-60"><RefreshCw size={13} className={loading ? "motion-safe:animate-spin" : ""} /></button>
        </div>
        <div className="hidden rounded-xl border border-(--fp-ln-dce8e3) bg-surface/95 px-3 py-2 text-xs font-semibold text-(--fp-tx-426259) shadow-md sm:block">
          <span className="flex items-center gap-1.5"><MapPin size={14} />{t("Last stored positions")}</span>
        </div>
      </div>

      {/* Mobile: compact selector since the side list is hidden */}
      <div className="absolute start-4 end-4 top-16 z-[500] lg:hidden">
        <CustomSelect variant="compact" aria-label={t("Select vehicle")} placeholder={t("Select a truck to see its route")} value={selected?.id ?? ""} onValueChange={choose} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${t(statusLabel[v.status])}` }))} className="h-10 bg-surface text-sm" />
      </div>

      {/* Below xl the details are a collapsible bottom sheet so the map stays visible */}
      {selected && <div className="absolute bottom-16 start-4 end-4 z-[500] xl:hidden">
        {detailOpen
          ? <div className="max-h-[55vh] overflow-y-auto rounded-[20px] border border-(--fp-ln-dce8e3) bg-surface shadow-2xl sm:ms-auto sm:w-[380px]"><VehicleDetail vehicle={selected} now={now} onClose={() => setDetailOpen(false)} onHistory={showHistory} historyCount={historyCount} historyLoading={historyLoading} historyQueried={historyQueried} historyTruncated={historyTruncated} /></div>
          : <button onClick={() => setDetailOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-(--fp-ln-dce8e3) bg-surface px-4 py-3 text-start shadow-xl sm:ms-auto sm:w-[380px]"><span className="grid size-9 place-items-center rounded-xl text-white" style={{ background: statusColor[selected.status] }}><Truck size={17} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-(--fp-tx-153d34)">{selected.registration_number}</strong><span className="block truncate text-xs text-(--fp-tx-789088)">{selected.current_location ?? "—"}</span></span><ChevronUp size={18} className="text-(--fp-tx-54736b)" /></button>}
      </div>}
    </section>

    {/* xl+: details get their own column instead of covering the map */}
    {selected && <aside aria-label={t("Vehicle details")} className="hidden w-[300px] shrink-0 overflow-y-auto rounded-2xl border border-(--fp-ln-d4e2dd) bg-surface shadow-sm xl:block 2xl:w-[330px]"><VehicleDetail vehicle={selected} now={now} onClose={() => setSelectedId(null)} onHistory={showHistory} historyCount={historyCount} historyLoading={historyLoading} historyQueried={historyQueried} historyTruncated={historyTruncated} desktop /></aside>}
  </div>;
}

function VehicleDetail({ vehicle: selected, now, onClose, onHistory, historyCount, historyLoading, historyQueried, historyTruncated, desktop }: { vehicle: TrackedVehicle; now: number; onClose?: () => void; onHistory: (days: number) => void; historyCount: number; historyLoading: boolean; historyQueried: boolean; historyTruncated: boolean; desktop?: boolean }) {
  const t = useT();
  const local = selected.origin_city && selected.origin_city === selected.destination_city;
  return <>
    <div className="flex items-center gap-3 border-b border-(--fp-ln-dce8e3) bg-(--fp-bg-f3f9f6) p-4">
      <div className="grid size-11 place-items-center rounded-2xl text-white" style={{ background: statusColor[selected.status] }}><Truck size={21} /></div>
      <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><strong className="text-(--fp-tx-153d34)">{selected.registration_number}</strong><Badge tone={statusTone(selected.status)}>{t(statusLabel[selected.status])}</Badge></div><p className="mt-1 truncate text-xs text-(--fp-tx-789088)">{selected.make} {selected.model} · {selected.vehicle_type} · {Number(selected.capacity_tons)} t</p></div>
      {onClose && <button type="button" onClick={onClose} aria-label={t(desktop ? "Close vehicle details" : "Minimise details")} className="grid size-8 shrink-0 place-items-center rounded-lg text-(--fp-tx-426259) hover:bg-(--fp-bg-e2efe9)">{desktop ? <X size={17} /> : <ChevronDown size={18} />}</button>}
    </div>
    <div className="border-b border-(--fp-ln-edf2ef) p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-(--fp-tx-8ba099)">GPS device</p>{selected.gps_device_id ? <><div className="mt-2 flex items-center justify-between gap-2 text-xs"><strong className="capitalize text-(--fp-tx-153d34)">{selected.gps_status ?? "unknown"}</strong><span className="text-(--fp-tx-54736b)">{selected.gps_speed_kmh == null ? "—" : `${Number(selected.gps_speed_kmh).toFixed(1)} km/h`} · ignition {selected.gps_ignition == null ? "—" : selected.gps_ignition ? "on" : "off"}</span></div><p className="mt-1 text-xs text-(--fp-tx-789088)">Last fix: {selected.gps_fix_time ? when(selected.gps_fix_time) : "Awaiting first position"}</p><div className="mt-3 flex gap-2"><button type="button" disabled={historyLoading} onClick={() => onHistory(1)} className="rounded-lg border border-(--fp-ln-dce8e3) px-2.5 py-1.5 text-xs font-semibold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-e9f5f1)">24h route</button><button type="button" disabled={historyLoading} onClick={() => onHistory(7)} className="rounded-lg border border-(--fp-ln-dce8e3) px-2.5 py-1.5 text-xs font-semibold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-e9f5f1)">7d route</button></div>{historyQueried && <p className="mt-2 text-xs text-(--fp-tx-54736b)">{historyCount ? `${historyCount}${historyTruncated ? "+" : ""} recorded fixes on the map` : "No GPS fixes in this period"}</p>}</> : <p className="mt-1 text-xs text-(--fp-tx-789088)">No tracker registered. Add one from Vehicles.</p>}</div>
    {selected.load_number ? <div className="border-b border-(--fp-ln-edf2ef) p-4">
      <div className="flex items-center justify-between gap-2 text-xs"><span className="flex items-center gap-1.5 font-semibold text-(--fp-tx-153d34)"><Layers size={14} className="text-(--fp-tx-9fb2ac)" />{selected.load_number}</span><span className="text-end font-bold capitalize text-(--fp-tx-54736b)">{t(label("load", selected.load_status))} · {selected.shipment_count === 1 ? t("{count} shipment", { count: 1 }) : t("{count} shipments", { count: selected.shipment_count })} · {Number(selected.load_weight)} t</span></div>
      <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-(--fp-tx-46675e)"><Navigation size={14} />{local ? t("Within {city} (local delivery)", { city: selected.origin_city }) : `${selected.origin_city} → ${selected.destination_city}`}</p>
      <div className="mt-3 flex justify-between text-[11px] font-bold text-(--fp-tx-789088)"><span>{t("Trip progress")}</span><span>{selected.progress}%</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className="h-full rounded-full bg-(--fp-bg-0f5448)" style={{ width: `${selected.progress}%` }} /></div>
      <p className="mt-2 text-[11px] text-(--fp-tx-8ba099)">{selected.load_status === "planned" ? t("Leaving time {time}", { time: when(selected.planned_departure_at) }) : t("Left {time}", { time: when(selected.departed_at) })}</p>
      {selected.stops?.length > 0 && <ol className="mt-3 space-y-1.5">{selected.stops.map((s, i) => <li key={s.shipment_number} className="rounded-lg bg-(--fp-bg-f7faf9) px-2.5 py-2 text-[11px]"><p className="font-semibold text-(--fp-tx-153d34)">{i + 1}. {s.shipment_number} · {s.client_name}</p><p className="mt-0.5 text-(--fp-tx-54736b)"><span className="font-bold text-(--fp-tx-0f5448)">A</span> {s.origin_address ?? s.origin_city} → <span className="font-bold text-(--fp-tx-df5d2d)">B</span> {s.destination_address ?? s.destination_city} <span className="capitalize text-(--fp-tx-8ba099)">· {t(label("shipment", s.status))}</span></p></li>)}</ol>}
    </div> : <p className="border-b border-(--fp-ln-edf2ef) p-4 text-xs font-semibold text-(--fp-tx-789088)">{t("Not on a trip now.")}</p>}
    <div className="grid grid-cols-2 gap-px bg-(--fp-bg-edf2ef)">
      <Info icon={UserRound} label={t("Driver")} value={selected.driver_name ?? "—"} />
      <Info icon={Phone} label={t("Driver phone")} value={selected.driver_phone ?? "—"} />
      <Info icon={MapPin} label={t("Current location")} value={selected.current_location ?? t("Location not known")} />
      <Info icon={Gauge} label={t("Km reading")} value={`${Number(selected.odometer_km).toLocaleString()} km`} />
      <div className="bg-surface p-4"><p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-(--fp-tx-8ba099)"><Fuel size={11} />{t("Fuel level")}</p><p className={cn("mt-1 text-sm font-semibold", Number(selected.fuel_level) < 25 ? "text-rose-600" : "text-(--fp-tx-0f5448)")}>{Number(selected.fuel_level)}%</p><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><div className={cn("h-full rounded-full", Number(selected.fuel_level) < 25 ? "bg-rose-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${Number(selected.fuel_level)}%` }} /></div></div>
      <Info icon={Wrench} label={t("Next service")} value={selected.next_service_on ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(selected.next_service_on)) : t("Not scheduled")} warn={!!selected.next_service_on && new Date(selected.next_service_on).getTime() < now} />
    </div>
  </>;
}

function Info({ icon: Icon, label, value, warn }: { icon: typeof Truck; label: string; value: string; warn?: boolean }) {
  return <div className="bg-surface p-4"><p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-(--fp-tx-8ba099)"><Icon size={11} />{label}</p><p className={cn("mt-1 truncate text-sm font-bold", warn ? "text-rose-600" : "text-(--fp-tx-46675e)")}>{value}</p></div>;
}
