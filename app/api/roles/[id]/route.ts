import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { transaction } from "@/lib/server/db";
import { AuthError } from "@/lib/server/auth-errors";
import { assertCanManageLevel, roleLevel } from "@/lib/server/hierarchy";

const schema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  level: z.coerce.number().int().min(1).max(4).optional(),
  permission_ids: z.array(z.uuid()).optional(),
});
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("roles.manage");
    const { id } = await params;
    const input = schema.parse(await request.json());
    const role = await transaction(async (client) => {
      const current = await roleLevel(client, actor.organizationId, id);
      assertCanManageLevel(actor, current.level);                 // can't touch your own tier or above
      if (input.level !== undefined) assertCanManageLevel(actor, input.level); // can't promote a role to your tier or above
      if (current.is_system && input.level !== undefined && input.level !== current.level) throw new Error("System role levels are fixed");
      const fields = Object.entries(input).filter(([key, value]) => key !== "permission_ids" && value !== undefined);
      if (fields.length) {
        await client.query(`UPDATE roles SET ${fields.map(([key], i) => `${key}=$${i + 1}`).join(",")} WHERE id=$${fields.length + 1} AND organization_id=$${fields.length + 2}`, [...fields.map(([, v]) => v), id, actor.organizationId]);
      }
      if (input.permission_ids) {
        // permission_ids = the rights that should be ON for this role.
        //  - any granted right may be switched OFF by a manager of this role;
        //  - a switched-off right may be switched back ON unless a superior switched it off;
        //  - a right never granted to this role can only be added by someone who holds it.
        const wanted = new Set(input.permission_ids);
        const rows = await client.query("SELECT p.id, p.code, p.name, rp.active, rp.set_by_level FROM permissions p LEFT JOIN role_permissions rp ON rp.permission_id = p.id AND rp.role_id = $1", [id]);
        const held = new Set(actor.permissions);
        const blocked: string[] = [];
        for (const p of rows.rows) {
          const exists = p.active !== null;
          const on = wanted.has(p.id);
          if (on && !exists) {
            if (!held.has(p.code)) { blocked.push(`${p.name} (you don't have this right)`); continue; }
            await client.query("INSERT INTO role_permissions (role_id,permission_id,active,set_by_level) VALUES ($1,$2,true,$3)", [id, p.id, actor.level]);
          } else if (on && exists && !p.active) {
            if (p.set_by_level < actor.level) { blocked.push(`${p.name} (switched off by Level ${p.set_by_level})`); continue; }
            await client.query("UPDATE role_permissions SET active=true, set_by_level=$3 WHERE role_id=$1 AND permission_id=$2", [id, p.id, actor.level]);
          } else if (!on && exists && p.active) {
            await client.query("UPDATE role_permissions SET active=false, set_by_level=$3 WHERE role_id=$1 AND permission_id=$2", [id, p.id, actor.level]);
          }
        }
        if (blocked.length) throw new AuthError(`Not allowed to switch on: ${blocked.join(", ")}`, 403);
      }
      return (await client.query("SELECT * FROM roles WHERE id=$1", [id])).rows[0];
    });
    await audit(actor, "role.updated", "role", id, { fields: Object.keys(input) });
    return ok(role);
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("roles.manage");
    const { id } = await params;
    const deleted = await transaction(async (client) => {
      const current = await roleLevel(client, actor.organizationId, id);
      assertCanManageLevel(actor, current.level);
      const result = await client.query("DELETE FROM roles WHERE id=$1 AND organization_id=$2 AND is_system=false AND NOT EXISTS(SELECT 1 FROM user_roles WHERE role_id=$1) RETURNING id", [id, actor.organizationId]);
      return Boolean(result.rowCount);
    });
    if (!deleted) return Response.json({ error: "System roles or roles assigned to users cannot be deleted" }, { status: 409 });
    await audit(actor, "role.deleted", "role", id);
    return Response.json({ success: true });
  } catch (error) { return apiError(error); }
}
