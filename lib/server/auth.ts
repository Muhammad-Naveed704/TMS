import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { AuthError } from "./auth-errors";
import { ipFromHeaders, requestInfo } from "./request-info";

export const SESSION_COOKIE = "fleetpulse_session";
const SESSION_DAYS = 7;
/** Sessions also end after this long without any request (idle timeout). */
const IDLE_HOURS = 24;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export type AuthUser = {
  id: string; organizationId: string; name: string; email: string; phone: string | null;
  jobTitle: string | null; status: string; forcePasswordChange: boolean;
  /** Two-step login is on for this user. */
  twoFactorEnabled: boolean;
  /** The company requires two-step login for its admins (Level 1) and this user has not turned it on yet. */
  twoFactorRequired: boolean;
  /** The application owner (hidden Level 0 user, signed in with the platform account). */
  isOwner: boolean;
  roles: { id: string; code: string; name: string; color: string; level: number }[];
  permissions: string[];
  /** Highest authority among the user's roles: 0 (Super Admin) … 4 (staff); 5 when the user has no role. */
  level: number;
};

export async function createSession(userId: string, request: Request) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  // Drop this user's expired / idle sessions, then start a fresh one (new random token every sign-in).
  await db().query(`DELETE FROM auth_sessions WHERE user_id = $1 AND (expires_at <= now() OR last_seen_at <= now() - make_interval(hours => $2))`, [userId, IDLE_HOURS]);
  await db().query(`INSERT INTO auth_sessions (user_id, token_hash, expires_at, user_agent, ip_address)
    VALUES ($1, $2, $3, $4, $5)`, [userId, hashToken(token), expiresAt, request.headers.get("user-agent")?.slice(0, 500), ipFromHeaders(request.headers)]);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
}

export async function destroySession() {
  const store = await cookies(); const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db().query("DELETE FROM auth_sessions WHERE token_hash = $1", [hashToken(token)]);
  store.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const result = await db().query(`SELECT u.id, u.organization_id, u.name, u.email, u.phone, u.job_title, u.status, u.force_password_change,
    u.two_factor_enabled_at IS NOT NULL AS two_factor_enabled, u.platform_admin_id IS NOT NULL AS is_owner, COALESCE((o.settings->>'require_two_factor_admins')::boolean, false) AS company_requires_2fa,
    COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'color', r.color, 'level', r.level)) FILTER (WHERE r.id IS NOT NULL), '[]'::jsonb) AS roles,
    COALESCE(MIN(r.level), 5)::int AS level,
    COALESCE(array_agg(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL AND NOT EXISTS (SELECT 1 FROM user_permission_overrides upo WHERE upo.user_id = u.id AND upo.permission_id = p.id)), ARRAY[]::text[]) AS permissions
    FROM auth_sessions s JOIN users u ON u.id = s.user_id
    JOIN organizations o ON o.id = u.organization_id AND o.status = 'active'
    LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
    LEFT JOIN role_permissions rp ON rp.role_id = r.id AND rp.active LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE s.token_hash = $1 AND s.expires_at > now() AND s.last_seen_at > now() - make_interval(hours => $2) AND u.status = 'active'
    GROUP BY u.id, o.id`, [hashToken(token), IDLE_HOURS]);
  if (!result.rowCount) return null;
  await db().query("UPDATE auth_sessions SET last_seen_at = now() WHERE token_hash = $1", [hashToken(token)]);
  const row = result.rows[0];
  return { id: row.id, organizationId: row.organization_id, name: row.name, email: row.email, phone: row.phone, jobTitle: row.job_title, status: row.status, forcePasswordChange: row.force_password_change,
    twoFactorEnabled: row.two_factor_enabled, twoFactorRequired: row.company_requires_2fa && row.level === 1 && !row.is_owner && !row.two_factor_enabled, isOwner: row.is_owner, roles: row.roles, permissions: row.permissions, level: row.level };
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new AuthError("Authentication required", 401);
  return user;
}

export async function requirePermission(permission: string) {
  const user = await requireUser();
  if (!user.permissions.includes(permission)) throw new AuthError("You do not have permission to perform this action", 403);
  return user;
}

export async function requireAnyPermission(permissions: string[]) {
  const user = await requireUser();
  if (!permissions.some((permission) => user.permissions.includes(permission))) throw new AuthError("You do not have permission to perform this action", 403);
  return user;
}

/** Record who did what (with the caller's IP and browser). Pass changes from changedFields() to keep old → new values. */
export async function audit(user: Pick<AuthUser, "id" | "organizationId">, action: string, entityType: string, entityId?: string | null, metadata: Record<string, unknown> = {}) {
  const info = await requestInfo();
  await db().query(
    "INSERT INTO audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, ip_address, user_agent) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [user.organizationId, user.id, action, entityType, entityId ?? null, JSON.stringify(metadata), info.ip, info.userAgent],
  );
}

export { auditSnapshot, changedFields } from "../audit-diff";

/** sha256 of the current browser's session token, to tell "this device" apart in the sessions list. */
export async function currentSessionHash() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : null;
}
