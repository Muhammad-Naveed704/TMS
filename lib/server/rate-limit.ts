import "server-only";
import { db } from "./db";
import { HttpError } from "./api";

/** Best-effort client IP (Vercel and most proxies set x-forwarded-for). */
export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

type Limits = { perKey: number; perIp: number; windowMinutes: number };
export const LIMITS: Record<string, Limits> = {
  login: { perKey: 5, perIp: 20, windowMinutes: 15 },
  platform_login: { perKey: 5, perIp: 15, windowMinutes: 15 },
  forgot_password: { perKey: 3, perIp: 10, windowMinutes: 15 },
  reset_password: { perKey: 10, perIp: 10, windowMinutes: 15 },
};

/**
 * Throws 429 when there have been too many failed attempts for this key (e.g. an email) since its last
 * success, or from this IP, inside the window. Stored in Postgres so it holds across serverless instances.
 */
export async function assertNotRateLimited(scope: keyof typeof LIMITS, key: string, ip: string) {
  const limit = LIMITS[scope];
  const result = await db().query(
    `SELECT
       (SELECT COUNT(*) FROM auth_attempts a WHERE a.scope = $1 AND a.key = $2 AND NOT a.success
          AND a.created_at > now() - make_interval(mins => $4)
          AND a.created_at > COALESCE((SELECT MAX(created_at) FROM auth_attempts s WHERE s.scope = $1 AND s.key = $2 AND s.success), 'epoch'))::int AS key_failures,
       (SELECT MIN(created_at) FROM auth_attempts a WHERE a.scope = $1 AND a.key = $2 AND NOT a.success AND a.created_at > now() - make_interval(mins => $4)) AS key_oldest,
       (SELECT COUNT(*) FROM auth_attempts a WHERE a.scope = $1 AND a.ip = $3 AND NOT a.success AND a.created_at > now() - make_interval(mins => $4))::int AS ip_failures`,
    [scope, key, ip, limit.windowMinutes],
  );
  const row = result.rows[0];
  if (row.key_failures >= limit.perKey || row.ip_failures >= limit.perIp) {
    const oldest = row.key_oldest ? new Date(row.key_oldest).getTime() : Date.now();
    const minutes = Math.max(1, Math.ceil((oldest + limit.windowMinutes * 60_000 - Date.now()) / 60_000));
    throw new HttpError(`Too many attempts. Please wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`, 429);
  }
}

export async function recordAttempt(scope: keyof typeof LIMITS, key: string, ip: string, success: boolean) {
  await db().query("INSERT INTO auth_attempts (scope, key, ip, success) VALUES ($1, $2, $3, $4)", [scope, key, ip, success]);
  // Keep the table small: occasionally drop rows older than a day.
  if (Math.random() < 0.02) await db().query("DELETE FROM auth_attempts WHERE created_at < now() - interval '1 day'");
}
