import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import type { AuthUser } from "@/lib/server/auth";
import { hideOwners } from "@/lib/server/owner";
import { db } from "@/lib/server/db";
import { audit, requireUser } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import { LEVEL_NAMES } from "@/lib/server/hierarchy";
import { profileFlags, profileSelect } from "@/lib/server/profiles";

type Context = { params: Promise<{ id: string }> };

async function loadProfile(actor: AuthUser, id: string) {
  const result = await db().query(`${profileSelect} WHERE u.organization_id = $1 AND u.id = $2${hideOwners(actor)} GROUP BY u.id`, [actor.organizationId, id]);
  return result.rows[0] ?? null;
}

/** One profile plus recent activity (activity only for yourself, people you manage, or audit viewers). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requireUser();
    const { id } = await params;
    const profile = await loadProfile(actor, id);
    if (!profile) return Response.json({ error: "User not found" }, { status: 404 });
    const flags = profileFlags(actor, profile);
    const canSeeActivity = flags.is_self || flags.manageable || actor.permissions.includes("audit.view");
    const activity = canSeeActivity
      ? (await db().query("SELECT id, action, entity_type, metadata, created_at FROM audit_logs WHERE organization_id = $1 AND actor_user_id = $2 ORDER BY created_at DESC LIMIT 15", [actor.organizationId, id])).rows
      : null;
    return ok({ ...profile, ...flags, level_name: LEVEL_NAMES[profile.level] ?? "No role", activity });
  } catch (error) { return apiError(error); }
}

const selfSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  job_title: z.string().trim().max(100).optional().nullable(),
});
const managerSchema = selfSchema.extend({ email: z.email().optional() });

/** Edit a profile: yourself (name, phone, job title) or someone below you (also email) when you can manage users. */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const actor = await requireUser();
    const { id } = await params;
    const profile = await loadProfile(actor, id);
    if (!profile) return Response.json({ error: "User not found" }, { status: 404 });
    const flags = profileFlags(actor, profile);
    if (!flags.editable) throw new AuthError(`This profile is Level ${profile.level > 4 ? "–" : profile.level}. Only someone above that level with user-management rights can change it.`, 403);
    const input = (flags.is_self ? selfSchema : managerSchema).parse(await request.json());
    const entries = Object.entries(input).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === "" ? null : v] as const);
    if (!entries.length) return ok({ ...profile, ...flags });
    await db().query(`UPDATE users SET ${entries.map(([k], i) => (k === "email" ? `email = lower($${i + 1})` : `${k} = $${i + 1}`)).join(", ")} WHERE id = $${entries.length + 1} AND organization_id = $${entries.length + 2}`, [...entries.map(([, v]) => v), id, actor.organizationId]);
    await audit(actor, flags.is_self ? "profile.updated" : "user.profile_updated", "user", id, { fields: entries.map(([k]) => k) });
    return ok({ ...(await loadProfile(actor, id)), ...flags });
  } catch (error) { return apiError(error); }
}
