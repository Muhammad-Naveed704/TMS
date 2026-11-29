import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { clientIp, assertNotRateLimited, recordAttempt } from "@/lib/server/rate-limit";
import { createSession } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import { db } from "@/lib/server/db";

const schema = z.object({ email: z.email(), password: z.string().min(8).max(200) });

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    const ip = clientIp(request);
    const key = input.email.trim().toLowerCase();
    await assertNotRateLimited("login", key, ip);
    const result = await db().query(`SELECT u.id, o.status AS org_status FROM users u JOIN organizations o ON o.id = u.organization_id
      WHERE lower(u.email) = lower($1) AND u.status = 'active' AND u.password_hash = crypt($2, u.password_hash) LIMIT 1`, [input.email, input.password]);
    if (!result.rowCount) { await recordAttempt("login", key, ip, false); throw new AuthError("Invalid email or password", 401); }
    await recordAttempt("login", key, ip, true);
    if (result.rows[0].org_status !== "active") throw new AuthError("Your company account is suspended. Please contact the FleetPulse team.", 403);
    await createSession(result.rows[0].id, request);
    await db().query("UPDATE users SET last_login_at = now() WHERE id = $1", [result.rows[0].id]);
    return ok({ authenticated: true });
  } catch (error) { return apiError(error); }
}
