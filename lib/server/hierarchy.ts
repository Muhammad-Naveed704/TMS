import "server-only";
import type { PoolClient } from "pg";
import { AuthError } from "./auth-errors";
import type { AuthUser } from "./auth";

/**
 * Role hierarchy rules
 *  - Levels: 0 Super Admin (application owner, above everyone), 1 top management, 2 middle management, 3 lower management, 4 staff.
 *  - A user's level is the highest authority (lowest number) among their roles.
 *  - You can only manage roles / users at a LOWER tier (strictly higher number) than yourself.
 *  - You can only grant permissions you hold yourself.
 */
export const LEVEL_NAMES: Record<number, string> = { 0: "Super Admin", 1: "Top management", 2: "Middle management", 3: "Lower management", 4: "Staff" };

export const canManageLevel = (actor: AuthUser, level: number) => level > actor.level;

export function assertCanManageLevel(actor: AuthUser, level: number, what = "role") {
  if (!canManageLevel(actor, level)) {
    throw new AuthError(`You are Level ${actor.level} (${LEVEL_NAMES[actor.level] ?? "no role"}). Only a higher level can manage a Level ${level} ${what}.`, 403);
  }
}

/** Throws if any of the permission ids is one the actor does not hold. */
export async function assertGrantable(client: PoolClient, actor: AuthUser, permissionIds: string[]) {
  if (!permissionIds.length) return;
  const result = await client.query("SELECT code, name FROM permissions WHERE id = ANY($1::uuid[])", [permissionIds]);
  const missing = result.rows.filter((p) => !actor.permissions.includes(p.code));
  if (missing.length) throw new AuthError(`You can only grant rights you have yourself. Not allowed: ${missing.map((p) => p.name).join(", ")}`, 403);
}

/** Level of a role (404-style error when it does not exist in the org). */
export async function roleLevel(client: PoolClient, orgId: string, roleId: string) {
  const result = await client.query("SELECT level, is_system, code FROM roles WHERE id = $1 AND organization_id = $2", [roleId, orgId]);
  if (!result.rowCount) throw new AuthError("Role not found", 403);
  return result.rows[0] as { level: number; is_system: boolean; code: string };
}

/** Effective level of a user (5 when the user has no role). */
export async function userLevel(client: PoolClient, orgId: string, userId: string) {
  const result = await client.query(
    "SELECT COALESCE(MIN(r.level), 5)::int AS level FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id WHERE u.id = $1 AND u.organization_id = $2 GROUP BY u.id",
    [userId, orgId],
  );
  return result.rowCount ? (result.rows[0].level as number) : null;
}

/** Every role being assigned must sit below the actor. */
export async function assertAssignableRoles(client: PoolClient, actor: AuthUser, roleIds: string[]) {
  const result = await client.query("SELECT id, name, level FROM roles WHERE organization_id = $1 AND id = ANY($2::uuid[])", [actor.organizationId, roleIds]);
  if (result.rowCount !== new Set(roleIds).size) throw new AuthError("One or more roles are invalid", 403);
  const blocked = result.rows.filter((r) => !canManageLevel(actor, r.level));
  if (blocked.length) throw new AuthError(`You can only assign roles below your level (Level ${actor.level}). Not allowed: ${blocked.map((r) => `${r.name} (L${r.level})`).join(", ")}`, 403);
}
