import "server-only";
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
