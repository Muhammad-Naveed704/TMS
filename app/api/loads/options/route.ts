import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requireAnyPermission } from "@/lib/server/auth";

/** Lightweight load list for pickers (e.g. attributing an expense to a trip). */
export async function GET() {
  try {
    const orgId = (await requireAnyPermission(["nav.routes", "nav.expenses"])).organizationId;
    const result = await db().query(
      `SELECT l.id, l.load_number, l.status, l.origin_city, l.destination_city, l.vehicle_id, v.registration_number
       FROM loads l JOIN vehicles v ON v.id = l.vehicle_id
       WHERE l.organization_id = $1 AND l.status <> 'cancelled'
       ORDER BY l.created_at DESC LIMIT 200`,
      [orgId],
    );
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}
