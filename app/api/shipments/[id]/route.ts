import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";
import { completeLoadIfDone, lockLoad, startLoad } from "@/lib/server/loads";

const patchSchema = z.object({
  status: z.enum(["pending", "assigned", "in_transit", "delivered", "cancelled", "delayed"]).optional(),
  progress: z.coerce.number().int().min(0).max(100).optional(),
  eta: z.iso.datetime().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  current_location: z.string().trim().max(200).optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required");

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const shipment = await db().query(`SELECT s.*, c.name AS client_name, d.name AS driver_name, v.registration_number FROM shipments s JOIN clients c ON c.id = s.client_id LEFT JOIN drivers d ON d.id = s.driver_id LEFT JOIN vehicles v ON v.id = s.vehicle_id WHERE s.id = $1 AND s.organization_id = $2`, [id, (await requirePermission("nav.shipments")).organizationId]);
    if (!shipment.rowCount) return Response.json({ error: "Shipment not found" }, { status: 404 });
    const events = await db().query("SELECT * FROM shipment_events WHERE shipment_id = $1 ORDER BY occurred_at DESC", [id]);
    return ok({ ...shipment.rows[0], events: events.rows });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const { current_location, ...data } = patchSchema.parse(await request.json());
    const record = await transaction(async (client) => {
      const current = await client.query("SELECT id, status, load_id FROM shipments WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, orgId]);
      if (!current.rowCount) return null;
      const loadId: string | null = current.rows[0].load_id;
      // Use a map so each column is assigned only once (Postgres rejects duplicate SET columns).
      const fields = new Map<string, unknown>(Object.entries(data));
      if (data.status === "in_transit" && loadId && current.rows[0].status === "assigned") {
        // Shipments on a load leave together: starting one starts the whole trip.
        await startLoad(client, await lockLoad(client, loadId, orgId));
        fields.delete("status");
        fields.delete("progress");
      }
      if (data.status === "delivered") {
        fields.set("delivered_at", new Date().toISOString());
        fields.set("progress", 100);
      }
      if (!fields.size) {
        if (current_location) await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, location) VALUES ($1, 'location', 'Location updated', $2)", [id, current_location]);
        return (await client.query("SELECT * FROM shipments WHERE id = $1", [id])).rows[0];
      }
      const entries = [...fields.entries()];
      const values = entries.map(([, value]) => value);
      const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
      values.push(id, orgId);
      const result = await client.query(`UPDATE shipments SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
      if (!result.rowCount) return null;
      if (current_location || data.status) {
        await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, location, metadata) VALUES ($1, $2, $3, $4, $5)", [id, data.status ?? "location", data.status ? `Status changed to ${data.status.replaceAll("_", " ")}` : "Location updated", current_location, JSON.stringify({ progress: data.progress })]);
      }
      if (data.status === "delivered" || data.status === "cancelled") {
        if (loadId) {
          // Multi-drop: free the truck only once every shipment on the load is done.
          await completeLoadIfDone(client, loadId);
        } else if (data.status === "delivered") {
          await client.query("UPDATE vehicles SET status = 'available' WHERE id = $1", [result.rows[0].vehicle_id]);
          await client.query("UPDATE drivers SET status = 'available', current_hours = 0 WHERE id = $1", [result.rows[0].driver_id]);
        }
      }
      return result.rows[0];
    });
    return record ? ok(record) : Response.json({ error: "Shipment not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const result = await db().query("DELETE FROM shipments WHERE id = $1 AND organization_id = $2 AND status IN ('pending', 'cancelled') RETURNING id", [id, (await requirePermission("nav.shipments")).organizationId]);
    return result.rowCount ? Response.json({ success: true }) : Response.json({ error: "Only pending or cancelled shipments can be deleted" }, { status: 409 });
  } catch (error) { return apiError(error); }
}
