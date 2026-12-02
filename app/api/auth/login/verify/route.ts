import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, createSession } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { completeLoginChallenge } from "@/lib/server/two-factor";

const schema = z.object({ code: z.string().trim().min(6).max(20) });

/** Second login step: the 6-digit code from the authenticator app, or a backup code. */
export async function POST(request: Request) {
  try {
    const { code } = schema.parse(await request.json());
    const done = await completeLoginChallenge(code);
    await createSession(done.userId, request);
    await db().query("UPDATE users SET last_login_at = now() WHERE id = $1", [done.userId]);
    await audit({ id: done.userId, organizationId: done.organizationId }, "auth.login", "user", done.userId, { two_step: done.method });
    return ok({ authenticated: true, usedBackupCode: done.method === "backup_code", backupCodesLeft: done.backupCodesLeft });
  } catch (error) { return apiError(error); }
}
