import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, requireAnyPermission, requirePermission } from "@/lib/server/auth";
import { assertCapacity, assertResourcesFree, attachShipments, completeLoad, detachShipments, lockLoad, startLoad } from "@/lib/server/loads";

const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("complete") }),
  z.object({ action: z.literal("cancel") }),
  z.object({
    action: z.literal("update"),
    vehicle_id: z.uuid().optional(),
    driver_id: z.uuid().optional(),
    add_shipment_ids: z.array(z.uuid()).max(50).optional(),
    remove_shipment_ids: z.array(z.uuid()).max(50).optional(),
    planned_departure_at: z.iso.datetime().optional().nullable(),
    origin_city: z.string().trim().min(2).max(100).optional(),
    destination_city: z.string().trim().min(2).max(100).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
  }),
]);

type Context = { params: Promise<{ id: string }> };

/** Short trip summary (used by Shipments to warn that starting one booking starts the whole trip). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const orgId = (await requireAnyPermission(["nav.routes", "nav.shipments"])).organizationId;
    const result = await db().query(
      `SELECT l.id, l.load_number, l.status, l.origin_city, l.destination_city,
         COALESCE((SELECT json_agg(json_build_object('id', s.id, 'shipment_number', s.shipment_number, 'status', s.status) ORDER BY s.created_at)
           FROM shipments s WHERE s.load_id = l.id AND s.status <> 'cancelled'), '[]'::json) AS shipments
       FROM loads l WHERE l.id = $1 AND l.organization_id = $2`,
      [id, orgId],
    );
    if (!result.rowCount) throw new HttpError("Trip not found", 404);
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const user = await requirePermission("nav.routes");
    const orgId = user.organizationId;
    const input = patchSchema.parse(await request.json());
    const record = await transaction(async (client) => {
      const load = await lockLoad(client, id, orgId);
      if (input.action === "start") await startLoad(client, load);
      else if (input.action === "complete") await completeLoad(client, load);
      else if (input.action === "cancel") {
        if (load.status !== "planned") throw new HttpError("Only a planned load can be cancelled. Complete an in-transit load instead.");
        await detachShipments(client, load.id);
        await client.query("UPDATE loads SET status = 'cancelled' WHERE id = $1", [load.id]);
      } else {
        if (load.status !== "planned") throw new HttpError("Only a planned load can be edited");
        const vehicleId = input.vehicle_id ?? load.vehicle_id;
        const driverId = input.driver_id ?? load.driver_id;
        if (vehicleId !== load.vehicle_id || driverId !== load.driver_id) {
          await assertResourcesFree(client, orgId, vehicleId, driverId, load.id);
          await client.query("UPDATE shipments SET vehicle_id = $1, driver_id = $2 WHERE load_id = $3", [vehicleId, driverId, load.id]);
        }
        await client.query(
          `UPDATE loads SET capacity_override_limit_tons = CASE WHEN vehicle_id = $1 THEN capacity_override_limit_tons ELSE NULL END,
             capacity_override_by = CASE WHEN vehicle_id = $1 THEN capacity_override_by ELSE NULL END,
             capacity_override_at = CASE WHEN vehicle_id = $1 THEN capacity_override_at ELSE NULL END,
             vehicle_id = $1, driver_id = $2,
             planned_departure_at = CASE WHEN $3::boolean THEN $4::timestamptz ELSE planned_departure_at END,
             origin_city = COALESCE($5, origin_city), destination_city = COALESCE($6, destination_city),
             notes = CASE WHEN $7::boolean THEN $8 ELSE notes END
           WHERE id = $9`,
          [vehicleId, driverId, input.planned_departure_at !== undefined, input.planned_departure_at ?? null, input.origin_city ?? null, input.destination_city ?? null, input.notes !== undefined, input.notes ?? null, load.id],
        );
        if (input.remove_shipment_ids?.length) await detachShipments(client, load.id, input.remove_shipment_ids);
        if (input.add_shipment_ids?.length) await attachShipments(client, orgId, { ...load, vehicle_id: vehicleId, driver_id: driverId }, input.add_shipment_ids);
        await assertCapacity(client, load.id);
      }
      const updated = await client.query("SELECT * FROM loads WHERE id = $1", [load.id]);
      return updated.rows[0];
    });
    await audit(user, `load.${input.action}`, "load", record.id, { load_number: record.load_number, status: record.status });
    return ok(record);
  } catch (error) { return apiError(error); }
}
