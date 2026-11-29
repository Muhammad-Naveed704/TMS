import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";
import { temporaryPassword } from "@/lib/server/tenants";

export async function GET() {
  try {
    const me = await requirePlatformAdmin();
    const result = await db().query("SELECT id, name, email, status, last_login_at, created_at FROM platform_admins ORDER BY created_at");
    return ok(result.rows.map((a) => ({ ...a, is_self: a.id === me.id })));
  } catch (error) { return apiError(error); }
}

const schema = z.object({ name: z.string().trim().min(2).max(120), email: z.email() });

/** Add another platform admin (application owner team). Returns a one-time password. */
export async function POST(request: Request) {
  try {
    const me = await requirePlatformAdmin();
    const input = schema.parse(await request.json());
    const exists = await db().query("SELECT 1 FROM platform_admins WHERE lower(email) = lower($1)", [input.email]);
    if (exists.rowCount) throw new HttpError("A platform admin with this email already exists");
    const password = temporaryPassword();
    const result = await db().query("INSERT INTO platform_admins (name, email, password_hash) VALUES ($1, lower($2), crypt($3, gen_salt('bf', 12))) RETURNING id, name, email", [input.name, input.email, password]);
    await platformAudit(me, "platform.admin_added", null, { email: input.email });
    return created({ admin: result.rows[0], temporary_password: password });
  } catch (error) { return apiError(error); }
}
