"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { resolvePoint } from "@/lib/geo";
import { api } from "@/lib/api-client";
import { useT } from "@/components/i18n/language-provider";

type Point = [number, number];
export type MapStop = {
  shipment_number: string; client_name: string; status: string;
  origin_city: string; origin_address: string | null;
  destination_city: string; destination_address: string | null;
};
export type MapVehicle = {
  id: string; registration_number: string;
  status: "on_route" | "available" | "maintenance" | "offline";
  latitude: number | null; longitude: number | null; load_id: string | null;
  origin_city: string | null; destination_city: string | null; stops: MapStop[];
};
type Waypoint = { point: Point; label: string; kind: "Pickup" | "Drop" };
type Road = { status: "ready"; points: Point[]; distanceKm: number; durationMinutes: number }
  | { status: "unconfigured" | "unavailable" };

export const vehicleColors = { on_route: "#08745c", available: "#147fc4", maintenance: "#cf531d", offline: "#64748b" };
const pakistan: L.LatLngBoundsExpression = [[23.6, 60.8], [37.1, 77.8]];
const truckIcon = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h12v11H3zM15 10h4l3 4v3h-7"/><circle cx="7" cy="18" r="2" fill="currentColor"/><circle cx="18" cy="18" r="2" fill="currentColor"/></svg>';

export function vehiclePoint(vehicle?: MapVehicle | null): Point | null {
  if (vehicle?.latitude == null || vehicle.longitude == null) return null;
  const lat = Number(vehicle.latitude);
  const lng = Number(vehicle.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

function plannedStops(vehicle: MapVehicle | null): Waypoint[] {
  if (!vehicle?.load_id) return [];
  const endpoints = (kind: Waypoint["kind"], places: { city: string | null; address?: string | null }[]) => {
    const seen = new Set<string>();
    const markers: Waypoint[] = [];
    for (const { city, address } of places) {
      const point = resolvePoint(city, address);
      if (!point || seen.has(point.join(","))) continue;
      seen.add(point.join(","));
      markers.push({ point, label: address || city || "", kind });
    }
    return markers;
  };
  const pickups = endpoints("Pickup", vehicle.stops.map((stop) => ({ city: stop.origin_city, address: stop.origin_address })));
  const drops = endpoints("Drop", vehicle.stops.map((stop) => ({ city: stop.destination_city, address: stop.destination_address })));
  return [
    ...(pickups.length ? pickups : endpoints("Pickup", [{ city: vehicle.origin_city }])),
    ...(drops.length ? drops : endpoints("Drop", [{ city: vehicle.destination_city }])),
  ];
}

function pin(content: string, color: string, size: number, active = false) {
  return L.divIcon({
    className: "fleet-marker-shell",
    html: `<span class="fleet-marker ${active ? "fleet-marker-active" : ""}" style="--marker-color:${color}">${content}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2],
  });
}

const truckPins = Object.fromEntries(Object.entries(vehicleColors).map(([status, color]) => [
  status, [pin(truckIcon, color, 31), pin(truckIcon, color, 40, true)],
])) as Record<MapVehicle["status"], [L.DivIcon, L.DivIcon]>;

function Camera({ selectedId, selection, points, fitAll }: {
  selectedId: string | null; selection: Point[]; points: Point[]; fitAll: number;
}) {
  const map = useMap();
  const lastFit = useRef("");
  useEffect(() => {
    const key = selectedId ? `vehicle:${selectedId}:${Boolean(selection.length)}` : `fleet:${fitAll}`;
    if (lastFit.current === key) return;
    lastFit.current = key;
    const target = selectedId && selection.length ? selection : points;
    map.stop();
    if (target.length) map.fitBounds(L.latLngBounds(target), { padding: [48, 72], maxZoom: selectedId ? 13 : 8 });
    else map.fitBounds(pakistan);
  }, [fitAll, map, points, selectedId, selection]);

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function ZoomTools({ point }: { point: Point | null }) {
  const map = useMap();
  const t = useT();
  return <div className="fleet-map-tools">
    <button type="button" aria-label={t("Zoom in")} title={t("Zoom in")} onClick={() => map.zoomIn()}><Plus size={17} /></button>
    <button type="button" aria-label={t("Zoom out")} title={t("Zoom out")} onClick={() => map.zoomOut()}><Minus size={17} /></button>
    {point && <button type="button" aria-label={t("Center on vehicle")} title={t("Center on vehicle")} onClick={() => map.setView(point, Math.max(map.getZoom(), 11))}><LocateFixed size={17} /></button>}
  </div>;
}

export default function LeafletMap({ vehicles, selected, onSelect, fitAll, history = [] }: {
  vehicles: MapVehicle[]; selected: MapVehicle | null; onSelect: (id: string) => void; fitAll: number;
  history?: { latitude: number; longitude: number }[];
}) {
  const t = useT();
  const stops = useMemo(() => plannedStops(selected), [selected]);
  const point = vehiclePoint(selected);
  const historyPoints: Point[] = history.filter((entry) => Number.isFinite(entry.latitude) && Number.isFinite(entry.longitude)).map((entry) => [entry.latitude, entry.longitude]);
  const routePoints = stops.map((stop) => stop.point).filter((stop, index, points) =>
    index === 0 || stop.join(",") !== points[index - 1].join(",")
  );
  const routeKey = routePoints.length >= 2 && routePoints.length <= 25 ? JSON.stringify(routePoints) : "";
  const [road, setRoad] = useState<{ key: string; result: Road } | null>(null);
  useEffect(() => {
    if (!routeKey) return;
    let cancelled = false;
    api.post<Road>("/api/tracking/road-route", { stops: JSON.parse(routeKey) })
      .then((result) => { if (!cancelled) setRoad({ key: routeKey, result }); })
      .catch(() => { if (!cancelled) setRoad({ key: routeKey, result: { status: "unavailable" } }); });
    return () => { cancelled = true; };
  }, [routeKey]);

  const result = routeKey && road?.key === routeKey ? road.result : null;
  const points = vehicles.flatMap((vehicle) => {
    const position = vehiclePoint(vehicle);
    return position ? [position] : [];
  });
  const status = !routeKey ? "Road route needs two to 25 mapped stops"
    : !result ? "Loading road route…"
      : result.status === "unconfigured" ? "Road routing is not configured" : "Road route unavailable";

  return <>
    <MapContainer bounds={pakistan} className="fleet-map keep-ltr size-full" zoomControl={false} scrollWheelZoom attributionControl>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <Camera selectedId={selected?.id ?? null} selection={historyPoints.length ? historyPoints : [...(point ? [point] : []), ...routePoints]} fitAll={fitAll} points={points} />
      <ZoomTools point={point} />
      {historyPoints.length >= 2 && <Polyline positions={historyPoints} pathOptions={{ color: "#f06430", weight: 5, opacity: 0.95, interactive: false }} />}
      {!historyPoints.length && result?.status === "ready" && <>
        <Polyline positions={result.points} pathOptions={{ color: "#ffffff", weight: 9, opacity: 0.95, interactive: false }} />
        <Polyline positions={result.points} pathOptions={{ color: "#1465d4", weight: 5, opacity: 0.95, interactive: false }} />
      </>}
      {stops.map(({ point, label, kind }, i) => (
        <Marker key={`${kind}-${i}`} position={point} icon={pin(kind === "Pickup" ? "P" : "D", kind === "Pickup" ? "#174266" : "#c74619", 25)} title={`${t(kind)} · ${label}`}>
          <Tooltip direction="top">{t(kind)} · {label}</Tooltip>
        </Marker>
      ))}
      {vehicles.map((vehicle) => {
        const position = vehiclePoint(vehicle);
        if (!position) return null;
        const active = vehicle.id === selected?.id;
        return <Marker key={vehicle.id} position={position} icon={truckPins[vehicle.status][active ? 1 : 0]}
          title={vehicle.registration_number} alt={vehicle.registration_number} zIndexOffset={active ? 1000 : 0}
          eventHandlers={{ click: () => onSelect(vehicle.id) }}>
          <Tooltip direction="top" permanent={active} className="fleet-vehicle-tooltip">{vehicle.registration_number}</Tooltip>
        </Marker>;
      })}
    </MapContainer>
    {selected?.load_id && !historyPoints.length && <div className="absolute inset-x-3 top-[7.25rem] z-[500] w-fit max-w-[calc(100%-1.5rem)] rounded-xl border border-(--fp-ln-cfddd9) bg-surface px-3 py-2 text-xs font-semibold text-(--fp-tx-264841) shadow-md lg:top-[4.6rem]" role="status">
      {result?.status === "ready"
        ? <><span className="me-2 inline-block h-1 w-5 rounded bg-(--fp-bg-1465d4) align-middle" />{t("Planned road route")} · {Math.round(result.distanceKm).toLocaleString()} km · {Math.round(result.durationMinutes)} min {t("estimated")}</>
        : t(status)}
      {!!stops.length && <span className="mt-0.5 block font-normal text-(--fp-tx-526e67)">{t("Stop pins use area or city coordinates")}</span>}
    </div>}
  </>;
}
