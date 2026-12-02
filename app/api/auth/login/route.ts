import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { clientIp, assertNotRateLimited, recordAttempt } from "@/lib/server/rate-limit";
import { audit, createSession } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import { db } from "@/lib/server/db";
import { startLoginChallenge } from "@/lib/server/two-factor";
import { createPlatformSession } from "@/lib/server/platform-auth";

const schema = z.object({ email: z.email(), password: z.string().min(8).max(200) });

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    const ip = clientIp(request);
    const key = input.email.trim().toLowerCase();
    await assertNotRateLimited("login", key, ip);
    const result = await db().query(`SELECT u.id, u.organization_id, o.status AS org_status, u.two_factor_enabled_at IS NOT NULL AS two_factor FROM users u JOIN organizations o ON o.id = u.organization_id
      WHERE lower(u.email) = lower($1) AND u.status = 'active' AND u.platform_admin_id IS NULL AND u.password_hash = crypt($2, u.password_hash) LIMIT 1`, [input.email, input.password]);
    if (!result.rowCount) {
      // The application owner signs in to any company with the platform account, then picks the company.
      const owner = await db().query(
        "SELECT id, name, email FROM platform_admins WHERE lower(email) = lower($1) AND status = 'active' AND password_hash = crypt($2, password_hash)",
        [input.email, input.password]);
      if (owner.rowCount) {
        await recordAttempt("login", key, ip, true);
        await createPlatformSession(owner.rows[0].id);
        const companies = await db().query("SELECT id, name, slug, status FROM organizations ORDER BY name");
        return ok({ authenticated: false, owner: true, companies: companies.rows });
      }
      await recordAttempt("login", key, ip, false);
      throw new AuthError("Invalid email or password", 401);
    }
    await recordAttempt("login", key, ip, true);
    if (result.rows[0].org_status !== "active") throw new AuthError("Your company account is suspended. Please contact the FleetPulse team.", 403);
    // Two-step login: the password was right, now the 6-digit code from the phone (see /api/auth/login/verify).
    if (result.rows[0].two_factor) { await startLoginChallenge(result.rows[0].id, request); return ok({ authenticated: false, twoFactor: true }); }
    await createSession(result.rows[0].id, request);
    await db().query("UPDATE users SET last_login_at = now() WHERE id = $1", [result.rows[0].id]);
    await audit({ id: result.rows[0].id, organizationId: result.rows[0].organization_id }, "auth.login", "user", result.rows[0].id);
    return ok({ authenticated: true });
  } catch (error) { return apiError(error); }
}
