import { apiError, HttpError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { traccarRequest, type TraccarPosition } from "@/lib/server/traccar";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("nav.tracking");
    const params = new URL(request.url).searchParams;
    const vehicleId = params.get("vehicle_id");
    const from = params.get("from"); const to = params.get("to");
    if (!vehicleId || !from || !to) throw new HttpError("vehicle_id, from and to are required", 422);
    const start = new Date(from); const end = new Date(to);
    const offset = Number(params.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw new HttpError("Invalid history offset", 422);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end || end.getTime() - start.getTime() > 31 * 86400000) throw new HttpError("Select a valid range of up to 31 days", 422);
    const match = await db().query("SELECT traccar_device_id FROM gps_devices WHERE vehicle_id = $1 AND organization_id = $2", [vehicleId, actor.organizationId]);
    if (!match.rowCount) throw new HttpError("This vehicle has no registered tracker", 404);
    const upstream = new URLSearchParams({ deviceId: String(match.rows[0].traccar_device_id), from: start.toISOString(), to: end.toISOString(), limit: "2000", offset: String(offset) });
    const positions = await traccarRequest<TraccarPosition[]>(`/positions?${upstream}`);
    const safe = positions.filter((position) => position.deviceId === Number(match.rows[0].traccar_device_id) && position.valid !== false && Number.isFinite(position.latitude) && Number.isFinite(position.longitude)).map((position) => ({
      id: position.id, latitude: position.latitude, longitude: position.longitude, fix_time: position.fixTime,
      speed_kmh: Math.round(position.speed * 1.852 * 100) / 100, ignition: typeof position.attributes?.ignition === "boolean" ? position.attributes.ignition : null,
      course: position.course, valid: position.valid,
    }));
    return ok({ positions: safe, next_offset: positions.length === 2000 ? offset + 2000 : null });
  } catch (error) { return apiError(error); }
}
