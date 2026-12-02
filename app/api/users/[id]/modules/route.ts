import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requireUser } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";
import type { AuthUser } from "@/lib/server/auth";
import { hideOwners } from "@/lib/server/owner";
import { db, transaction } from "@/lib/server/db";
import { canToggleModule, profileFlags, profileSelect, userModules } from "@/lib/server/profiles";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ permission_id: z.uuid(), active: z.boolean() });

async function loadProfile(actor: AuthUser, id: string) {
  return (await db().query(`${profileSelect} WHERE u.organization_id = $1 AND u.id = $2${hideOwners(actor)} GROUP BY u.id`, [actor.organizationId, id])).rows[0] ?? null;
}

/** Tabs a user gets from their roles and whether each is on for them (Team & roles → Tabs). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requireUser();
    const { id } = await params;
    const profile = await loadProfile(actor, id);
    if (!profile) return Response.json({ error: "User not found" }, { status: 404 });
    if (!profileFlags(actor, profile).editable) throw new AuthError("You can only manage tabs for yourself or for people below your level.", 403);
    const modules = (await userModules(db(), id)).map((m) => ({ ...m, can_toggle: canToggleModule(actor, profile, m) }));
    return ok({ user: { id: profile.id, name: profile.name, level: profile.level, is_self: profile.id === actor.id }, modules });
  } catch (error) { return apiError(error); }
}

/**
 * Switch one tab (right) on/off for a single user — yourself, or someone below you.
 * Only affects that user; the role and its other users are unchanged.
 */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const actor = await requireUser();
    const { id } = await params;
    const input = schema.parse(await request.json());
    const changed = await transaction(async (client) => {
      const profile = (await client.query(`${profileSelect} WHERE u.organization_id = $1 AND u.id = $2${hideOwners(actor)} GROUP BY u.id`, [actor.organizationId, id])).rows[0];
      if (!profile) throw new AuthError("User not found", 403);
      const row = (await userModules(client, id)).find((m) => m.id === input.permission_id);
      if (!row) throw new AuthError("This tab is not given to the user by any of their roles", 403);
      if (row.active === input.active) return row;
      if (!canToggleModule(actor, profile, row)) {
        throw new AuthError(row.active ? "You can only switch tabs for yourself or for people below your level." : `“${row.name}” was switched off by Level ${row.set_by_level}. Only that level or higher can switch it back on.`, 403);
      }
      if (input.active) await client.query("DELETE FROM user_permission_overrides WHERE user_id = $1 AND permission_id = $2", [id, input.permission_id]);
      else await client.query("INSERT INTO user_permission_overrides (user_id, permission_id, set_by_level, set_by_user_id) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, permission_id) DO UPDATE SET set_by_level = EXCLUDED.set_by_level, set_by_user_id = EXCLUDED.set_by_user_id", [id, input.permission_id, actor.level, actor.id]);
      return { ...row, active: input.active };
    });
    await audit(actor, changed.active ? "user.tab_enabled" : "user.tab_disabled", "user", id, { tab: changed.name });
    return ok({ permission_id: input.permission_id, active: input.active });
  } catch (error) { return apiError(error); }
}
