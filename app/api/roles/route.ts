import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { hideOwnerRoles } from "@/lib/server/owner";
import { db, transaction } from "@/lib/server/db";
import { assertCanManageLevel, assertGrantable, canManageLevel } from "@/lib/server/hierarchy";

const schema = z.object({
  code: z.string().trim().regex(/^[a-z][a-z0-9_]{2,39}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0f5448"),
  level: z.coerce.number().int().min(1).max(4),
  permission_ids: z.array(z.uuid()).default([]),
});

export async function GET() {
  try {
    const actor = await requirePermission("roles.manage");
    const result = await db().query(`SELECT r.*,
      COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id',p.id,'code',p.code,'name',p.name,'module',p.module)) FILTER (WHERE p.id IS NOT NULL AND rp.active),'[]'::jsonb) AS permissions,
      COALESCE(jsonb_agg(DISTINCT jsonb_build_object('permission_id',rp.permission_id,'active',rp.active,'set_by_level',rp.set_by_level)) FILTER (WHERE rp.permission_id IS NOT NULL),'[]'::jsonb) AS grants,
      COUNT(DISTINCT ur.user_id)::int AS user_count
      FROM roles r LEFT JOIN role_permissions rp ON rp.role_id=r.id LEFT JOIN permissions p ON p.id=rp.permission_id LEFT JOIN user_roles ur ON ur.role_id=r.id
      WHERE r.organization_id=$1${hideOwnerRoles(actor)} GROUP BY r.id ORDER BY r.level, r.is_system DESC, r.name`, [actor.organizationId]);
    // `manageable` tells the UI whether to show edit / toggle / delete controls for this viewer.
    return ok(result.rows.map((role) => ({ ...role, manageable: canManageLevel(actor, role.level) })));
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("roles.manage");
    const input = schema.parse(await request.json());
    assertCanManageLevel(actor, input.level);
    const role = await transaction(async (client) => {
      await assertGrantable(client, actor, input.permission_ids);
      const result = await client.query("INSERT INTO roles (organization_id,code,name,description,color,level) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *", [actor.organizationId, input.code, input.name, input.description, input.color, input.level]);
      for (const permissionId of input.permission_ids) await client.query("INSERT INTO role_permissions (role_id,permission_id,active,set_by_level) VALUES ($1,$2,true,$3)", [result.rows[0].id, permissionId, actor.level]);
      return result.rows[0];
    });
    await audit(actor, "role.created", "role", role.id, { level: input.level, permissions: input.permission_ids });
    return created(role);
  } catch (error) { return apiError(error); }
}
