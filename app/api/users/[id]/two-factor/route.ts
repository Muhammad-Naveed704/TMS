import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import { db, transaction } from "@/lib/server/db";
import { assertCanManageLevel, userLevel } from "@/lib/server/hierarchy";
import { disableTwoFactor } from "@/lib/server/two-factor";

type Context = { params: Promise<{ id: string }> };

/** Admin: reset two-step login for a user who lost their phone. They sign in with the password only, then set it up again. */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("users.manage");
    const id = z.uuid().parse((await params).id);
    if (id === actor.id) throw new AuthError("Use Settings → Two-step login to change your own.", 403);
    const level = await transaction((client) => userLevel(client, actor.organizationId, id));
    if (level === null) throw new HttpError("User not found", 404);
    assertCanManageLevel(actor, level, "user");
    const target = await db().query("SELECT email, two_factor_enabled_at FROM users WHERE id = $1 AND organization_id = $2", [id, actor.organizationId]);
    if (!target.rows[0]?.two_factor_enabled_at) throw new HttpError("This user does not have two-step login on");
    await disableTwoFactor(id);
    await db().query("DELETE FROM auth_sessions WHERE user_id = $1", [id]);
    await audit(actor, "auth.two_factor_reset_by_admin", "user", id, { email: target.rows[0].email });
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
