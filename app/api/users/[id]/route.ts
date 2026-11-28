import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { db, transaction } from "@/lib/server/db";
import { strongPassword } from "@/lib/server/password-policy";
import { AuthError } from "@/lib/server/auth-errors";
import { assertAssignableRoles, assertCanManageLevel, userLevel } from "@/lib/server/hierarchy";

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(), email: z.email().optional(), phone: z.string().trim().max(40).optional().nullable(),
  job_title: z.string().trim().max(100).optional().nullable(), password: strongPassword.optional(),
  status: z.enum(["active", "invited", "suspended"]).optional(), force_password_change: z.boolean().optional(),
  role_ids: z.array(z.uuid()).min(1).optional(),
});
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("users.manage"); const { id } = await params; const input = patchSchema.parse(await request.json());
    const user = await transaction(async (client) => {
      const level = await userLevel(client, actor.organizationId, id);
      if (level === null) return null;
      if (id === actor.id) {
        // Your own profile: name, email, phone, job title and password only.
        if (input.role_ids || input.status || input.force_password_change !== undefined) throw new AuthError("You cannot change your own roles or status. Ask someone above your level.", 403);
      } else {
        assertCanManageLevel(actor, level, "user");
      }
      if (input.role_ids) await assertAssignableRoles(client, actor, input.role_ids);
      const fields = Object.entries(input).filter(([key]) => !["role_ids", "password"].includes(key));
      const values = fields.map(([, value]) => value); const assignments = fields.map(([key], index) => `${key === "email" ? "email" : key} = ${key === "email" ? `lower($${index + 1})` : `$${index + 1}`}`);
      if (input.password) { values.push(input.password); assignments.push(`password_hash = crypt($${values.length}, gen_salt('bf', 12))`); }
      let result;
      if (assignments.length) { values.push(id, actor.organizationId); result = await client.query(`UPDATE users SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING id, name, email, phone, job_title, status, force_password_change, last_login_at, created_at`, values); }
      else result = await client.query("SELECT id, name, email, phone, job_title, status, force_password_change, last_login_at, created_at FROM users WHERE id = $1 AND organization_id = $2", [id, actor.organizationId]);
      if (!result.rowCount) return null;
      if (input.role_ids) { await client.query("DELETE FROM user_roles WHERE user_id = $1", [id]); for (const roleId of input.role_ids) await client.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)", [id, roleId]); }
      return result.rows[0];
    });
    if (!user) return Response.json({ error: "User not found" }, { status: 404 });
    await audit(actor, "user.updated", "user", id, { fields: Object.keys(input) }); return ok(user);
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("users.manage"); const { id } = await params;
    if (id === actor.id) return Response.json({ error: "You cannot delete your own account" }, { status: 409 });
    const level = await transaction((client) => userLevel(client, actor.organizationId, id));
    if (level === null) return Response.json({ error: "User not found" }, { status: 404 });
    assertCanManageLevel(actor, level, "user");
    const target = await db().query(`SELECT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 AND r.code = 'super_admin') AS is_admin`, [id]);
    if (target.rows[0]?.is_admin) { const admins = await db().query(`SELECT COUNT(DISTINCT u.id)::int AS count FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.organization_id=$1 AND u.status='active' AND r.code='super_admin'`, [actor.organizationId]); if (admins.rows[0].count <= 1) return Response.json({ error: "The last active Super Admin cannot be deleted" }, { status: 409 }); }
    const result = await db().query("DELETE FROM users WHERE id=$1 AND organization_id=$2 RETURNING id,email", [id, actor.organizationId]);
    if (!result.rowCount) return Response.json({ error: "User not found" }, { status: 404 });
    await audit(actor, "user.deleted", "user", id, { email: result.rows[0].email }); return Response.json({ success: true });
  } catch (error) { return apiError(error); }
}
