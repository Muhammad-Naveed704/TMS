import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

export async function GET() {
  try {
    await requirePermission("roles.manage");
    const result = await db().query("SELECT * FROM permissions ORDER BY module, sort_order, name");
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}
