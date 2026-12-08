import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { traccarRequest } from "@/lib/server/traccar";

type Context = { params: Promise<{ id: string }> };
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.fleet");
    const { id } = await params;
    const match = await db().query("SELECT * FROM gps_devices WHERE id = $1 AND organization_id = $2", [id, actor.organizationId]);
    if (!match.rowCount) throw new HttpError("Tracker not found", 404);
    const device = match.rows[0];
    await traccarRequest(`/devices/${device.traccar_device_id}`, { method: "DELETE" });
    await db().query("DELETE FROM gps_devices WHERE id = $1 AND organization_id = $2", [id, actor.organizationId]);
    await audit(actor, "gps_device.removed", "vehicle", device.vehicle_id, { imei: device.imei, model: device.model });
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
