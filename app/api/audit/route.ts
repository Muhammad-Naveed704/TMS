import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { readPaging } from "@/lib/server/paging";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Activity history with search and filters: ?q=&entity=&from=&to=&page=&pageSize= */
export async function GET(request: Request) {
  try {
    const user = await requirePermission("audit.view");
    const url = new URL(request.url);
    const paging = readPaging(url, 25) ?? { page: 1, pageSize: 25, limit: 25, offset: 0 };
    const values: unknown[] = [user.organizationId];
    const where = ["a.organization_id = $1"];
    const add = (sql: (n: number) => string, value: unknown) => { values.push(value); where.push(sql(values.length)); };
    const q = url.searchParams.get("q")?.trim();
    if (q) add((n) => `(a.action ILIKE $${n} OR a.entity_type ILIKE $${n} OR u.name ILIKE $${n} OR u.email ILIKE $${n} OR a.metadata::text ILIKE $${n})`, `%${q}%`);
    const entity = url.searchParams.get("entity");
    if (entity) add((n) => `a.entity_type = $${n}`, entity);
    const from = url.searchParams.get("from");
    if (from && DAY.test(from)) add((n) => `a.created_at >= ($${n}::date::timestamp AT TIME ZONE 'Asia/Karachi')`, from);
    const to = url.searchParams.get("to");
    if (to && DAY.test(to)) add((n) => `a.created_at < (($${n}::date + 1)::timestamp AT TIME ZONE 'Asia/Karachi')`, to);
    const sqlWhere = where.join(" AND ");
    const [rows, total, entities] = await Promise.all([
      db().query(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at, host(a.ip_address) AS ip_address, a.user_agent,
           u.name AS actor_name, u.email AS actor_email
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
         WHERE ${sqlWhere} ORDER BY a.created_at DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT COUNT(*)::int AS n FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id WHERE ${sqlWhere}`, values),
      db().query("SELECT DISTINCT entity_type FROM audit_logs WHERE organization_id = $1 ORDER BY 1", [user.organizationId]),
    ]);
    return ok({ rows: rows.rows, total: total.rows[0].n, page: paging.page, pageSize: paging.pageSize, entities: entities.rows.map((row) => row.entity_type as string) });
  } catch (error) { return apiError(error); }
}
