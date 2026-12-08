import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { traccarConfigured, traccarDeviceHost, traccarRequest, type TraccarDevice } from "@/lib/server/traccar";

const registration = z.object({ vehicle_id: z.uuid(), brand: z.string(), model: z.string(), imei: z.string().trim().regex(/^[A-Za-z0-9_-]{8,32}$/, "Enter the IMEI or device identifier (8–32 letters/digits) as printed on the tracker") });

export async function GET() {
  try {
    const actor = await requirePermission("nav.fleet");
    const result = await db().query(`SELECT g.*, v.registration_number FROM gps_devices g JOIN vehicles v ON v.id = g.vehicle_id AND v.organization_id = g.organization_id WHERE g.organization_id = $1 ORDER BY v.registration_number`, [actor.organizationId]);
    return ok({ devices: result.rows, configured: traccarConfigured(), host: traccarConfigured() ? traccarDeviceHost() : null });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("nav.fleet");
    const input = registration.parse(await request.json());
    const host = traccarDeviceHost();
    const catalog = await db().query("SELECT protocol, port FROM gps_tracker_models WHERE brand = $1 AND model = $2 AND enabled AND (organization_id IS NULL OR organization_id = $3) ORDER BY organization_id NULLS LAST LIMIT 1", [input.brand, input.model, actor.organizationId]);
    const model = catalog.rows[0];
    if (!model) throw new HttpError("This model and protocol are not in the device catalog", 422);
    const vehicle = await db().query("SELECT id, registration_number FROM vehicles WHERE id = $1 AND organization_id = $2", [input.vehicle_id, actor.organizationId]);
    if (!vehicle.rowCount) throw new HttpError("Vehicle not found in this company", 404);
    const existing = await db().query("SELECT id FROM gps_devices WHERE vehicle_id = $1 OR imei = $2", [input.vehicle_id, input.imei]);
    if (existing.rowCount) throw new HttpError("This vehicle or tracker identifier is already registered", 409);
    const traccar = await traccarRequest<TraccarDevice>("/devices", { method: "POST", body: JSON.stringify({ name: vehicle.rows[0].registration_number, uniqueId: input.imei, model: input.model, category: "truck" }) });
    let saved;
    try {
      saved = await db().query(`INSERT INTO gps_devices (organization_id, vehicle_id, traccar_device_id, imei, brand, model, protocol, port)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [actor.organizationId, input.vehicle_id, traccar.id, input.imei, input.brand, input.model, model.protocol, model.port]);
    } catch (error) {
      await traccarRequest(`/devices/${traccar.id}`, { method: "DELETE" }).catch(() => undefined);
      throw error;
    }
    await audit(actor, "gps_device.registered", "vehicle", input.vehicle_id, { imei: input.imei, brand: input.brand, model: input.model, protocol: model.protocol });
    return created({ ...saved.rows[0], host });
  } catch (error) { return apiError(error); }
}
