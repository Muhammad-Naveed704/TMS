import { apiError, ok } from "@/lib/server/api";
import { audit, currentSessionHash, requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

/** Sign out every other device of mine (this one stays signed in). */
export async function DELETE() {
  try {
    const user = await requireUser();
    const result = await db().query("DELETE FROM auth_sessions WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2", [user.id, await currentSessionHash()]);
    await audit(user, "session.ended_others", "user", user.id, { ended: result.rowCount });
    return ok({ ended: result.rowCount ?? 0 });
  } catch (error) { return apiError(error); }
}
