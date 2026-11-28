import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ status: z.enum(["active", "suspended"]) });

/** Suspend / reactivate another platform admin (never yourself, never the last active one). */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const me = await requirePlatformAdmin();
    const { id } = await params;
    const { status } = schema.parse(await request.json());
    if (id === me.id) throw new HttpError("You cannot change your own status");
    if (status === "suspended") {
      const active = await db().query("SELECT COUNT(*)::int AS n FROM platform_admins WHERE status = 'active' AND id <> $1", [id]);
      if (active.rows[0].n < 1) throw new HttpError("At least one active platform admin is required");
    }
    const result = await db().query("UPDATE platform_admins SET status = $1 WHERE id = $2 RETURNING id, email, status", [status, id]);
    if (!result.rowCount) return Response.json({ error: "Admin not found" }, { status: 404 });
    if (status === "suspended") await db().query("DELETE FROM platform_sessions WHERE admin_id = $1", [id]);
    await platformAudit(me, `platform.admin_${status}`, null, { email: result.rows[0].email });
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}
