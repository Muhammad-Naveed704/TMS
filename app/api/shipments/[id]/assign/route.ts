import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { transaction } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

const assignmentSchema = z.object({ driver_id: z.uuid(), vehicle_id: z.uuid() });
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const input = assignmentSchema.parse(await request.json());
    const shipment = await transaction(async (client) => {
      const [driver, vehicle, load] = await Promise.all([
        client.query("SELECT id, name FROM drivers WHERE id = $1 AND organization_id = $2 AND status = 'available' FOR UPDATE", [input.driver_id, orgId]),
        client.query("SELECT id, registration_number FROM vehicles WHERE id = $1 AND organization_id = $2 AND status = 'available' FOR UPDATE", [input.vehicle_id, orgId]),
        client.query("SELECT id FROM shipments WHERE id = $1 AND organization_id = $2 AND status IN ('pending', 'assigned') FOR UPDATE", [id, orgId]),
      ]);
      if (!driver.rowCount) throw new Error("Driver is not available");
      if (!vehicle.rowCount) throw new Error("Vehicle is not available");
      if (!load.rowCount) throw new Error("Shipment cannot be assigned");
      const result = await client.query("UPDATE shipments SET driver_id = $1, vehicle_id = $2, status = 'assigned' WHERE id = $3 RETURNING *", [input.driver_id, input.vehicle_id, id]);
      await client.query("UPDATE drivers SET status = 'driving' WHERE id = $1", [input.driver_id]);
      await client.query("UPDATE vehicles SET status = 'on_route' WHERE id = $1", [input.vehicle_id]);
      await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, description, metadata) VALUES ($1, 'assigned', 'Vehicle and driver assigned', $2, $3)", [id, `${driver.rows[0].name} · ${vehicle.rows[0].registration_number}`, JSON.stringify(input)]);
      return result.rows[0];
    });
    return ok(shipment);
  } catch (error) { return apiError(error); }
}
