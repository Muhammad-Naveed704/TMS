import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { appUrl, sendMail } from "@/lib/server/mailer";
import { assertNotRateLimited, clientIp, recordAttempt } from "@/lib/server/rate-limit";

const schema = z.object({ email: z.email() });
const RESET_MINUTES = 30;
/** Same answer whether or not the email exists, so the form can't be used to discover accounts. */
const GENERIC = { message: "If an account exists for that email, a password reset link has been sent. It expires in 30 minutes." };

export async function POST(request: Request) {
  try {
    const { email } = schema.parse(await request.json());
    const ip = clientIp(request);
    const key = email.trim().toLowerCase();
    await assertNotRateLimited("forgot_password", key, ip);
    // Every request counts toward the limit (success=false), so the form cannot be used to spam inboxes.
    await recordAttempt("forgot_password", key, ip, false);

    const result = await db().query(
      `SELECT u.id, u.name, u.email, o.name AS company FROM users u JOIN organizations o ON o.id = u.organization_id
       WHERE lower(u.email) = $1 AND u.status = 'active' AND o.status = 'active'`,
      [key],
    );
    for (const user of result.rows) {
      const token = randomBytes(32).toString("base64url");
      // Only one live link per user: older unused links stop working.
      await db().query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [user.id]);
      await db().query(
        "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip) VALUES ($1, $2, now() + make_interval(mins => $3), $4)",
        [user.id, createHash("sha256").update(token).digest("hex"), RESET_MINUTES, ip],
      );
      const link = `${appUrl(request)}/reset-password?token=${token}`;
      try {
        await sendMail({
          to: user.email,
          subject: "Reset your FleetPulse password",
          text: `Hi ${user.name},\n\nWe received a request to reset your FleetPulse password for ${user.company}.\nOpen this link within ${RESET_MINUTES} minutes to choose a new password:\n${link}\n\nIf you did not ask for this, you can ignore this email — your password will not change.`,
          html: `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#153d34"><h2 style="color:#0f5448">Reset your password</h2><p>Hi ${escapeHtml(user.name)},</p><p>We received a request to reset your FleetPulse password for <b>${escapeHtml(user.company)}</b>.</p><p><a href="${link}" style="display:inline-block;background:#0f5448;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Choose a new password</a></p><p style="color:#789088;font-size:13px">This link works once and expires in ${RESET_MINUTES} minutes. If you did not ask for this, ignore this email — your password will not change.</p></div>`,
        });
      } catch (error) {
        console.error("Password reset email failed", error);
      }
    }
    return ok(GENERIC);
  } catch (error) { return apiError(error); }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
