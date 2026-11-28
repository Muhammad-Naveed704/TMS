import "server-only";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";

/** Subdomains a company may not take. */
export const RESERVED_SLUGS = new Set(["www", "admin", "api", "app", "platform", "mail", "support", "help", "static", "assets", "login", "status", "blog", "docs"]);

/** Starter roles every new company gets (same as the seed). Levels: 0 Super Admin … 4 staff. */
export const DEFAULT_ROLES: { code: string; name: string; description: string; color: string; level: number; permissions: string[] | "all" }[] = [
  { code: "super_admin", name: "Super Admin", description: "Complete workspace and security access", color: "#ef6c3b", level: 0, permissions: "all" },
  { code: "viewer", name: "Executive Viewer", description: "Read-oriented dashboard and analytics access", color: "#64748b", level: 1, permissions: ["nav.control_tower", "nav.tracking", "nav.analytics", "nav.compliance"] },
  { code: "dispatcher", name: "Dispatcher", description: "Bookings, dispatch, tracking, fleet and drivers", color: "#0f766e", level: 2, permissions: ["nav.control_tower", "nav.shipments", "nav.tracking", "nav.routes", "nav.fleet", "nav.drivers", "nav.clients", "nav.maintenance"] },
  { code: "accountant", name: "Accountant", description: "Expenses, invoices and financial analytics", color: "#6366f1", level: 4, permissions: ["nav.control_tower", "nav.expenses", "nav.invoices", "nav.analytics"] },
];

export const DEFAULT_SETTINGS = { email_alerts: true, dispatch_alerts: true, maintenance_alerts: true, invoice_alerts: true, live_tracking: true, route_optimization: true, driver_hours_alerts: true };

/** Creates a company with its starter roles and a Super Admin user who must change the password on first login. */
export async function provisionCompany(client: PoolClient, input: {
  name: string; slug: string; plan: string; contact_email?: string | null; timezone: string; currency: string;
  admin_name: string; admin_email: string; admin_password: string;
}) {
  const org = await client.query(
    `INSERT INTO organizations (name, slug, plan, contact_email, timezone, currency, operations_email, settings, status)
     VALUES ($1, $2, $3, $4, $5, $6, $4, $7, 'active') RETURNING *`,
    [input.name, input.slug, input.plan, input.contact_email ?? input.admin_email, input.timezone, input.currency, JSON.stringify(DEFAULT_SETTINGS)],
  );
  const orgId = org.rows[0].id as string;
  let superAdminRoleId = "";
  for (const role of DEFAULT_ROLES) {
    const created = await client.query(
      "INSERT INTO roles (organization_id, code, name, description, color, is_system, level) VALUES ($1, $2, $3, $4, $5, true, $6) RETURNING id",
      [orgId, role.code, role.name, role.description, role.color, role.level],
    );
    const roleId = created.rows[0].id as string;
    if (role.code === "super_admin") superAdminRoleId = roleId;
    await client.query(
      role.permissions === "all"
        ? "INSERT INTO role_permissions (role_id, permission_id, active, set_by_level) SELECT $1, id, true, 0 FROM permissions"
        : "INSERT INTO role_permissions (role_id, permission_id, active, set_by_level) SELECT $1, id, true, 0 FROM permissions WHERE code = ANY($2::text[])",
      role.permissions === "all" ? [roleId] : [roleId, role.permissions],
    );
  }
  const admin = await client.query(
    `INSERT INTO users (organization_id, name, email, job_title, password_hash, status, force_password_change)
     VALUES ($1, $2, lower($3), 'Company administrator', crypt($4, gen_salt('bf', 12)), 'active', true) RETURNING id, name, email`,
    [orgId, input.admin_name, input.admin_email, input.admin_password],
  );
  await client.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [admin.rows[0].id, superAdminRoleId]);
  return { organization: org.rows[0], admin: admin.rows[0] };
}

/** Readable one-time password from a CSPRNG, e.g. "Fleet-7Kp9-Qx4r9a" (meets the password rules). */
export function temporaryPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const chunk = () => Array.from({ length: 4 }, () => chars[randomInt(chars.length)]).join("");
  return `Fleet-${chunk()}-${chunk()}9a`;
}
