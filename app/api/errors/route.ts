import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { readPaging } from "@/lib/server/paging";

/** Failed requests of this company: ?level=error|warning&q=&page=&pageSize= (q also finds an Error ID). */
export async function GET(request: Request) {
  try {
    const user = await requirePermission("audit.view");
    const url = new URL(request.url);
    const paging = readPaging(url, 25) ?? { page: 1, pageSize: 25, limit: 25, offset: 0 };
    const values: unknown[] = [user.organizationId];
    const where = ["e.organization_id = $1"];
    const add = (sql: (n: number) => string, value: unknown) => { values.push(value); where.push(sql(values.length)); };
    const level = url.searchParams.get("level");
    if (level === "error" || level === "warning") add((n) => `e.level = $${n}`, level);
    const q = url.searchParams.get("q")?.trim();
    if (q) add((n) => `(e.message ILIKE $${n} OR e.path ILIKE $${n} OR e.request_id ILIKE $${n} OR u.name ILIKE $${n} OR e.status::text = trim(both '%' from $${n}))`, `%${q}%`);
    const sqlWhere = where.join(" AND ");
    const [rows, total, summary] = await Promise.all([
      db().query(
        `SELECT e.id, e.request_id, e.method, e.path, e.status, e.level, e.message, e.error_code, e.details, e.stack,
           host(e.ip_address) AS ip_address, e.user_agent, e.created_at, u.name AS user_name, u.email AS user_email
         FROM error_logs e LEFT JOIN users u ON u.id = e.user_id
         WHERE ${sqlWhere} ORDER BY e.created_at DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT COUNT(*)::int AS n FROM error_logs e LEFT JOIN users u ON u.id = e.user_id WHERE ${sqlWhere}`, values),
      db().query(
        `SELECT COUNT(*) FILTER (WHERE level = 'error')::int AS errors, COUNT(*) FILTER (WHERE level = 'warning')::int AS warnings
         FROM error_logs WHERE organization_id = $1 AND created_at > now() - interval '24 hours'`, [user.organizationId]),
    ]);
    return ok({ rows: rows.rows, total: total.rows[0].n, page: paging.page, pageSize: paging.pageSize, last24h: summary.rows[0] });
  } catch (error) { return apiError(error); }
}
