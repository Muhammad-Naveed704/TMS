import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

export async function GET() {
  try {
    const actor = await requirePermission("roles.manage");
    const result = await db().query("SELECT * FROM permissions ORDER BY module, sort_order, name");
    // grantable = the viewer holds this right and may hand it to roles below them.
    return ok(result.rows.map((p) => ({ ...p, grantable: actor.permissions.includes(p.code) })));
  } catch (error) { return apiError(error); }
}
