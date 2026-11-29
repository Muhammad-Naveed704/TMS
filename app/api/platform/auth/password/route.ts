import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { AuthError } from "@/lib/server/auth-errors";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";

const schema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(10).max(200).regex(/[A-Z]/, "Include an uppercase letter").regex(/[a-z]/, "Include a lowercase letter").regex(/[0-9]/, "Include a number"),
});

export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const input = schema.parse(await request.json());
    const result = await db().query(
      "UPDATE platform_admins SET password_hash = crypt($1, gen_salt('bf', 12)) WHERE id = $2 AND password_hash = crypt($3, password_hash) RETURNING id",
      [input.new_password, admin.id, input.current_password],
    );
    if (!result.rowCount) throw new AuthError("Current password is incorrect", 403);
    await platformAudit(admin, "platform.password_changed", null);
    return ok({ changed: true });
  } catch (error) { return apiError(error); }
}
