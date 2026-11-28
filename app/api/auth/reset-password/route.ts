import { createHash } from "node:crypto";
import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { transaction } from "@/lib/server/db";
import { strongPassword } from "@/lib/server/password-policy";
import { assertNotRateLimited, clientIp, recordAttempt } from "@/lib/server/rate-limit";

const schema = z.object({ token: z.string().min(20).max(200), new_password: strongPassword });

/** Check a reset link (GET ?token=) so the page can say early if it is expired. */
export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const result = await transaction((client) => client.query(
      "SELECT u.email FROM password_reset_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.expires_at > now()",
      [createHash("sha256").update(token).digest("hex")],
    ));
    if (!result.rowCount) throw new HttpError("This reset link is invalid or has expired. Request a new one.", 400);
    const email = String(result.rows[0].email);
    return ok({ email: email.replace(/^(.).*(@.*)$/, "$1•••$2") });
  } catch (error) { return apiError(error); }
}

/** Set a new password with a valid, unused reset token; signs the user out everywhere. */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    await assertNotRateLimited("reset_password", ip, ip);
    const input = schema.parse(await request.json());
    const done = await transaction(async (client) => {
      const row = await client.query(
        "SELECT id, user_id FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE",
        [createHash("sha256").update(input.token).digest("hex")],
      );
      if (!row.rowCount) return false;
      const { id, user_id } = row.rows[0];
      await client.query("UPDATE users SET password_hash = crypt($1, gen_salt('bf', 12)), force_password_change = false WHERE id = $2", [input.new_password, user_id]);
      await client.query("UPDATE password_reset_tokens SET used_at = now() WHERE id = $1", [id]);
      await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [user_id]);
      await client.query(
        "INSERT INTO audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) SELECT organization_id, id, 'auth.password_reset', 'user', id, $2 FROM users WHERE id = $1",
        [user_id, JSON.stringify({ ip })],
      );
      return true;
    });
    await recordAttempt("reset_password", ip, ip, done);
    if (!done) throw new HttpError("This reset link is invalid or has expired. Request a new one.", 400);
    return ok({ reset: true });
  } catch (error) { return apiError(error); }
}
