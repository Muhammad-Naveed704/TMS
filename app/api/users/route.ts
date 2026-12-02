import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { hideOwners } from "@/lib/server/owner";
import { db, transaction } from "@/lib/server/db";
import { strongPassword } from "@/lib/server/password-policy";
import { assertAssignableRoles, canManageLevel } from "@/lib/server/hierarchy";

const createSchema = z.object({
  name: z.string().trim().min(2).max(120), email: z.email(), phone: z.string().trim().max(40).optional().nullable(),
  job_title: z.string().trim().max(100).optional().nullable(), password: strongPassword,
  status: z.enum(["active", "invited", "suspended"]).default("active"), role_ids: z.array(z.uuid()).min(1),
});

export async function GET() {
  try {
    const actor = await requirePermission("users.manage");
    const result = await db().query(`SELECT u.id, u.name, u.email, u.phone, u.job_title, u.status, u.force_password_change, u.last_login_at, u.created_at,
      u.two_factor_enabled_at IS NOT NULL AS two_factor_enabled,
      COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'color', r.color, 'level', r.level)) FILTER (WHERE r.id IS NOT NULL), '[]'::jsonb) AS roles,
      COALESCE(MIN(r.level), 5)::int AS level
      FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.organization_id = $1${hideOwners(actor)} GROUP BY u.id ORDER BY u.created_at`, [actor.organizationId]);
    // manageable = this viewer may edit / suspend / delete the user (strictly lower tier, never yourself).
    return ok(result.rows.map((u) => ({ ...u, manageable: u.id !== actor.id && canManageLevel(actor, u.level), is_self: u.id === actor.id })));
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("users.manage"); const input = createSchema.parse(await request.json());
    const user = await transaction(async (client) => {
      await assertAssignableRoles(client, actor, input.role_ids);
      const result = await client.query(`INSERT INTO users (organization_id, name, email, phone, job_title, password_hash, status, force_password_change)
        VALUES ($1,$2,lower($3),$4,$5,crypt($6, gen_salt('bf', 12)),$7,true) RETURNING id, name, email, phone, job_title, status, force_password_change, created_at`,
        [actor.organizationId, input.name, input.email, input.phone, input.job_title, input.password, input.status]);
      for (const roleId of input.role_ids) await client.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)", [result.rows[0].id, roleId]);
      return result.rows[0];
    });
    await audit(actor, "user.created", "user", user.id, { email: user.email, roles: input.role_ids });
    return created(user);
  } catch (error) { return apiError(error); }
}
