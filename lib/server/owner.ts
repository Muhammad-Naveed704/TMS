import "server-only";
import type { PoolClient } from "pg";
import type { AuthUser } from "./auth";
import type { PlatformAdmin } from "./platform-auth";

/** SQL to add to a users query (alias u): company users never see the owner; the owner (L0) sees everyone. */
export const hideOwners = (actor: Pick<AuthUser, "level">) => (actor.level === 0 ? "" : " AND u.platform_admin_id IS NULL");
/** Same for roles (alias r): the L0 role is not shown to company users. */
export const hideOwnerRoles = (actor: Pick<AuthUser, "level">) => (actor.level === 0 ? "" : " AND r.level > 0");

/**
 * The application owner (a platform admin) is the hidden Level 0 user of every company. The user row is created the
 * first time the owner opens a company; it has no usable password of its own (the owner signs in with the platform
 * email + password) and company users never see it.
 */
export async function ensureOwnerUser(client: PoolClient, organizationId: string, admin: PlatformAdmin) {
  const existing = await client.query("SELECT id FROM users WHERE organization_id = $1 AND platform_admin_id = $2", [organizationId, admin.id]);
  let userId = existing.rows[0]?.id as string | undefined;
  if (userId) {
    await client.query("UPDATE users SET name = $2, status = 'active' WHERE id = $1", [userId, admin.name]);
  } else {
    // Use the owner's email; if a company user already has it, use a private address instead.
    const taken = await client.query("SELECT 1 FROM users WHERE organization_id = $1 AND lower(email) = lower($2)", [organizationId, admin.email]);
    const email = taken.rowCount ? `owner+${admin.id.slice(0, 8)}@fleetpulse.owner` : admin.email;
    const created = await client.query(
      `INSERT INTO users (organization_id, name, email, job_title, password_hash, status, force_password_change, platform_admin_id)
       VALUES ($1, $2, lower($3), 'FleetPulse owner', crypt(encode(gen_random_bytes(24), 'hex'), gen_salt('bf', 8)), 'active', false, $4)
       RETURNING id`,
      [organizationId, admin.name, email, admin.id]);
    userId = created.rows[0].id as string;
  }
  await client.query(
    `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE organization_id = $2 AND code = 'super_admin'
     ON CONFLICT DO NOTHING`, [userId, organizationId]);
  return userId;
}
