import "server-only";
import type { PoolClient } from "pg";
import { HttpError } from "./api";
import { db } from "./db";

type Queryable = Pick<PoolClient, "query">;

export type FreeTruck = {
  id: string; registration_number: string; make: string; model: string; vehicle_type: string;
  capacity_tons: number; current_location: string | null;
};
export type FreeDriver = { id: string; name: string; employee_code: string; phone: string | null };
export type PlannedTrip = {
  id: string; load_number: string; origin_city: string; destination_city: string; planned_departure_at: string | null;
  vehicle_id: string; registration_number: string; capacity_tons: number;
  driver_id: string; driver_name: string; used_tons: number; shipment_count: number;
};

/**
 * One rule for "free" everywhere (Trip planning board + Shipments "Assign truck"):
 * status is 'available' (so not in workshop / out of service / on trip / blocked / off duty)
 * and not held by a planned or in-transit load.
 */
export async function freeTrucks(orgId: string, client: Queryable = db()): Promise<FreeTruck[]> {
  const result = await client.query(
    `SELECT v.id, v.registration_number, v.make, v.model, v.vehicle_type, v.capacity_tons, v.current_location
     FROM vehicles v
     WHERE v.organization_id = $1 AND v.status = 'available'
       AND NOT EXISTS (SELECT 1 FROM loads l WHERE l.vehicle_id = v.id AND l.status IN ('planned', 'in_transit'))
     ORDER BY v.registration_number`,
    [orgId],
  );
  return result.rows;
}

export async function freeDrivers(orgId: string, client: Queryable = db()): Promise<FreeDriver[]> {
  const result = await client.query(
    `SELECT d.id, d.name, d.employee_code, d.phone
     FROM drivers d
     WHERE d.organization_id = $1 AND d.status = 'available'
       AND NOT EXISTS (SELECT 1 FROM loads l WHERE l.driver_id = d.id AND l.status IN ('planned', 'in_transit'))
     ORDER BY d.name`,
    [orgId],
  );
  return result.rows;
}

/** Planned (not yet started) trips with how much weight is already on the truck. Trips from `preferFrom` city come first. */
export async function plannedTrips(orgId: string, preferFrom?: string | null, client: Queryable = db()): Promise<PlannedTrip[]> {
  const result = await client.query(
    `SELECT l.id, l.load_number, l.origin_city, l.destination_city, l.planned_departure_at,
       l.vehicle_id, v.registration_number, v.capacity_tons, l.driver_id, d.name AS driver_name,
       COALESCE(SUM(s.cargo_weight_tons), 0)::float8 AS used_tons, COUNT(s.id)::int AS shipment_count
     FROM loads l
     JOIN vehicles v ON v.id = l.vehicle_id
     JOIN drivers d ON d.id = l.driver_id
     LEFT JOIN shipments s ON s.load_id = l.id AND s.status <> 'cancelled'
     WHERE l.organization_id = $1 AND l.status = 'planned'
     GROUP BY l.id, v.registration_number, v.capacity_tons, d.name
     ORDER BY (lower(l.origin_city) = lower(COALESCE($2, ''))) DESC, l.created_at DESC
     LIMIT 200`,
    [orgId, preferFrom ?? null],
  );
  return result.rows;
}

const t = (value: unknown) => `${Number(value ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })} t`;

/** Truck + driver must be free by the same rule the lists use. Throws a readable 409 otherwise. */
export async function assertFreeForNewTrip(client: Queryable, orgId: string, vehicleId: string, driverId: string) {
  const [vehicle, driver] = await Promise.all([
    client.query(
      `SELECT v.registration_number, v.status, v.capacity_tons,
         (SELECT l.load_number FROM loads l WHERE l.vehicle_id = v.id AND l.status IN ('planned', 'in_transit') LIMIT 1) AS busy_load
       FROM vehicles v WHERE v.id = $1 AND v.organization_id = $2 FOR UPDATE OF v`,
      [vehicleId, orgId],
    ),
    client.query(
      `SELECT d.name, d.status,
         (SELECT l.load_number FROM loads l WHERE l.driver_id = d.id AND l.status IN ('planned', 'in_transit') LIMIT 1) AS busy_load
       FROM drivers d WHERE d.id = $1 AND d.organization_id = $2 FOR UPDATE OF d`,
      [driverId, orgId],
    ),
  ]);
  const v = vehicle.rows[0]; const d = driver.rows[0];
  if (!v) throw new HttpError("Truck not found", 404);
  if (!d) throw new HttpError("Driver not found", 404);
  if (v.busy_load) throw new HttpError(`Truck ${v.registration_number} is already on trip ${v.busy_load}. Pick another truck, or add this booking to that trip.`);
  if (d.busy_load) throw new HttpError(`Driver ${d.name} is already on trip ${d.busy_load}. Pick another driver.`);
  if (v.status !== "available") throw new HttpError(`Truck ${v.registration_number} is not free right now. Pick another truck.`);
  if (d.status !== "available") throw new HttpError(`Driver ${d.name} is not free right now. Pick another driver.`);
  return { registration_number: v.registration_number as string, capacity_tons: Number(v.capacity_tons) };
}

/** Throws a readable 409 when `weight` more tons will not fit on the truck. */
export function assertFits(opts: { weight: number; capacity: number; used?: number; truck: string; trip?: string }) {
  const used = opts.used ?? 0;
  if (used + opts.weight <= opts.capacity) return;
  if (!opts.trip) throw new HttpError(`This booking is ${t(opts.weight)} but truck ${opts.truck} can carry only ${t(opts.capacity)}. Pick a bigger truck.`);
  const space = Math.max(0, opts.capacity - used);
  throw new HttpError(`This booking (${t(opts.weight)}) does not fit on trip ${opts.trip}: ${t(used)} of ${t(opts.capacity)} already used, only ${t(space)} space left.`);
}

/** Weight already on a planned trip and its truck capacity. */
export async function tripSpace(client: Queryable, loadId: string) {
  const result = await client.query(
    `SELECT v.capacity_tons, COALESCE(SUM(s.cargo_weight_tons), 0) AS used
     FROM loads l JOIN vehicles v ON v.id = l.vehicle_id
     LEFT JOIN shipments s ON s.load_id = l.id AND s.status <> 'cancelled'
     WHERE l.id = $1 GROUP BY v.capacity_tons`,
    [loadId],
  );
  return { capacity: Number(result.rows[0]?.capacity_tons ?? 0), used: Number(result.rows[0]?.used ?? 0) };
}
