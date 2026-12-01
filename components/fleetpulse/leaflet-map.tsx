"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { resolvePoint } from "@/lib/geo";
import { useT } from "@/components/i18n/language-provider";

export type MapStop = { shipment_number: string; client_name: string; status: string; origin_city: string; origin_address: string | null; destination_city: string; destination_address: string | null };
export type MapVehicle = {
  id: string; registration_number: string; status: "on_route" | "available" | "maintenance" | "offline";
  latitude: number | null; longitude: number | null; load_status: "planned" | "in_transit" | null;
  origin_city: string | null; destination_city: string | null; stops?: MapStop[];
};

const statusColor: Record<MapVehicle["status"], string> = { on_route: "#0f5448", available: "#0ea5e9", maintenance: "#ef6c3b", offline: "#94a3b8" };
const PAKISTAN: L.LatLngBoundsExpression = [[23.6, 60.8], [37.1, 77.8]];

const pin = (letter: string, color: string) => L.divIcon({
  className: "",
  html: `<div style="display:grid;place-items:center;width:26px;height:26px;border-radius:9px;background:${color};color:#fff;font:800 12px system-ui;border:2px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.25)">${letter}</div>`,
  iconSize: [26, 26], iconAnchor: [13, 13],
});

/** Route for the selected vehicle only: pickup(s) → truck (travelled, solid) → drop(s) (remaining, dashed). */
function useRoute(vehicle: MapVehicle | null) {
  return useMemo(() => {
    if (!vehicle || vehicle.latitude == null || vehicle.longitude == null) return null;
    const truck: [number, number] = [Number(vehicle.latitude), Number(vehicle.longitude)];
    const stops = vehicle.stops ?? [];
    const pickups = stops.map((s) => ({ point: resolvePoint(s.origin_city, s.origin_address), label: s.origin_address ?? s.origin_city, stop: s })).filter((p) => p.point) as { point: [number, number]; label: string; stop: MapStop }[];
    const drops = stops.map((s) => ({ point: resolvePoint(s.destination_city, s.destination_address), label: s.destination_address ?? s.destination_city, stop: s })).filter((p) => p.point) as { point: [number, number]; label: string; stop: MapStop }[];
    if (!pickups.length && vehicle.origin_city) { const p = resolvePoint(vehicle.origin_city); if (p) pickups.push({ point: p, label: vehicle.origin_city, stop: null as never }); }
    if (!drops.length && vehicle.destination_city) { const p = resolvePoint(vehicle.destination_city); if (p) drops.push({ point: p, label: vehicle.destination_city, stop: null as never }); }
    const started = vehicle.load_status === "in_transit";
    return { truck, pickups, drops, started };
  }, [vehicle]);
}

function Camera({ vehicle, route, fitAll, points }: { vehicle: MapVehicle | null; route: ReturnType<typeof useRoute>; fitAll: number; points: [number, number][] }) {
  const map = useMap();
  // Zoom to the selected truck and its stops (local trips end up at street level).
  useEffect(() => {
    if (!vehicle || vehicle.latitude == null) return;
    const pts: [number, number][] = route ? [route.truck, ...route.pickups.map((p) => p.point), ...route.drops.map((p) => p.point)] : [[Number(vehicle.latitude), Number(vehicle.longitude)]];
    if (pts.length === 1) map.flyTo(pts[0], 12, { duration: 0.8 });
    else map.flyToBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 13, duration: 0.8 });
  }, [vehicle, route, map]);
  // "Fit to fleet" button.
  useEffect(() => {
    if (!fitAll) return;
    if (points.length) map.flyToBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 7, duration: 0.8 });
    else map.flyToBounds(PAKISTAN, { duration: 0.8 });
  }, [fitAll, points, map]);
  return null;
}

export default function LeafletMap({ vehicles, selectedId, onSelect, fitAll }: { vehicles: MapVehicle[]; selectedId: string | null; onSelect: (id: string) => void; fitAll: number }) {
  const t = useT();
  const selected = vehicles.find((v) => v.id === selectedId) ?? null;
  const route = useRoute(selected);
  const points = useMemo(() => vehicles.filter((v) => v.latitude != null && v.longitude != null).map((v) => [Number(v.latitude), Number(v.longitude)] as [number, number]), [vehicles]);

  return <MapContainer bounds={PAKISTAN} className="keep-ltr size-full" zoomControl={false} attributionControl preferCanvas>
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={18} />
    <Camera vehicle={selected} route={route} fitAll={fitAll} points={points} />

    {route && <>
      {route.pickups.map((p) => <Polyline key={`a-${p.label}`} positions={[p.point, route.started ? route.truck : route.drops[0]?.point ?? route.truck]} pathOptions={{ color: "#0f5448", weight: 4, opacity: route.started ? 0.85 : 0.4 }} />)}
      {route.drops.map((d) => <Polyline key={`b-${d.label}`} positions={[route.truck, d.point]} pathOptions={{ color: "#ef6c3b", weight: 4, opacity: 0.9, dashArray: "8 8" }} />)}
      {route.pickups.map((p, i) => <Marker key={`pa-${p.label}-${i}`} position={p.point} icon={pin("A", "#0f5448")}><Tooltip direction="top" offset={[0, -12]} permanent className="!rounded-lg !border-0 !px-2 !py-0.5 !text-[11px] !font-bold !shadow">{t("Pickup")} · {p.label}</Tooltip></Marker>)}
      {route.drops.map((d, i) => <Marker key={`pb-${d.label}-${i}`} position={d.point} icon={pin(route.drops.length > 1 ? String(i + 1) : "B", "#ef6c3b")}><Tooltip direction="top" offset={[0, -12]} permanent className="!rounded-lg !border-0 !px-2 !py-0.5 !text-[11px] !font-bold !shadow">{t("Drop")} · {d.label}</Tooltip></Marker>)}
    </>}

    {vehicles.filter((v) => v.latitude != null && v.longitude != null).map((v) => {
      const active = v.id === selectedId;
      return <CircleMarker key={v.id} center={[Number(v.latitude), Number(v.longitude)]} radius={active ? 11 : 7}
        pathOptions={{ color: "#ffffff", weight: 3, fillColor: active ? "#102d27" : statusColor[v.status], fillOpacity: 1 }}
        eventHandlers={{ click: () => onSelect(v.id) }}>
        <Tooltip direction="top" offset={[0, -8]} permanent={active} className="!rounded-lg !px-2 !py-0.5 !text-[11px] !font-black">{v.registration_number}</Tooltip>
      </CircleMarker>;
    })}
  </MapContainer>;
}
