import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };

/** Everything printed on a driver ID card: the driver plus the company name and contact. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.drivers");
    const { id } = await params;
    const result = await db().query(
      `SELECT d.id, d.employee_code, d.name, d.phone, d.cnic, d.license_number, d.license_type, d.license_expires_on,
         d.safety_score, d.status, d.created_at,
         o.name AS company_name, o.address AS company_address, o.phone AS company_phone, o.operations_email AS company_email
       FROM drivers d
       JOIN organizations o ON o.id = d.organization_id
       WHERE d.id = $1 AND d.organization_id = $2`,
      [id, user.organizationId],
    );
    if (!result.rowCount) return Response.json({ error: "Driver not found" }, { status: 404 });
    return ok(result.rows[0]);
  } catch (error) {
    return apiError(error);
  }
}
