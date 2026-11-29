import "server-only";
import type { PoolClient } from "pg";
import type { AuthUser } from "./auth";
import { canManageLevel } from "./hierarchy";

export const profileSelect = `
  SELECT u.id, u.name, u.email, u.phone, u.job_title, u.status, u.last_login_at, u.created_at,
    COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', r.id, 'name', r.name, 'color', r.color, 'level', r.level)) FILTER (WHERE r.id IS NOT NULL), '[]'::jsonb) AS roles,
    COALESCE(MIN(r.level), 5)::int AS level
  FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id`;

/** Same hierarchy rule as Team & roles: yourself, or someone below you if you can manage users. */
export function profileFlags(actor: AuthUser, row: { id: string; level: number }) {
  const isSelf = row.id === actor.id;
  return { is_self: isSelf, manageable: !isSelf && actor.permissions.includes("users.manage") && canManageLevel(actor, row.level), editable: isSelf || (actor.permissions.includes("users.manage") && canManageLevel(actor, row.level)) };
}

export type ModuleRow = { id: string; code: string; name: string; description: string | null; module: string; active: boolean; set_by_level: number | null; set_by_user_id: string | null };

/** Every right (tab) the user receives through their roles, and whether it is switched on for them. */
export async function userModules(client: Pick<PoolClient, "query">, userId: string): Promise<ModuleRow[]> {
  const result = await client.query(
    `SELECT DISTINCT p.id, p.code, p.name, p.description, p.module, p.sort_order,
       (o.user_id IS NULL) AS active, o.set_by_level, o.set_by_user_id
     FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id AND rp.active JOIN permissions p ON p.id = rp.permission_id
     LEFT JOIN user_permission_overrides o ON o.user_id = ur.user_id AND o.permission_id = p.id
     WHERE ur.user_id = $1 ORDER BY p.module, p.sort_order`,
    [userId],
  );
  return result.rows;
}

/**
 * May the actor switch this tab on/off for the profile owner?
 *  - your own tabs, or tabs of someone below you (when you manage users);
 *  - switching OFF is always allowed;
 *  - switching back ON is allowed unless someone above you switched it off.
 */
export function canToggleModule(actor: AuthUser, profile: { id: string; level: number }, row: Pick<ModuleRow, "active" | "set_by_level" | "set_by_user_id">) {
  if (!profileFlags(actor, profile).editable) return false;
  if (row.active) return true;
  return row.set_by_user_id === actor.id || (row.set_by_level ?? 0) >= actor.level;
}
