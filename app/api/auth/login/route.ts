import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { createSession } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import { db } from "@/lib/server/db";

const schema = z.object({ email: z.email(), password: z.string().min(8).max(200) });

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    const result = await db().query(`SELECT id FROM users WHERE lower(email) = lower($1) AND status = 'active' AND password_hash = crypt($2, password_hash) LIMIT 1`, [input.email, input.password]);
    if (!result.rowCount) throw new AuthError("Invalid email or password", 401);
    await createSession(result.rows[0].id, request);
    await db().query("UPDATE users SET last_login_at = now() WHERE id = $1", [result.rows[0].id]);
    return ok({ authenticated: true });
  } catch (error) { return apiError(error); }
}
