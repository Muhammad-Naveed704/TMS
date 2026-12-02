import "server-only";
import { db } from "./db";

const IDLE_HOURS = 24;

/** Live (not expired, not idle) sessions. `userId` limits to one person; otherwise the whole company. */
export async function listSessions(organizationId: string, currentHash: string | null, userId?: string, showOwners = false) {
  const result = await db().query(
    `SELECT s.id, s.user_id, u.name AS user_name, u.email AS user_email, host(s.ip_address) AS ip_address, s.user_agent,
       s.created_at, s.last_seen_at, s.expires_at, (s.token_hash = $2) AS current
     FROM auth_sessions s JOIN users u ON u.id = s.user_id
     WHERE u.organization_id = $1 AND s.expires_at > now() AND s.last_seen_at > now() - make_interval(hours => $3)
       AND ($4::uuid IS NULL OR s.user_id = $4::uuid) AND ($5 OR u.platform_admin_id IS NULL)
     ORDER BY (s.token_hash = $2) DESC NULLS LAST, s.last_seen_at DESC
     LIMIT 300`,
    [organizationId, currentHash, IDLE_HOURS, userId ?? null, showOwners],
  );
  return result.rows;
}
