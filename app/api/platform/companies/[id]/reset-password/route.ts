import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";
import { temporaryPassword } from "@/lib/server/tenants";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ user_id: z.uuid() });

/** Give a company user a new one-time password (they must change it on next login) and sign them out. */
export async function POST(request: Request, { params }: Context) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const { user_id } = schema.parse(await request.json());
    const password = temporaryPassword();
    const result = await db().query(
      "UPDATE users SET password_hash = crypt($1, gen_salt('bf', 12)), force_password_change = true, status = 'active' WHERE id = $2 AND organization_id = $3 AND platform_admin_id IS NULL RETURNING id, name, email",
      [password, user_id, id],
    );
    if (!result.rowCount) return Response.json({ error: "User not found in this company" }, { status: 404 });
    await db().query("DELETE FROM auth_sessions WHERE user_id = $1", [user_id]);
    await platformAudit(admin, "company.admin_password_reset", id, { user: result.rows[0].email });
    return ok({ user: result.rows[0], temporary_password: password });
  } catch (error) { return apiError(error); }
}
