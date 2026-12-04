import { z } from "zod";

export const tonsPrecision = (value: number) => Math.abs(value - Math.round(value * 1_000_000) / 1_000_000) < 1e-9;

export const cargoItemSchema = z.object({
  id: z.uuid(),
  description: z.string().trim().min(2).max(300),
  station_id: z.uuid(),
  quantity: z.coerce.number().positive().max(1_000_000_000).optional(),
  unit: z.string().trim().max(30).optional(),
  weight_tons: z.coerce.number().positive().max(1_000_000_000).refine(tonsPrecision, "Use at most six decimal places"),
});
export const routeStopSchema = z.object({
  id: z.uuid(),
  city: z.string().trim().min(2).max(100),
  address: z.string().trim().max(300).optional(),
});
export const vehicleAllocationSchema = z.object({
  vehicle_id: z.uuid(),
  driver_id: z.uuid(),
  weight_tons: z.coerce.number().positive().max(1_000_000_000).refine(tonsPrecision, "Use at most six decimal places"),
  item_weights: z.array(z.object({ item_id: z.uuid(), weight_tons: z.coerce.number().min(0).max(1_000_000_000).refine(tonsPrecision, "Use at most six decimal places") })).max(200).optional(),
});
export type CargoItem = z.infer<typeof cargoItemSchema>;
export type CargoManifestLine = CargoItem;

const round = (n: number) => Math.round((n + Number.EPSILON) * 1_000_000) / 1_000_000;

/** Suggest a capacity-sized split from cargo not already assigned to other trucks. */
export function suggestCargoForTruck(
  items: { id: string; weight_tons: number }[],
  otherAllocations: { item_weights: Record<string, string> }[],
  capacityTons: number,
) {
  let space = Number.isFinite(capacityTons) ? Math.max(0, capacityTons) : 0;
  const portions: Record<string, string> = {};
  for (const item of items) {
    const used = otherAllocations.reduce((sum, row) => sum + (Number(row.item_weights[item.id]) || 0), 0);
    const available = Number.isFinite(item.weight_tons) ? Math.max(0, item.weight_tons - used) : 0;
    const taken = round(Math.min(space, available));
    if (taken > 0) portions[item.id] = String(taken);
    space = round(space - taken);
    if (space <= 0) break;
  }
  return portions;
}

/** Takes cargo off the unallocated manifest in item order; no item/weight disappears. */
export function takeCargo(manifest: CargoManifestLine[], requestedTons: number, portions?: { item_id: string; weight_tons: number }[]) {
  let remaining = round(requestedTons);
  if (portions && (new Set(portions.map((part) => part.item_id)).size !== portions.length || portions.some((part) => !manifest.some((item) => item.id === part.item_id)) || Math.abs(portions.reduce((sum, part) => sum + part.weight_tons, 0) - requestedTons) > 0.000001)) throw new Error("Item allocations must match the vehicle weight");
  const assigned: CargoManifestLine[] = [];
  const pending: CargoManifestLine[] = [];
  for (const item of manifest) {
    const wanted = portions ? (portions.find((part) => part.item_id === item.id)?.weight_tons ?? 0) : remaining;
    if (portions && wanted > item.weight_tons + 0.000001) throw new Error(`Item ${item.description} has only ${item.weight_tons} t unassigned`);
    const taken = round(Math.min(wanted, item.weight_tons));
    if (taken > 0) assigned.push({ ...item, weight_tons: taken, quantity: item.quantity === undefined || !item.weight_tons ? item.quantity : round(item.quantity * taken / item.weight_tons) });
    const left = round(item.weight_tons - taken);
    if (left > 0) pending.push({ ...item, weight_tons: left, quantity: item.quantity === undefined ? undefined : round(item.quantity - (assigned.at(-1)?.id === item.id ? assigned.at(-1)!.quantity ?? 0 : 0)) });
    remaining = round(remaining - taken);
  }
  if (remaining > 0.000001) throw new Error("Allocation exceeds unassigned cargo weight");
  return { assigned, pending };
}
