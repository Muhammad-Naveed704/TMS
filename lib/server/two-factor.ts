import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { PoolClient } from "pg";
import { HttpError } from "./api";
import { AuthError } from "./auth-errors";
import { db, transaction } from "./db";
import { ipFromHeaders } from "./request-info";
import { hashBackupCode, looksLikeBackupCode, newBackupCodes, newTotpSecret, otpauthUri, verifyTotp } from "@/lib/totp";

/** Two-step login: after the password, a 6-digit code from an authenticator app (or a one-time backup code). */

export const CHALLENGE_COOKIE = "fleetpulse_2fa";
const CHALLENGE_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Remember that the password was right; the browser keeps a short-lived cookie until the code is entered. */
export async function startLoginChallenge(userId: string, request: Request) {
  const token = randomBytes(32).toString("base64url");
  await db().query("DELETE FROM auth_login_challenges WHERE user_id = $1 OR expires_at < now()", [userId]);
  await db().query(
    `INSERT INTO auth_login_challenges (user_id, token_hash, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
    [userId, hash(token), ipFromHeaders(request.headers), request.headers.get("user-agent")?.slice(0, 500) ?? null, CHALLENGE_MINUTES]);
  const store = await cookies();
  store.set(CHALLENGE_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/auth", maxAge: CHALLENGE_MINUTES * 60 });
}

type CodeCheck = { ok: true; method: "authenticator" | "backup_code"; backupCodesLeft: number } | { ok: false };

/** Check a 6-digit code or a backup code for a user with two-step login on. A used code cannot be used again. */
async function checkCode(client: PoolClient, userId: string, code: string): Promise<CodeCheck> {
  const found = await client.query("SELECT two_factor_secret, two_factor_last_step, two_factor_backup_codes FROM users WHERE id = $1 AND two_factor_enabled_at IS NOT NULL FOR UPDATE", [userId]);
  if (!found.rowCount) return { ok: false };
  const row = found.rows[0] as { two_factor_secret: string; two_factor_last_step: string | null; two_factor_backup_codes: string[] };
  if (looksLikeBackupCode(code)) {
    const codeHash = hashBackupCode(code);
    if (!row.two_factor_backup_codes.includes(codeHash)) return { ok: false };
    const left = row.two_factor_backup_codes.filter((item) => item !== codeHash);
    await client.query("UPDATE users SET two_factor_backup_codes = $2 WHERE id = $1", [userId, left]);
    return { ok: true, method: "backup_code", backupCodesLeft: left.length };
  }
  const step = verifyTotp(row.two_factor_secret, code, { afterStep: row.two_factor_last_step === null ? -1 : Number(row.two_factor_last_step) });
  if (step === null) return { ok: false };
  await client.query("UPDATE users SET two_factor_last_step = $2 WHERE id = $1", [userId, step]);
  return { ok: true, method: "authenticator", backupCodesLeft: row.two_factor_backup_codes.length };
}

/** Second login step. Returns the user (and how they proved it) or throws; the challenge ends after 5 wrong codes. */
export async function completeLoginChallenge(code: string) {
  const store = await cookies();
  const token = store.get(CHALLENGE_COOKIE)?.value;
  if (!token) throw new AuthError("Your sign-in took too long. Enter your email and password again.", 401);
  const result = await transaction(async (client) => {
    const found = await client.query(
      `SELECT c.id, c.user_id, c.attempts, u.organization_id FROM auth_login_challenges c JOIN users u ON u.id = c.user_id
       WHERE c.token_hash = $1 AND c.expires_at > now() AND u.status = 'active' FOR UPDATE OF c`, [hash(token)]);
    if (!found.rowCount) return { expired: true as const };
    const challenge = found.rows[0];
    const check = await checkCode(client, challenge.user_id, code);
    if (!check.ok) {
      const attempts = challenge.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) { await client.query("DELETE FROM auth_login_challenges WHERE id = $1", [challenge.id]); return { expired: true as const, tooMany: true }; }
      await client.query("UPDATE auth_login_challenges SET attempts = $2 WHERE id = $1", [challenge.id, attempts]);
      return { wrong: true as const, left: MAX_ATTEMPTS - attempts };
    }
    await client.query("DELETE FROM auth_login_challenges WHERE id = $1", [challenge.id]);
    return { userId: challenge.user_id as string, organizationId: challenge.organization_id as string, method: check.method, backupCodesLeft: check.backupCodesLeft };
  });
  if ("expired" in result) {
    store.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
    throw new AuthError("tooMany" in result ? "Too many wrong codes. Enter your email and password again." : "Your sign-in took too long. Enter your email and password again.", 401);
  }
  if ("wrong" in result) throw new HttpError(`Wrong code. ${result.left} ${result.left === 1 ? "try" : "tries"} left.`, 422);
  store.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
  return result;
}

// ---------------------------------------------------------------- settings (own account)

export async function checkPassword(userId: string, password: string) {
  const result = await db().query("SELECT 1 FROM users WHERE id = $1 AND password_hash = crypt($2, password_hash)", [userId, password]);
  if (!result.rowCount) throw new HttpError("Your password is not correct", 422);
}

export async function twoFactorStatus(userId: string) {
  const result = await db().query(
    `SELECT u.two_factor_enabled_at, cardinality(u.two_factor_backup_codes)::int AS backup_codes_left,
       COALESCE((o.settings->>'require_two_factor_admins')::boolean, false) AS company_requires
     FROM users u JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1`, [userId]);
  const row = result.rows[0];
  return { enabled: Boolean(row?.two_factor_enabled_at), enabledAt: row?.two_factor_enabled_at ?? null, backupCodesLeft: row?.backup_codes_left ?? 0, companyRequiresForAdmins: Boolean(row?.company_requires) };
}

/** Start setup: new secret (not active until a code from the app is confirmed). */
export async function beginSetup(userId: string, email: string) {
  const status = await twoFactorStatus(userId);
  if (status.enabled) throw new HttpError("Two-step login is already on. Turn it off first to connect a new phone.");
  const secret = newTotpSecret();
  await db().query("UPDATE users SET two_factor_secret = $2, two_factor_last_step = NULL WHERE id = $1", [userId, secret]);
  return { secret, uri: otpauthUri("FleetPulse", email, secret) };
}

/** Finish setup with the first code from the app; returns the 10 backup codes (shown once). */
export async function confirmSetup(userId: string, code: string) {
  return transaction(async (client) => {
    const found = await client.query("SELECT two_factor_secret, two_factor_enabled_at FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const row = found.rows[0];
    if (!row?.two_factor_secret) throw new HttpError("Start the setup again: scan a new QR code.");
    if (row.two_factor_enabled_at) throw new HttpError("Two-step login is already on.");
    const step = verifyTotp(row.two_factor_secret, code);
    if (step === null) throw new HttpError("That code is not right. Check the phone's time is automatic and try the newest code.", 422);
    const codes = newBackupCodes();
    await client.query(
      "UPDATE users SET two_factor_enabled_at = now(), two_factor_last_step = $2, two_factor_backup_codes = $3 WHERE id = $1",
      [userId, step, codes.map(hashBackupCode)]);
    return codes;
  });
}

/** Confirm a current code (or backup code) for a sensitive change such as turning it off. */
export async function requireCurrentCode(userId: string, code: string) {
  const check = await transaction((client) => checkCode(client, userId, code));
  if (!check.ok) throw new HttpError("That code is not right", 422);
}

export async function newCodesFor(userId: string) {
  const codes = newBackupCodes();
  await db().query("UPDATE users SET two_factor_backup_codes = $2 WHERE id = $1 AND two_factor_enabled_at IS NOT NULL", [userId, codes.map(hashBackupCode)]);
  return codes;
}

/** Turn off (own account after password + code, or an admin resetting a user who lost their phone). */
export async function disableTwoFactor(userId: string) {
  await db().query(
    "UPDATE users SET two_factor_secret = NULL, two_factor_enabled_at = NULL, two_factor_last_step = NULL, two_factor_backup_codes = '{}' WHERE id = $1", [userId]);
}
