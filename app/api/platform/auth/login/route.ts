import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { AuthError } from "@/lib/server/auth-errors";
import { createPlatformSession, platformAudit } from "@/lib/server/platform-auth";
import { assertNotRateLimited, clientIp, recordAttempt } from "@/lib/server/rate-limit";

const schema = z.object({ email: z.email(), password: z.string().min(1) });

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    const ip = clientIp(request);
    const key = input.email.trim().toLowerCase();
    await assertNotRateLimited("platform_login", key, ip);
    const result = await db().query(
      "SELECT id, name, email FROM platform_admins WHERE lower(email) = lower($1) AND status = 'active' AND password_hash = crypt($2, password_hash)",
      [input.email, input.password],
    );
    if (!result.rowCount) { await recordAttempt("platform_login", key, ip, false); throw new AuthError("Invalid platform credentials", 401); }
    await recordAttempt("platform_login", key, ip, true);
    const admin = result.rows[0];
    await createPlatformSession(admin.id);
    await db().query("UPDATE platform_admins SET last_login_at = now() WHERE id = $1", [admin.id]);
    await platformAudit(admin, "platform.login", null);
    return ok({ authenticated: true });
  } catch (error) { return apiError(error); }
}
