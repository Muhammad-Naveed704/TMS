import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, currentSessionHash, requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

type Context = { params: Promise<{ id: string }> };

/** Admin: sign a user out of every device (e.g. a lost phone or a staff member who left). */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("users.manage");
    const id = z.uuid().parse((await params).id);
    const target = await db().query("SELECT email FROM users WHERE id = $1 AND organization_id = $2", [id, actor.organizationId]);
    if (!target.rowCount) throw new HttpError("User not found", 404);
    const result = await db().query("DELETE FROM auth_sessions WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2", [id, await currentSessionHash()]);
    await audit(actor, "session.ended_all_by_admin", "user", id, { email: target.rows[0].email, ended: result.rowCount });
    return ok({ ended: result.rowCount ?? 0 });
  } catch (error) { return apiError(error); }
}
