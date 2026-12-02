import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { profileFlags, profileSelect } from "@/lib/server/profiles";
import { hideOwners } from "@/lib/server/owner";

/** Directory of everyone in the workspace (visible to every signed-in user). */
export async function GET() {
  try {
    const actor = await requireUser();
    const result = await db().query(`${profileSelect} WHERE u.organization_id = $1${hideOwners(actor)} GROUP BY u.id ORDER BY COALESCE(MIN(r.level), 5), u.name`, [actor.organizationId]);
    return ok(result.rows.map((row) => ({ ...row, ...profileFlags(actor, row) })));
  } catch (error) { return apiError(error); }
}
