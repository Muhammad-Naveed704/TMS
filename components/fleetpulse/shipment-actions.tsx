"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { confirmToast } from "@/lib/confirm-toast";
import { cn } from "@/lib/utils";
import type { Vars } from "@/lib/i18n";

type Translate = (text: string, vars?: Vars) => string;
/** The fields the shipment actions need (a list row or a full detail both fit). */
export type ActionShipment = {
  id: string; shipment_number: string; status: string; progress: number;
  origin_city: string; destination_city: string; load_id?: string | null; load_number?: string | null;
};
type TripSummary = { id: string; load_number: string; shipments: { id: string; status: string }[] };

/** Small copy-to-clipboard icon (order no., bilty no. …). Never opens the row it sits in. */
export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  async function copy(event: React.MouseEvent) {
    event.stopPropagation(); event.preventDefault();
    try {
      await navigator.clipboard.writeText(value);
      setDone(true); toast.success(label, { description: value });
      setTimeout(() => setDone(false), 1500);
    } catch { toast.error(value); }
  }
  return <button type="button" onClick={copy} onKeyDown={(event) => event.stopPropagation()} aria-label={label} title={label}
    className={cn("inline-grid size-6 shrink-0 place-items-center rounded-md text-slate-400 opacity-60 transition hover:bg-slate-100 hover:text-slate-700 hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100", done && "text-emerald-600 opacity-100", className)}>
    {done ? <Check size={13} /> : <Copy size={13} />}
  </button>;
}

/**
 * Start the trip (assigned → on the way) or mark delivered (on the way → delivered), after a clear confirm.
 * Shipments on one trip move together, so the question says how many others it affects.
 * Returns the new status, or null when cancelled / failed.
 */
export async function advanceShipment(shipment: ActionShipment, t: Translate, options: { setBusy?: (busy: boolean) => void; onInvoice?: () => void } = {}) {
  const next = shipment.status === "assigned" ? "in_transit" : shipment.status === "in_transit" || shipment.status === "delayed" ? "delivered" : null;
  if (!next) return null;
  const starting = next === "in_transit";
  let tripNo = shipment.load_number ?? ""; let others: number | null = shipment.load_id ? null : 0;
  if (shipment.load_id) {
    try {
      const trip = await api.get<TripSummary>(`/api/loads/${shipment.load_id}`);
      tripNo = trip.load_number;
      others = trip.shipments.filter((s) => s.id !== shipment.id && (starting ? s.status === "assigned" : !["delivered", "cancelled"].includes(s.status))).length;
    } catch { /* still ask, with a general message */ }
  }
  const plural = (count: number) => count === 1 ? t("{count} shipment", { count }) : t("{count} shipments", { count });
  const title = starting ? (others ? t("Start the whole trip {trip}?", { trip: tripNo }) : t("Start trip for {shipment}?", { shipment: shipment.shipment_number })) : t("Mark {shipment} as delivered?", { shipment: shipment.shipment_number });
  const description = starting
    ? others === null ? t("This booking is on trip {trip}. Starting it starts the whole trip with all its shipments.", { trip: tripNo })
      : others ? t("This starts the whole trip {trip} with {shipments}. All of them will show as On the way.", { trip: tripNo, shipments: plural(others + 1) })
      : t("The truck leaves now. This booking will show as On the way.")
    : others === null ? t("Only this booking is marked delivered. Trip {trip} closes when all its shipments are delivered.", { trip: tripNo })
      : others ? (others === 1 ? t("Only this booking is marked delivered. Trip {trip} stays on the road until its other {shipments} is delivered.", { trip: tripNo, shipments: plural(others) }) : t("Only this booking is marked delivered. Trip {trip} stays on the road until its other {shipments} are delivered.", { trip: tripNo, shipments: plural(others) }))
      : t("This booking will be marked Delivered and the truck and driver will be free again.");
  if (!(await confirmToast(title, { description, confirmLabel: starting ? t("Yes, start") : t("Yes, delivered"), cancelLabel: t("No") }))) return null;
  options.setBusy?.(true);
  try {
    await api.patch(`/api/shipments/${shipment.id}`, { status: next, progress: next === "delivered" ? 100 : Math.max(shipment.progress, 10), current_location: next === "delivered" ? shipment.destination_city : shipment.origin_city });
    toast.success(next === "delivered" ? t("Delivery completed") : t("Trip started"), {
      description: starting && tripNo ? tripNo : shipment.shipment_number,
      ...(next === "delivered" && options.onInvoice ? { action: { label: t("Create invoice"), onClick: options.onInvoice } } : {}),
    });
    return next;
  } catch (error) { toast.error(error instanceof Error ? error.message : t("Status update failed")); return null; }
  finally { options.setBusy?.(false); }
}

/** Cancel a booking that has not left yet. Returns true when cancelled. */
export async function cancelShipment(shipment: { id: string; shipment_number: string; status: string }, t: Translate) {
  const yes = await confirmToast(t("Cancel booking {shipment}?", { shipment: shipment.shipment_number }), { danger: true, description: shipment.status === "assigned" ? t("The truck will be taken off this booking. This cannot be undone.") : t("This cannot be undone."), confirmLabel: t("Yes, cancel it"), cancelLabel: t("No") });
  if (!yes) return false;
  try { await api.patch(`/api/shipments/${shipment.id}`, { status: "cancelled" }); toast.success(t("Booking cancelled"), { description: shipment.shipment_number }); return true; }
  catch (error) { toast.error(error instanceof Error ? error.message : t("Could not cancel booking")); return false; }
}
