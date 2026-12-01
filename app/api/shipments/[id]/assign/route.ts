import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";
import { assertCapacity, attachShipments, lockLoad } from "@/lib/server/loads";
import { assertFits, assertFreeForNewTrip, freeDrivers, freeTrucks, plannedTrips, tripSpace } from "@/lib/server/availability";

/** Dispatch a single shipment: either onto an existing planned load, or onto a new load with the given vehicle + driver. */
const assignmentSchema = z.union([
  z.object({ load_id: z.uuid() }),
  z.object({ driver_id: z.uuid(), vehicle_id: z.uuid() }),
]);
type Context = { params: Promise<{ id: string }> };

/** Choices for the "Assign truck" dialog: free trucks/drivers (same rule as Trip planning) and planned trips with space used. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const current = await db().query(
      "SELECT id, shipment_number, status, load_id, cargo_weight_tons, origin_city, destination_city FROM shipments WHERE id = $1 AND organization_id = $2",
      [id, orgId],
    );
    if (!current.rowCount) throw new HttpError("Shipment not found", 404);
    const shipment = current.rows[0];
    const [trucks, drivers, planned_trips] = await Promise.all([freeTrucks(orgId), freeDrivers(orgId), plannedTrips(orgId, shipment.origin_city)]);
    return ok({ shipment, trucks, drivers, planned_trips });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const user = await requirePermission("nav.shipments");
    const orgId = user.organizationId;
    const input = assignmentSchema.parse(await request.json());
    const { shipment, load } = await transaction(async (client) => {
      const current = await client.query(
        "SELECT id, origin_city, destination_city, cargo_weight_tons FROM shipments WHERE id = $1 AND organization_id = $2 AND status = 'pending' AND load_id IS NULL FOR UPDATE",
        [id, orgId],
      );
      if (!current.rowCount) throw new HttpError("This booking already has a truck, or it is no longer waiting for one. Refresh the page.");
      const weight = Number(current.rows[0].cargo_weight_tons ?? 0);
      let load;
      if ("load_id" in input) {
        load = await lockLoad(client, input.load_id, orgId);
        if (load.status !== "planned") throw new HttpError(`Trip ${load.load_number} has already left or is closed. Pick a planned trip.`);
        const space = await tripSpace(client, load.id);
        assertFits({ weight, capacity: space.capacity, used: space.used, truck: "", trip: load.load_number });
      } else {
        const truck = await assertFreeForNewTrip(client, orgId, input.vehicle_id, input.driver_id);
        assertFits({ weight, capacity: truck.capacity_tons, truck: truck.registration_number });
        const inserted = await client.query(
          "INSERT INTO loads (organization_id, load_number, vehicle_id, driver_id, origin_city, destination_city) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
          [orgId, `LD-${`${Date.now()}`.slice(-8)}`, input.vehicle_id, input.driver_id, current.rows[0].origin_city, current.rows[0].destination_city],
        );
        load = inserted.rows[0];
      }
      await attachShipments(client, orgId, load, [id]);
      await assertCapacity(client, load.id);
      const result = await client.query("SELECT * FROM shipments WHERE id = $1", [id]);
      return { shipment: result.rows[0], load };
    });
    await audit(user, "load_id" in input ? "shipment.added_to_load" : "shipment.assigned", "shipment", id, { load_number: load.load_number });
    return ok(shipment);
  } catch (error) { return apiError(error); }
}
