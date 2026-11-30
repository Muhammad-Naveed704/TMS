"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronUp, Fuel, Gauge, Layers, MapPin, Maximize2, Navigation, Phone, Radio, RefreshCw, Search, Truck, UserRound, Wrench } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import type { MapStop } from "./leaflet-map";
import { PageLoader } from "@/components/ui/app-loader";

type TrackedVehicle = {
  id: string; registration_number: string; make: string; model: string; vehicle_type: string; capacity_tons: number;
  status: "on_route" | "available" | "maintenance" | "offline"; latitude: number | null; longitude: number | null;
  current_location: string | null; fuel_level: number; odometer_km: number; next_service_on: string | null; updated_at: string;
  load_id: string | null; load_number: string | null; load_status: "planned" | "in_transit" | null; origin_city: string | null; destination_city: string | null;
  planned_departure_at: string | null; departed_at: string | null; driver_name: string | null; driver_phone: string | null;
  shipment_count: number; progress: number; load_weight: number; stops: MapStop[];
};
type TrackingData = { vehicles: TrackedVehicle[]; counts: Record<"on_route" | "available" | "maintenance" | "offline", number>; live_tracking: boolean; fetched_at: string };

// Real map (OpenStreetMap via Leaflet) is client-only.
const LeafletMap = dynamic(() => import("./leaflet-map"), { ssr: false, loading: () => <div className="grid size-full place-items-center text-sm font-semibold text-[#789088]">Loading map…</div> });

const statusColor: Record<TrackedVehicle["status"], string> = { on_route: "#0f5448", available: "#0ea5e9", maintenance: "#ef6c3b", offline: "#94a3b8" };
const statusLabel: Record<TrackedVehicle["status"], string> = { on_route: "On route", available: "Available", maintenance: "Maintenance", offline: "Offline" };
const statusTone = (s: TrackedVehicle["status"]) => (s === "on_route" ? "success" : s === "available" ? "info" : s === "maintenance" ? "warning" : "neutral");
const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";

export function TrackingWorkspace() {
  const [data, setData] = useState<TrackingData | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | TrackedVehicle["status"]>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true); const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [detailOpen, setDetailOpen] = useState(true);
  const [fitAll, setFitAll] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api.get<TrackingData>("/api/tracking")); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not load fleet positions"); }
    finally { setLoading(false); setReady(true); }
  }, []);

  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  // Auto-refresh only when the organization has live tracking enabled (Settings → Tracking).
  useEffect(() => {
    if (!data?.live_tracking) return;
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [data?.live_tracking, load]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const vehicles = useMemo(() => data?.vehicles ?? [], [data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vehicles.filter((v) => (status === "all" || v.status === status) && (!q || [v.registration_number, v.make, v.model, v.current_location, v.driver_name, v.origin_city, v.destination_city, v.load_number].some((field) => field?.toLowerCase().includes(q))));
  }, [vehicles, query, status]);
  const selected = vehicles.find((v) => v.id === selectedId) ?? null;
  const secondsAgo = data ? Math.max(0, Math.round((now - new Date(data.fetched_at).getTime()) / 1000)) : null;
  const choose = (id: string) => { setSelectedId(id); setDetailOpen(true); };

  if (!ready) return <PageLoader message="Loading live fleet" />;
  return <div className="-m-4 flex h-[calc(100vh-76px)] min-h-[680px] overflow-hidden sm:-m-6 lg:-m-7">
    <aside className="hidden w-[330px] shrink-0 border-r border-[#dce8e3] bg-white lg:flex lg:flex-col">
      <div className="border-b border-[#edf2ef] p-4">
        <div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8ba099]" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find vehicle, driver, city or load..." className="h-11 w-full rounded-xl border border-[#dce8e3] bg-[#f7faf9] pl-10 pr-3 text-sm outline-none placeholder:text-[#a9bbb5] focus:border-[#66a595] focus:ring-4 focus:ring-emerald-50" /></div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(["all", "on_route", "available", "maintenance", "offline"] as const).map((item) => <button key={item} onClick={() => setStatus(item)} className={cn("h-8 rounded-lg px-2.5 text-[11px] font-bold transition", status === item ? "bg-[#0f5448] text-white" : "bg-[#f2f7f5] text-[#54736b] hover:bg-[#e8f1ee]")}>
            {item === "all" ? `All (${vehicles.length})` : `${statusLabel[item]} (${data?.counts[item] ?? 0})`}
          </button>)}
        </div>
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto">
        {filtered.map((vehicle) => <button key={vehicle.id} onClick={() => choose(vehicle.id)} className={cn("flex w-full gap-3 border-b border-[#edf2ef] p-4 text-left transition", selected?.id === vehicle.id ? "bg-emerald-50/80" : "hover:bg-[#f8fbfa]")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: statusColor[vehicle.status] }}><Truck size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2"><strong className="text-sm text-[#153d34]">{vehicle.registration_number}</strong><Badge tone={statusTone(vehicle.status)}>{statusLabel[vehicle.status]}</Badge></span>
            <span className="mt-1 block truncate text-xs text-[#789088]">{vehicle.driver_name ?? "No driver assigned"} · {vehicle.make} {vehicle.model}</span>
            <span className="mt-1 flex items-center gap-1 truncate text-xs text-[#54736b]"><MapPin size={12} className="shrink-0 text-[#ef6c3b]" />{vehicle.current_location ?? "Location unavailable"}</span>
            {vehicle.load_status === "in_transit" && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#edf3f1]"><span className="block h-full rounded-full bg-[#0f5448]" style={{ width: `${vehicle.progress}%` }} /></span>}
          </span>
        </button>)}
        {!loading && !filtered.length && <p className="p-8 text-center text-sm font-semibold text-[#789088]">No vehicles match.</p>}
      </div>
    </aside>

    <div className="relative min-w-0 flex-1 overflow-hidden bg-[#eef5f2]">
      <LeafletMap vehicles={filtered} selectedId={selected?.id ?? null} onSelect={choose} fitAll={fitAll} />
      <button onClick={() => { setSelectedId(null); setFitAll((n) => n + 1); }} className="absolute bottom-4 left-4 z-[500] inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dce8e3] bg-white px-3 text-xs font-bold text-[#45665d] shadow-lg hover:bg-[#f2f7f5]"><Maximize2 size={14} />Show all trucks</button>

      <div className="pointer-events-none absolute inset-x-4 top-4 z-[500] flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#dce8e3] bg-white/95 px-3 py-2 text-xs font-semibold text-[#54736b] shadow-lg backdrop-blur">
          <Radio size={15} className={data?.live_tracking ? "text-emerald-500" : "text-slate-400"} />
          {data?.live_tracking ? "Live · auto-refresh 30s" : "Live tracking off (Settings → Tracking)"}
          {secondsAgo != null && <span className="text-[#8ba099]">· updated {secondsAgo}s ago</span>}
          <button onClick={load} aria-label="Refresh positions" className="ml-1 grid size-7 place-items-center rounded-lg border border-[#dce8e3]"><RefreshCw size={13} className={loading ? "animate-spin" : ""} /></button>
        </div>
        <div className="pointer-events-auto hidden gap-3 rounded-xl border border-[#dce8e3] bg-white/95 px-3 py-2 text-[11px] font-bold text-[#54736b] shadow-lg sm:flex">
          {(Object.keys(statusLabel) as TrackedVehicle["status"][]).map((s) => <span key={s} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: statusColor[s] }} />{statusLabel[s]}</span>)}
        </div>
      </div>

      {/* Mobile: compact selector since the side list is hidden */}
      <div className="absolute left-4 right-4 top-16 z-[500] lg:hidden">
        <CustomSelect variant="compact" aria-label="Select vehicle" placeholder="Select a truck to see its route" value={selected?.id ?? ""} onValueChange={choose} options={vehicles.map((v) => ({ value: v.id, label: `${v.registration_number} · ${statusLabel[v.status]}` }))} className="h-10 bg-white text-sm" />
      </div>

      {/* Below xl the details are a collapsible bottom sheet so the map stays visible */}
      {selected && <div className="absolute bottom-16 left-4 right-4 z-[500] xl:hidden">
        {detailOpen
          ? <div className="max-h-[55vh] overflow-y-auto rounded-[20px] border border-[#dce8e3] bg-white shadow-2xl sm:ml-auto sm:w-[380px]"><VehicleDetail vehicle={selected} now={now} onClose={() => setDetailOpen(false)} /></div>
          : <button onClick={() => setDetailOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-[#dce8e3] bg-white px-4 py-3 text-left shadow-xl sm:ml-auto sm:w-[380px]"><span className="grid size-9 place-items-center rounded-xl text-white" style={{ background: statusColor[selected.status] }}><Truck size={17} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-[#153d34]">{selected.registration_number}</strong><span className="block truncate text-xs text-[#789088]">{selected.current_location ?? "—"}</span></span><ChevronUp size={18} className="text-[#54736b]" /></button>}
      </div>}
    </div>

    {/* xl+: details get their own column instead of covering the map */}
    <aside className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-[#dce8e3] bg-white xl:block">{selected ? <VehicleDetail vehicle={selected} now={now} /> : <div className="grid h-full place-items-center p-8 text-center"><div><MapPin size={28} className="mx-auto text-[#a8bab5]" /><p className="mt-3 text-sm font-bold text-[#54736b]">Select a truck</p><p className="mt-1 text-xs text-[#8ba099]">Click a truck on the map or in the list to zoom to it and see pickup → drop points.</p></div></div>}</aside>
  </div>;
}

function VehicleDetail({ vehicle: selected, now, onClose }: { vehicle: TrackedVehicle; now: number; onClose?: () => void }) {
  const local = selected.origin_city && selected.origin_city === selected.destination_city;
  return <>
    <div className="flex items-center gap-3 border-b border-[#edf2ef] p-4">
      <div className="grid size-11 place-items-center rounded-2xl text-white" style={{ background: statusColor[selected.status] }}><Truck size={21} /></div>
      <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><strong className="text-[#153d34]">{selected.registration_number}</strong><Badge tone={statusTone(selected.status)}>{statusLabel[selected.status]}</Badge></div><p className="mt-1 truncate text-xs text-[#789088]">{selected.make} {selected.model} · {selected.vehicle_type} · {Number(selected.capacity_tons)} t</p></div>
      {onClose && <button onClick={onClose} aria-label="Minimise details" className="grid size-8 place-items-center rounded-lg text-[#54736b] hover:bg-[#f2f7f5]"><ChevronDown size={18} /></button>}
    </div>
    {selected.load_number ? <div className="border-b border-[#edf2ef] p-4">
      <div className="flex items-center justify-between gap-2 text-xs"><span className="flex items-center gap-1.5 font-black text-[#153d34]"><Layers size={14} className="text-[#ef6c3b]" />{selected.load_number}</span><span className="text-right font-bold capitalize text-[#54736b]">{selected.load_status?.replace("_", " ")} · {selected.shipment_count} shipment{selected.shipment_count === 1 ? "" : "s"} · {Number(selected.load_weight)} t</span></div>
      <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-[#46675e]"><Navigation size={14} />{local ? `Within ${selected.origin_city} (local delivery)` : `${selected.origin_city} → ${selected.destination_city}`}</p>
      <div className="mt-3 flex justify-between text-[11px] font-bold text-[#789088]"><span>Trip progress</span><span>{selected.progress}%</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#edf3f1]"><div className="h-full rounded-full bg-[#0f5448]" style={{ width: `${selected.progress}%` }} /></div>
      <p className="mt-2 text-[11px] text-[#8ba099]">{selected.load_status === "planned" ? `Planned departure ${when(selected.planned_departure_at)}` : `Departed ${when(selected.departed_at)}`}</p>
      {selected.stops?.length > 0 && <ol className="mt-3 space-y-1.5">{selected.stops.map((s, i) => <li key={s.shipment_number} className="rounded-lg bg-[#f7faf9] px-2.5 py-2 text-[11px]"><p className="font-black text-[#153d34]">{i + 1}. {s.shipment_number} · {s.client_name}</p><p className="mt-0.5 text-[#54736b]"><span className="font-bold text-[#0f5448]">A</span> {s.origin_address ?? s.origin_city} → <span className="font-bold text-[#df5d2d]">B</span> {s.destination_address ?? s.destination_city} <span className="capitalize text-[#8ba099]">· {s.status.replace("_", " ")}</span></p></li>)}</ol>}
    </div> : <p className="border-b border-[#edf2ef] p-4 text-xs font-semibold text-[#789088]">Not on a load right now.</p>}
    <div className="grid grid-cols-2 gap-px bg-[#edf2ef]">
      <Info icon={UserRound} label="Driver" value={selected.driver_name ?? "—"} />
      <Info icon={Phone} label="Driver phone" value={selected.driver_phone ?? "—"} />
      <Info icon={MapPin} label="Current location" value={selected.current_location ?? "Unavailable"} />
      <Info icon={Gauge} label="Odometer" value={`${Number(selected.odometer_km).toLocaleString()} km`} />
      <div className="bg-white p-4"><p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#8ba099]"><Fuel size={11} />Fuel level</p><p className={cn("mt-1 text-sm font-black", Number(selected.fuel_level) < 25 ? "text-rose-600" : "text-[#0f5448]")}>{Number(selected.fuel_level)}%</p><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#edf3f1]"><div className={cn("h-full rounded-full", Number(selected.fuel_level) < 25 ? "bg-rose-500" : "bg-[#0f5448]")} style={{ width: `${Number(selected.fuel_level)}%` }} /></div></div>
      <Info icon={Wrench} label="Next service" value={selected.next_service_on ? new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(selected.next_service_on)) : "Not scheduled"} warn={!!selected.next_service_on && new Date(selected.next_service_on).getTime() < now} />
    </div>
  </>;
}

function Info({ icon: Icon, label, value, warn }: { icon: typeof Truck; label: string; value: string; warn?: boolean }) {
  return <div className="bg-white p-4"><p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#8ba099]"><Icon size={11} />{label}</p><p className={cn("mt-1 truncate text-sm font-bold", warn ? "text-rose-600" : "text-[#46675e]")}>{value}</p></div>;
}
