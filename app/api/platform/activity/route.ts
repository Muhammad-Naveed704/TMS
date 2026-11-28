import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePlatformAdmin } from "@/lib/server/platform-auth";

/** Latest platform actions (who created / suspended companies, resets, sign-ins). */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const result = await db().query(
      `SELECT a.id, a.action, a.metadata, a.created_at, p.name AS admin_name, o.name AS company_name
       FROM platform_audit_logs a LEFT JOIN platform_admins p ON p.id = a.admin_id LEFT JOIN organizations o ON o.id = a.organization_id
       ORDER BY a.created_at DESC LIMIT 200`,
    );
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}
