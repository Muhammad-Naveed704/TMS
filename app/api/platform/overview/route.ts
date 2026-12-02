import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePlatformAdmin } from "@/lib/server/platform-auth";

/** Platform-wide totals for the console home. */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const [totals, growth] = await Promise.all([
      db().query(`SELECT
        (SELECT COUNT(*) FROM organizations)::int AS companies,
        (SELECT COUNT(*) FROM organizations WHERE status = 'active')::int AS active_companies,
        (SELECT COUNT(*) FROM organizations WHERE status = 'suspended')::int AS suspended_companies,
        (SELECT COUNT(*) FROM organizations WHERE plan = 'trial')::int AS trial_companies,
        (SELECT COUNT(*) FROM users WHERE platform_admin_id IS NULL)::int AS users,
        (SELECT COUNT(*) FROM users WHERE platform_admin_id IS NULL AND last_login_at >= now() - interval '7 days')::int AS users_active_7d,
        (SELECT COUNT(*) FROM vehicles)::int AS vehicles,
        (SELECT COUNT(*) FROM shipments WHERE created_at >= now() - interval '30 days')::int AS shipments_30d`),
      db().query(`SELECT to_char(m, 'Mon YY') AS label,
          (SELECT COUNT(*) FROM organizations o WHERE o.created_at < m + interval '1 month')::int AS companies
        FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') AS m ORDER BY m`),
    ]);
    return ok({ ...totals.rows[0], growth: growth.rows });
  } catch (error) { return apiError(error); }
}
