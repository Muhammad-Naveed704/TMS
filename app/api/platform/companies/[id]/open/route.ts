import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, createSession } from "@/lib/server/auth";
import { db, transaction } from "@/lib/server/db";
import { ensureOwnerUser } from "@/lib/server/owner";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";

type Context = { params: Promise<{ id: string }> };

/** The owner opens a company as its hidden Level 0 user (full rights). */
export async function POST(request: Request, { params }: Context) {
  try {
    const admin = await requirePlatformAdmin();
    const id = z.uuid().parse((await params).id);
    const company = await db().query("SELECT id, name, status FROM organizations WHERE id = $1", [id]);
    if (!company.rowCount) throw new HttpError("Company not found", 404);
    if (company.rows[0].status !== "active") throw new HttpError("This company is blocked. Unblock it first to open it.");
    const userId = await transaction((client) => ensureOwnerUser(client, id, admin));
    await createSession(userId, request);
    await db().query("UPDATE users SET last_login_at = now() WHERE id = $1", [userId]);
    await audit({ id: userId, organizationId: id }, "auth.login", "user", userId, { owner: true });
    await platformAudit(admin, "company.opened", id, { name: company.rows[0].name });
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
