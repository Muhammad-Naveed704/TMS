"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, CircleDot, Layers, MapPin, Package, RefreshCw, Scissors, Sparkles, Truck, UserRound, Users, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { useT } from "@/components/i18n/language-provider";

type FreeTruck = { id: string; registration_number: string; make: string; model: string; capacity_tons: number | string };
type FreeDriver = { id: string; name: string; employee_code: string };
type PlannedTrip = { id: string; load_number: string; origin_city: string; destination_city: string; registration_number: string; driver_name: string; capacity_tons: number | string; used_tons: number | string; shipment_count: number };
type ManifestItem = { id: string; description: string; weight_tons: number | string; station_id: string };
type AssignOptions = { shipment: { cargo_weight_tons: number | string; cargo_manifest?: ManifestItem[] }; trucks: FreeTruck[]; drivers: FreeDriver[]; planned_trips: PlannedTrip[] };
export type AssignTarget = { id: string; shipment_number: string; consignment_number: string; client_name: string; origin_city: string; destination_city: string; freight_amount: number };

const tons = (value: number | string | null | undefined) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;
const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value ?? 0));
const round6 = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

/**
 * Assign a booking to a truck. Two ways:
 *  - New truck: pick a free truck + driver → a new trip is made for this booking.
 *  - Share a planned truck: put it on a trip that is already planned from the same city and still has space.
 * If the booking is heavier than the truck, send part now; the rest stays waiting for another truck.
 */
export function AssignTruckDialog({ shipment, onClose, onAssigned }: { shipment: AssignTarget; onClose: () => void; onAssigned: (mode: "new" | "trip") => void }) {
  const t = useT();
  const [options, setOptions] = useState<AssignOptions | null>(null);
  const [mode, setMode] = useState<"new" | "trip">("new");
  const [vehicleId, setVehicleId] = useState(""); const [driverId, setDriverId] = useState(""); const [tripId, setTripId] = useState("");
  const [partial, setPartial] = useState(false); const [partWeight, setPartWeight] = useState("");
  const [splitByItem, setSplitByItem] = useState(false); const [itemWeights, setItemWeights] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Kept in a ref so a new onClose from the parent never reloads the options (and resets the picks).
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    let alive = true;
    api.get<AssignOptions>(`/api/shipments/${shipment.id}/assign`)
      .then((result) => {
        if (!alive) return;
        setOptions(result);
        const weight = Number(result.shipment.cargo_weight_tons ?? 0);
        const fitsTrip = result.planned_trips.some((trip) => Number(trip.capacity_tons) - Number(trip.used_tons) > 0 && weight > 0);
        if (!result.trucks.length && fitsTrip) setMode("trip");
        // Best fit: the smallest free truck that carries the whole booking.
        const best = [...result.trucks].filter((tr) => Number(tr.capacity_tons) >= weight).sort((a, b) => Number(a.capacity_tons) - Number(b.capacity_tons))[0];
        if (best) setVehicleId(best.id);
        if (result.drivers.length === 1) setDriverId(result.drivers[0].id);
      })
      .catch((error) => { if (!alive) return; toast.error(error instanceof Error ? error.message : t("Could not load free trucks and drivers")); closeRef.current(); });
    return () => { alive = false; };
  }, [shipment.id, t]);

  const weight = Number(options?.shipment.cargo_weight_tons ?? 0);
  const manifest = options?.shipment.cargo_manifest ?? [];
  const truck = options?.trucks.find((row) => row.id === vehicleId);
  const trip = options?.planned_trips.find((row) => row.id === tripId);
  const space = mode === "new" ? Number(truck?.capacity_tons ?? 0) : Math.max(0, Number(trip?.capacity_tons ?? 0) - Number(trip?.used_tons ?? 0));
  const picked = mode === "new" ? Boolean(truck) : Boolean(trip);
  // Whole booking unless the user splits it (or it does not fit, then the most that fits is suggested).
  const itemTotal = round6(Object.values(itemWeights).reduce((sum, value) => sum + Number(value || 0), 0));
  const sending = splitByItem ? itemTotal : partial ? Number(partWeight || 0) : weight;
  const tooHeavy = picked && sending > space + 0.000001;
  const left = round6(Math.max(0, weight - sending));
  const bestId = useMemo(() => options ? [...options.trucks].filter((tr) => Number(tr.capacity_tons) >= weight).sort((a, b) => Number(a.capacity_tons) - Number(b.capacity_tons))[0]?.id : undefined, [options, weight]);
  const trucksSorted = useMemo(() => options ? [...options.trucks].sort((a, b) => {
    const fa = Number(a.capacity_tons) >= weight ? 0 : 1; const fb = Number(b.capacity_tons) >= weight ? 0 : 1;
    return fa - fb || (fa === 0 ? Number(a.capacity_tons) - Number(b.capacity_tons) : Number(b.capacity_tons) - Number(a.capacity_tons));
  }) : [], [options, weight]);
  const canAssign = Boolean(options) && picked && sending > 0 && sending <= weight + 0.000001 && !tooHeavy && (mode === "trip" || Boolean(driverId));

  function pickTruck(id: string) {
    setVehicleId(id);
    const cap = Number(options?.trucks.find((row) => row.id === id)?.capacity_tons ?? 0);
    if (!splitByItem) { if (weight > cap) { setPartial(true); setPartWeight(String(round6(cap))); } else { setPartial(false); setPartWeight(""); } }
  }
  function pickTrip(id: string) {
    setTripId(id);
    const row = options?.planned_trips.find((p) => p.id === id);
    const free = Math.max(0, Number(row?.capacity_tons ?? 0) - Number(row?.used_tons ?? 0));
    if (!splitByItem) { if (weight > free) { setPartial(true); setPartWeight(String(round6(free))); } else { setPartial(false); setPartWeight(""); } }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canAssign) return;
    setSaving(true);
    try {
      const parts = splitByItem ? { item_weights: Object.entries(itemWeights).filter(([, value]) => Number(value) > 0).map(([item_id, value]) => ({ item_id, weight_tons: Number(value) })) } : {};
      const body = mode === "trip" ? { load_id: tripId, weight_tons: sending, ...parts } : { driver_id: driverId, vehicle_id: vehicleId, weight_tons: sending, ...parts };
      await api.post(`/api/shipments/${shipment.id}/assign`, body);
      toast.success(mode === "trip" ? t("Added to {trip}", { trip: trip?.load_number ?? "" }) : t("Truck assigned"), { description: left > 0 ? t("{left} is still waiting for another truck", { left: tons(left) }) : shipment.shipment_number });
      onAssigned(mode);
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not assign")); }
    finally { setSaving(false); }
  }

  const driver = options?.drivers.find((d) => d.id === driverId);
  const planned = options?.planned_trips ?? [];

  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/55 backdrop-blur-sm" />
      <Dialog.Content className="fixed inset-x-2 top-[3vh] z-50 mx-auto flex max-h-[94vh] max-w-[760px] flex-col overflow-hidden rounded-[24px] bg-(--fp-bg-f4f8f6) shadow-2xl outline-none sm:inset-x-6">
        {/* header with the booking */}
        <div className="bg-gradient-to-r from-(--fp-bg-0f5448) to-(--fp-bg-14705f) px-5 py-4 text-white sm:px-6">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15"><Truck size={20} /></span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-lg font-bold">{t("Assign truck & driver")}</Dialog.Title>
              <Dialog.Description className="mt-0.5 truncate text-xs text-white/75">{shipment.shipment_number} · {shipment.client_name}</Dialog.Description>
            </div>
            <Dialog.Close aria-label={t("Close")} className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={17} /></Dialog.Close>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/10 px-2 py-2"><p className="text-[10px] uppercase tracking-[.08em] text-white/60">{t("Route")}</p><p className="mt-0.5 truncate text-sm font-bold">{shipment.origin_city} → {shipment.destination_city}</p></div>
            <div className="rounded-xl bg-white/10 px-2 py-2"><p className="text-[10px] uppercase tracking-[.08em] text-white/60">{t("Weight")}</p><p className="mt-0.5 text-sm font-bold">{options ? tons(weight) : "…"}</p></div>
            <div className="rounded-xl bg-white/10 px-2 py-2"><p className="text-[10px] uppercase tracking-[.08em] text-white/60">{t("Charges")}</p><p className="mt-0.5 truncate text-sm font-bold">{Number(shipment.freight_amount) > 0 ? money(shipment.freight_amount) : t("Not set")}</p></div>
          </div>
        </div>

        {!options ? <p className="flex items-center justify-center gap-2 py-16 text-sm font-semibold text-(--fp-tx-789088)"><RefreshCw size={16} className="animate-spin" />{t("Loading free trucks and drivers…")}</p>
        : <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {/* how to send */}
            <div role="radiogroup" aria-label={t("How to send this booking")} className="grid gap-2 sm:grid-cols-2">
              {([
                { key: "new" as const, icon: Truck, title: t("Send on a new truck"), text: t("Pick a free truck and driver. A new trip is made for this booking."), off: false, note: options.trucks.length ? t("{count} trucks free", { count: options.trucks.length }) : t("No truck free right now") },
                { key: "trip" as const, icon: Users, title: t("Share a planned truck"), text: t("Put it on a truck that is already planned from {city} and has space.", { city: shipment.origin_city }), off: !planned.length, note: planned.length ? t("{count} planned trucks", { count: planned.length }) : t("No planned truck from {city}", { city: shipment.origin_city }) },
              ]).map((opt) => { const on = mode === opt.key; return <button key={opt.key} type="button" role="radio" aria-checked={on} disabled={opt.off} onClick={() => setMode(opt.key)}
                className={cn("relative flex items-start gap-3 rounded-2xl border-2 bg-surface p-3.5 text-start transition disabled:cursor-not-allowed disabled:opacity-55", on ? "border-(--fp-ln-0f5448) shadow-sm" : "border-(--fp-ln-dce8e3) hover:border-(--fp-ln-9ebdb2)")}>
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", on ? "bg-(--fp-bg-0f5448) text-white" : "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)")}><opt.icon size={18} /></span>
                <span className="min-w-0"><span className="block text-sm font-bold text-(--fp-tx-153d34)">{opt.title}</span><span className="mt-0.5 block text-[11px] leading-snug text-(--fp-tx-789088)">{opt.text}</span><span className={cn("mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold", opt.off ? "bg-slate-100 text-slate-500" : "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)")}>{opt.note}</span></span>
                {on && <span className="absolute end-3 top-3 grid size-5 place-items-center rounded-full bg-(--fp-bg-0f5448) text-white"><Check size={12} /></span>}
              </button>; })}
            </div>

            {mode === "new" ? <>
              <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-bold text-(--fp-tx-153d34)"><Truck size={15} />{t("Pick a truck")}<span className="ms-auto text-[11px] font-semibold text-(--fp-tx-8ba099)">{t("Best fit first")}</span></p>
                {trucksSorted.length ? <div className="grid max-h-[260px] gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
                  {trucksSorted.map((row) => { const cap = Number(row.capacity_tons); const fits = cap >= weight; const on = vehicleId === row.id; const pct = Math.min(100, Math.round((Math.min(weight, cap) / Math.max(cap, 0.01)) * 100));
                    return <button key={row.id} type="button" onClick={() => pickTruck(row.id)} className={cn("relative rounded-xl border-[1.5px] p-3 text-start transition", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-f0f8f5)" : "border-(--fp-ln-e1ebe7) hover:border-(--fp-ln-9ebdb2)")}>
                      <span className="flex items-center gap-2"><span className="font-mono text-sm font-black tracking-wide text-(--fp-tx-153d34)">{row.registration_number}</span>
                        {row.id === bestId && <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 ring-1 ring-emerald-200"><Sparkles size={9} />{t("Best fit")}</span>}
                        {!fits && <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200">{t("Part only")}</span>}
                        {on && <Check size={15} className="ms-auto text-(--fp-tx-0f5448)" />}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-(--fp-tx-8ba099)">{row.make} {row.model} · {tons(cap)}</span>
                      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><span className={cn("block h-full rounded-full", fits ? "bg-(--fp-bg-0f5448)" : "bg-amber-500")} style={{ width: `${pct}%` }} /></span>
                      <span className="mt-1 block text-[10px] font-semibold text-(--fp-tx-789088)">{fits ? t("{pct}% full with this booking", { pct }) : t("Carries {cap} of {weight}", { cap: tons(cap), weight: tons(weight) })}</span>
                    </button>; })}
                </div> : <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800">{t("All trucks are busy.")}{planned.length ? ` ${t("Share a planned truck instead.")}` : ""}</p>}
              </section>
              <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-bold text-(--fp-tx-153d34)"><UserRound size={15} />{t("Pick a driver")}</p>
                <CustomSelect required label={t("Free driver")} placeholder={options.drivers.length ? t("Select a driver") : t("No free driver right now")} disabled={!options.drivers.length} value={driverId} onValueChange={setDriverId} options={options.drivers.map((d) => ({ value: d.id, label: d.name, description: d.employee_code }))} />
              </section>
            </> : <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4">
              <p className="mb-1 flex items-center gap-2 text-sm font-bold text-(--fp-tx-153d34)"><Layers size={15} />{t("Pick a planned truck")}</p>
              <p className="mb-3 text-[11px] text-(--fp-tx-8ba099)">{t("These trucks are planned from {city} and have not left yet. The booking rides with the other shipments.", { city: shipment.origin_city })}</p>
              <div className="grid max-h-[300px] gap-2 overflow-y-auto pe-1">
                {planned.map((row) => { const cap = Number(row.capacity_tons); const used = Number(row.used_tons); const free = Math.max(0, cap - used); const on = tripId === row.id; const usedPct = Math.min(100, Math.round((used / Math.max(cap, 0.01)) * 100)); const addPct = Math.min(100 - usedPct, Math.round((Math.min(weight, free) / Math.max(cap, 0.01)) * 100));
                  return <button key={row.id} type="button" disabled={free <= 0} onClick={() => pickTrip(row.id)} className={cn("rounded-xl border-[1.5px] p-3 text-start transition disabled:cursor-not-allowed disabled:opacity-50", on ? "border-(--fp-ln-0f5448) bg-(--fp-bg-f0f8f5)" : "border-(--fp-ln-e1ebe7) hover:border-(--fp-ln-9ebdb2)")}>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-sm text-(--fp-tx-153d34)">{row.load_number}</b><span className="font-mono text-xs font-bold text-(--fp-tx-31584f)">{row.registration_number}</span><span className="text-xs text-(--fp-tx-789088)">{row.driver_name}</span>{on && <Check size={15} className="ms-auto text-(--fp-tx-0f5448)" />}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-[11px] text-(--fp-tx-54736b)"><CircleDot size={11} className="text-(--fp-tx-0f5448)" />{row.origin_city}<span className="text-(--fp-tx-b8cec7)">→</span><MapPin size={11} className="text-(--fp-tx-ef6c3b)" />{row.destination_city}<span className="ms-auto">{t("{count} shipments", { count: row.shipment_count })}</span></span>
                    <span className="mt-2 flex h-2 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><span className="h-full bg-(--fp-bg-9ebdb2)" style={{ width: `${usedPct}%` }} />{on && <span className="h-full bg-(--fp-bg-0f5448)" style={{ width: `${addPct}%` }} />}</span>
                    <span className="mt-1 block text-[10px] font-semibold text-(--fp-tx-789088)">{free > 0 ? t("{free} free of {cap}", { free: tons(free), cap: tons(cap) }) : t("Full")}</span>
                  </button>; })}
              </div>
            </section>}

            {/* how much */}
            {picked && <section className="rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-(--fp-tx-153d34)"><Package size={15} />{t("How much goes on this truck?")}</p>
              {!splitByItem && <div className="inline-flex rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) p-1 text-xs font-bold">
                <button type="button" disabled={weight > space + 0.000001} onClick={() => { setPartial(false); setPartWeight(""); }} className={cn("rounded-lg px-3 py-1.5 disabled:opacity-40", !partial ? "bg-(--fp-bg-0f5448) text-white" : "text-(--fp-tx-54736b)")}>{t("Full booking · {weight}", { weight: tons(weight) })}</button>
                <button type="button" onClick={() => { setPartial(true); setPartWeight(String(round6(Math.min(weight, space)))); }} className={cn("inline-flex items-center gap-1 rounded-lg px-3 py-1.5", partial ? "bg-(--fp-bg-0f5448) text-white" : "text-(--fp-tx-54736b)")}><Scissors size={12} />{t("Part of it")}</button>
              </div>}
              {partial && !splitByItem && <label className="mt-3 block max-w-[220px]"><span className="mb-1 block text-[11px] font-bold text-(--fp-tx-45665d)">{t("Weight on this truck (t)")}</span>
                <input type="number" min="0.000001" max={weight} step="any" value={partWeight} onChange={(e) => setPartWeight(e.target.value)} className="h-11 w-full rounded-xl border-[1.5px] border-(--fp-ln-d3e2dc) bg-surface px-3 text-base font-bold outline-none focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10" /></label>}
              {manifest.length > 1 && <label className="mt-3 flex items-center gap-2 text-xs font-bold text-(--fp-tx-0f5448)"><input type="checkbox" checked={splitByItem} onChange={(e) => { setSplitByItem(e.target.checked); setItemWeights({}); }} className="size-4 accent-(--fp-bg-0f5448)" />{t("Choose by item & station")}</label>}
              {splitByItem && <div className="mt-3 grid gap-2 sm:grid-cols-2">{manifest.map((item) => <label key={item.id} className="block rounded-xl border border-(--fp-ln-e1ebe7) p-2.5"><span className="mb-1 block truncate text-[11px] font-bold text-(--fp-tx-45665d)">{item.description} <span className="font-semibold text-(--fp-tx-8ba099)">· {tons(item.weight_tons)}</span></span>
                <input type="number" min="0" max={Number(item.weight_tons)} step="any" value={itemWeights[item.id] ?? ""} onChange={(e) => setItemWeights({ ...itemWeights, [item.id]: e.target.value })} placeholder="0" className="h-9 w-full rounded-lg border border-(--fp-ln-d3e2dc) px-2 text-sm font-bold outline-none focus:border-(--fp-ln-0f5448)" /></label>)}</div>}
              {/* split bar */}
              <div className="mt-4">
                <div className="flex h-3 overflow-hidden rounded-full bg-(--fp-bg-edf3f1)"><span className={cn("h-full", tooHeavy ? "bg-rose-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${weight ? Math.min(100, (sending / weight) * 100) : 0}%` }} /><span className="h-full bg-amber-300" style={{ width: `${weight ? (left / weight) * 100 : 0}%` }} /></div>
                <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[11px] font-semibold"><span className="text-(--fp-tx-0f5448)">● {t("On this truck: {weight}", { weight: tons(sending) })}</span>{left > 0 && <span className="text-amber-700">● {t("Waits for another truck: {weight}", { weight: tons(left) })}</span>}</div>
              </div>
              {tooHeavy && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{mode === "new" ? t("{truck} carries only {cap}. Send part of it, or pick a bigger truck.", { truck: truck?.registration_number ?? "", cap: tons(space) }) : t("Only {left} space left on {trip}.", { left: tons(space), trip: trip?.load_number ?? "" })}</p>}
            </section>}
          </div>

          {/* footer summary */}
          <div className="flex flex-wrap items-center gap-3 border-t border-(--fp-ln-dce8e3) bg-surface px-4 py-3 sm:px-6">
            <p className="min-w-0 flex-1 truncate text-xs text-(--fp-tx-54736b)">{picked ? <><b className="text-(--fp-tx-153d34)">{mode === "new" ? truck?.registration_number : `${trip?.load_number} · ${trip?.registration_number}`}</b>{mode === "new" && driver ? ` · ${driver.name}` : mode === "trip" && trip ? ` · ${trip.driver_name}` : ""} · {tons(sending)}</> : t("Pick a truck to continue")}</p>
            <Dialog.Close asChild><button type="button" className="inline-flex h-11 items-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button></Dialog.Close>
            <button disabled={saving || !canAssign} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{mode === "trip" ? t("Add to this truck") : t("Assign truck")}</button>
          </div>
        </form>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
