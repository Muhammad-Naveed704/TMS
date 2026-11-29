import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { AuthError } from "./auth-errors";

/** Platform (application owner) sessions are completely separate from tenant user sessions. */
export const PLATFORM_COOKIE = "fleetpulse_platform_session";
const SESSION_HOURS = 12;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export type PlatformAdmin = { id: string; name: string; email: string };

export async function createPlatformSession(adminId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
  await db().query("INSERT INTO platform_sessions (admin_id, token_hash, expires_at) VALUES ($1, $2, $3)", [adminId, hashToken(token), expiresAt]);
  (await cookies()).set(PLATFORM_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
}

export async function destroyPlatformSession() {
  const store = await cookies();
  const token = store.get(PLATFORM_COOKIE)?.value;
  if (token) await db().query("DELETE FROM platform_sessions WHERE token_hash = $1", [hashToken(token)]);
  store.delete(PLATFORM_COOKIE);
}

export async function currentPlatformAdmin(): Promise<PlatformAdmin | null> {
  const token = (await cookies()).get(PLATFORM_COOKIE)?.value;
  if (!token) return null;
  const result = await db().query(
    `SELECT a.id, a.name, a.email FROM platform_sessions s JOIN platform_admins a ON a.id = s.admin_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND a.status = 'active'`,
    [hashToken(token)],
  );
  if (!result.rowCount) return null;
  await db().query("UPDATE platform_sessions SET last_seen_at = now() WHERE token_hash = $1", [hashToken(token)]);
  return result.rows[0];
}

export async function requirePlatformAdmin() {
  const admin = await currentPlatformAdmin();
  if (!admin) throw new AuthError("Platform sign-in required", 401);
  return admin;
}

export async function platformAudit(admin: PlatformAdmin, action: string, organizationId: string | null, metadata: Record<string, unknown> = {}) {
  await db().query("INSERT INTO platform_audit_logs (admin_id, action, organization_id, metadata) VALUES ($1, $2, $3, $4)", [admin.id, action, organizationId, JSON.stringify(metadata)]);
}
