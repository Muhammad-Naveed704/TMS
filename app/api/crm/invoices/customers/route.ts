import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

/** Invoice operators can select customers without needing customer-management access. */
export async function GET() {
  try {
    const orgId = (await requirePermission("nav.invoices")).organizationId;
    const result = await db().query(
      `SELECT id, code, name, payment_terms_days, active
       FROM clients WHERE organization_id = $1 ORDER BY name`,
      [orgId],
    );
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}
