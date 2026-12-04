import "server-only";
import type { PoolClient } from "pg";
import { HttpError } from "./api";

type LockedLoad = { id: string; status: string; vehicle_id: string; driver_id: string; load_number: string };

export async function lockLoad(client: PoolClient, loadId: string, orgId: string): Promise<LockedLoad> {
  const result = await client.query<LockedLoad>(
    "SELECT id, status, vehicle_id, driver_id, load_number FROM loads WHERE id = $1 AND organization_id = $2 FOR UPDATE",
    [loadId, orgId],
  );
  if (!result.rowCount) throw new HttpError("Load not found", 404);
  return result.rows[0];
}

/** Checks the vehicle and driver exist, are usable, and are not held by another open load. */
export async function assertResourcesFree(client: PoolClient, orgId: string, vehicleId: string, driverId: string, exceptLoadId?: string) {
  const [vehicle, driver, busy] = await Promise.all([
    client.query("SELECT id, registration_number, capacity_tons, status FROM vehicles WHERE id = $1 AND organization_id = $2 FOR UPDATE", [vehicleId, orgId]),
    client.query("SELECT id, name, status FROM drivers WHERE id = $1 AND organization_id = $2 FOR UPDATE", [driverId, orgId]),
    client.query(
      `SELECT load_number, vehicle_id = $1 AS vehicle_busy, driver_id = $2 AS driver_busy FROM loads
       WHERE organization_id = $3 AND status IN ('planned', 'in_transit') AND (vehicle_id = $1 OR driver_id = $2)
       AND ($4::uuid IS NULL OR id <> $4::uuid)`,
      [vehicleId, driverId, orgId, exceptLoadId ?? null],
    ),
  ]);
  if (!vehicle.rowCount) throw new HttpError("Vehicle not found", 404);
  if (!driver.rowCount) throw new HttpError("Driver not found", 404);
  if (["maintenance", "offline"].includes(vehicle.rows[0].status)) throw new HttpError(`Vehicle ${vehicle.rows[0].registration_number} is in ${vehicle.rows[0].status}`);
  if (driver.rows[0].status === "suspended" || driver.rows[0].status === "off_duty") throw new HttpError(`Driver ${driver.rows[0].name} is ${driver.rows[0].status.replace("_", " ")}`);
  const vehicleBusy = busy.rows.find((row) => row.vehicle_busy);
  if (vehicleBusy) throw new HttpError(`Vehicle ${vehicle.rows[0].registration_number} is already on load ${vehicleBusy.load_number}`);
  const driverBusy = busy.rows.find((row) => row.driver_busy);
  if (driverBusy) throw new HttpError(`Driver ${driver.rows[0].name} is already on load ${driverBusy.load_number}`);
  return { vehicle: vehicle.rows[0] as { id: string; registration_number: string; capacity_tons: number }, driver: driver.rows[0] as { id: string; name: string } };
}

/** Honors only the exact load limit explicitly approved at creation. */
export async function assertCapacity(client: PoolClient, loadId: string) {
  const result = await client.query(
    `SELECT v.registration_number, v.capacity_tons, l.capacity_override_limit_tons, COALESCE(SUM(s.cargo_weight_tons), 0) AS weight
     FROM loads l JOIN vehicles v ON v.id = l.vehicle_id
     LEFT JOIN shipments s ON s.load_id = l.id AND s.status <> 'cancelled'
     WHERE l.id = $1 GROUP BY v.registration_number, v.capacity_tons, l.capacity_override_limit_tons`,
    [loadId],
  );
  const row = result.rows[0];
  if (row && Number(row.weight) > Math.max(Number(row.capacity_tons), Number(row.capacity_override_limit_tons || 0)) + 0.000001) {
    throw new HttpError(`Total cargo ${row.weight} t exceeds ${row.registration_number} approved limit of ${row.capacity_override_limit_tons || row.capacity_tons} t`);
  }
}

/** Attaches pending, unassigned shipments to a planned load. */
export async function attachShipments(client: PoolClient, orgId: string, load: { id: string; vehicle_id: string; driver_id: string; load_number: string }, shipmentIds: string[]) {
  if (!shipmentIds.length) return;
  const unique = [...new Set(shipmentIds)];
  const result = await client.query(
    `UPDATE shipments SET load_id = $1, vehicle_id = $2, driver_id = $3, status = 'assigned'
     WHERE id = ANY($4::uuid[]) AND organization_id = $5 AND status = 'pending' AND load_id IS NULL
     RETURNING id`,
    [load.id, load.vehicle_id, load.driver_id, unique, orgId],
  );
  if (result.rowCount !== unique.length) throw new HttpError("Some shipments are no longer pending or already belong to another load");
  await client.query(
    `INSERT INTO shipment_events (shipment_id, event_type, title, description)
     SELECT id, 'assigned', 'Added to load', $2 FROM unnest($1::uuid[]) AS id`,
    [unique, `Planned on load ${load.load_number}`],
  );
}

/** Returns shipments on a planned load to the pending pool. */
export async function detachShipments(client: PoolClient, loadId: string, shipmentIds?: string[]) {
  const result = await client.query(
    `UPDATE shipments SET load_id = NULL, vehicle_id = NULL, driver_id = NULL, status = 'pending', progress = 0
     WHERE load_id = $1 AND status = 'assigned' AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
     RETURNING id`,
    [loadId, shipmentIds ?? null],
  );
  if (result.rowCount) {
    await client.query(
      `INSERT INTO shipment_events (shipment_id, event_type, title) SELECT id, 'pending', 'Removed from load' FROM unnest($1::uuid[]) AS id`,
      [result.rows.map((row) => row.id)],
    );
  }
  return result.rowCount ?? 0;
}

/** planned → in_transit for the load, its shipments, vehicle and driver. */
export async function startLoad(client: PoolClient, load: LockedLoad) {
  if (load.status !== "planned") throw new HttpError(`Load ${load.load_number} is already ${load.status.replace("_", " ")}`);
  const count = await client.query("SELECT COUNT(*)::int AS n FROM shipments WHERE load_id = $1 AND status = 'assigned'", [load.id]);
  if (!count.rows[0].n) throw new HttpError("Add at least one shipment before starting the trip");
  await client.query("UPDATE loads SET status = 'in_transit', departed_at = now() WHERE id = $1", [load.id]);
  const moved = await client.query(
    "UPDATE shipments SET status = 'in_transit', progress = GREATEST(progress, 10), pickup_at = COALESCE(pickup_at, now()) WHERE load_id = $1 AND status = 'assigned' RETURNING id, origin_city",
    [load.id],
  );
  for (const row of moved.rows) {
    await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, location) VALUES ($1, 'in_transit', 'Trip started', $2)", [row.id, row.origin_city]);
  }
  await client.query("UPDATE vehicles SET status = 'on_route' WHERE id = $1", [load.vehicle_id]);
  await client.query("UPDATE drivers SET status = 'driving' WHERE id = $1", [load.driver_id]);
}

/** Marks the load completed and frees the vehicle and driver. Delivers any shipment not yet delivered. */
export async function completeLoad(client: PoolClient, load: LockedLoad) {
  if (load.status !== "in_transit") throw new HttpError(`Only an in-transit load can be completed (load is ${load.status.replace("_", " ")})`);
  const delivered = await client.query(
    "UPDATE shipments SET status = 'delivered', progress = 100, delivered_at = now() WHERE load_id = $1 AND status IN ('in_transit', 'delayed') RETURNING id, destination_city",
    [load.id],
  );
  for (const row of delivered.rows) {
    await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, location) VALUES ($1, 'delivered', 'Status changed to delivered', $2)", [row.id, row.destination_city]);
  }
  await finishLoad(client, load);
}

async function finishLoad(client: PoolClient, load: Pick<LockedLoad, "id" | "vehicle_id" | "driver_id">) {
  await client.query("UPDATE loads SET status = 'completed', completed_at = now() WHERE id = $1", [load.id]);
  await client.query("UPDATE vehicles SET status = 'available' WHERE id = $1 AND status = 'on_route'", [load.vehicle_id]);
  await client.query("UPDATE drivers SET status = 'available', current_hours = 0 WHERE id = $1 AND status = 'driving'", [load.driver_id]);
}

/** After a single shipment is delivered: close its load once nothing on it is still moving. */
export async function completeLoadIfDone(client: PoolClient, loadId: string) {
  const locked = await client.query("SELECT id, vehicle_id, driver_id, status FROM loads WHERE id = $1 FOR UPDATE", [loadId]);
  const load = locked.rows[0];
  if (!load || load.status !== "in_transit") return;
  const remaining = await client.query("SELECT COUNT(*)::int AS n FROM shipments WHERE load_id = $1 AND status NOT IN ('delivered', 'cancelled')", [loadId]);
  if (remaining.rows[0].n === 0) await finishLoad(client, load);
}
