import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";

type Context = { params: Promise<{ id: string }> };

const statsSql = `
  SELECT o.id, o.name, o.slug, o.status, o.plan, o.contact_email, o.notes, o.timezone, o.currency, o.created_at,
    (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id AND u.platform_admin_id IS NULL)::int AS users,
    (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id AND u.platform_admin_id IS NULL AND u.status = 'active')::int AS active_users,
    (SELECT COUNT(*) FROM vehicles v WHERE v.organization_id = o.id)::int AS vehicles,
    (SELECT COUNT(*) FROM drivers d WHERE d.organization_id = o.id)::int AS drivers,
    (SELECT COUNT(*) FROM clients c WHERE c.organization_id = o.id)::int AS clients,
    (SELECT COUNT(*) FROM shipments s WHERE s.organization_id = o.id)::int AS shipments,
    (SELECT COUNT(*) FROM shipments s WHERE s.organization_id = o.id AND s.created_at >= now() - interval '30 days')::int AS shipments_30d,
    (SELECT COALESCE(SUM(freight_amount), 0) FROM shipments s WHERE s.organization_id = o.id AND s.status <> 'cancelled' AND s.created_at >= now() - interval '30 days') AS revenue_30d,
    (SELECT MAX(u.last_login_at) FROM users u WHERE u.organization_id = o.id AND u.platform_admin_id IS NULL) AS last_login_at
  FROM organizations o WHERE o.id = $1`;

export async function GET(_request: Request, { params }: Context) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const [company, admins, activity] = await Promise.all([
      db().query(statsSql, [id]),
      db().query(
        `SELECT u.id, u.name, u.email, u.status, u.last_login_at, u.force_password_change, MIN(r.level)::int AS level
         FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
         WHERE u.organization_id = $1 AND u.platform_admin_id IS NULL GROUP BY u.id HAVING MIN(r.level) <= 1 ORDER BY MIN(r.level), u.name`,
        [id],
      ),
      db().query(
        `SELECT a.id, a.action, a.metadata, a.created_at, p.name AS admin_name FROM platform_audit_logs a LEFT JOIN platform_admins p ON p.id = a.admin_id
         WHERE a.organization_id = $1 ORDER BY a.created_at DESC LIMIT 15`,
        [id],
      ),
    ]);
    if (!company.rowCount) return Response.json({ error: "Company not found" }, { status: 404 });
    return ok({ ...company.rows[0], admins: admins.rows, activity: activity.rows });
  } catch (error) { return apiError(error); }
}

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(["active", "suspended"]).optional(),
  plan: z.enum(["trial", "standard", "enterprise"]).optional(),
  contact_email: z.email().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
}).refine((v) => Object.keys(v).length > 0, "Nothing to update");

/** Edit company details or suspend / reactivate it (suspended companies cannot sign in). */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const input = patchSchema.parse(await request.json());
    const entries = Object.entries(input).filter(([, v]) => v !== undefined);
    const result = await db().query(`UPDATE organizations SET ${entries.map(([k], i) => `${k} = $${i + 1}`).join(", ")} WHERE id = $${entries.length + 1} RETURNING id, name, status`, [...entries.map(([, v]) => v), id]);
    if (!result.rowCount) return Response.json({ error: "Company not found" }, { status: 404 });
    // Suspending signs everyone in that company out immediately.
    if (input.status === "suspended") await db().query("DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE organization_id = $1)", [id]);
    await platformAudit(admin, input.status ? `company.${input.status === "active" ? "activated" : "suspended"}` : "company.updated", id, { fields: entries.map(([k]) => k) });
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}
