import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

/** Booking operators need active customer choices, not customer-management access. */
export async function GET() {
  try {
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const result = await db().query(
      "SELECT id, name, code FROM clients WHERE organization_id = $1 AND active = true ORDER BY name",
      [orgId],
    );
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}
