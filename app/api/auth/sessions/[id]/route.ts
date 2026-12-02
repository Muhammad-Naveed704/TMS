import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, currentSessionHash, requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

type Context = { params: Promise<{ id: string }> };

/** Sign out one device: your own, or (with users.manage) anyone's in your company. Use Logout for this device. */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const user = await requireUser();
    const id = z.uuid().parse((await params).id);
    const found = await db().query(
      `SELECT s.id, s.user_id, s.token_hash, u.email FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND u.organization_id = $2`,
      [id, user.organizationId],
    );
    const session = found.rows[0];
    if (!session || (session.user_id !== user.id && !user.permissions.includes("users.manage"))) throw new HttpError("Session not found", 404);
    if (session.token_hash === (await currentSessionHash())) throw new HttpError("This is the device you are using. Use Logout instead.");
    await db().query("DELETE FROM auth_sessions WHERE id = $1", [id]);
    await audit(user, session.user_id === user.id ? "session.ended" : "session.ended_by_admin", "user", session.user_id, { session_id: id, email: session.email });
    return ok({ ended: 1 });
  } catch (error) { return apiError(error); }
}
