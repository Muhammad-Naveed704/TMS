import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

/** Document expiry register + incident summary for the Safety & compliance page. */
export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.compliance")).organizationId;
    const url = new URL(request.url);
    const windowDays = Math.min(Math.max(Number(url.searchParams.get("window") ?? 30) || 30, 1), 365);
    // "Today" is the Pakistan date, not the database server's (UTC) date.
    const TODAY = "(now() AT TIME ZONE 'Asia/Karachi')::date";
    const LOCAL = (column: string) => `(${column} AT TIME ZONE 'Asia/Karachi')`;

    const [documents, incidents, byType, byMonth] = await Promise.all([
      db().query(
        `WITH docs AS (
           SELECT 'driver' AS entity_type, id AS entity_id, name AS entity_name, employee_code AS entity_code, 'Driving license' AS document_type, license_expires_on AS expires_on
             FROM drivers WHERE organization_id = $1 AND license_expires_on IS NOT NULL
           UNION ALL
           SELECT 'vehicle', id, registration_number, make || ' ' || model, 'Insurance', insurance_expires_on
             FROM vehicles WHERE organization_id = $1 AND insurance_expires_on IS NOT NULL
           UNION ALL
           SELECT 'vehicle', id, registration_number, make || ' ' || model, 'Fitness certificate', fitness_expires_on
             FROM vehicles WHERE organization_id = $1 AND fitness_expires_on IS NOT NULL
           UNION ALL
           SELECT 'vehicle', id, registration_number, make || ' ' || model, 'Scheduled service', next_service_on
             FROM vehicles WHERE organization_id = $1 AND next_service_on IS NOT NULL
         )
         SELECT *, (expires_on - ${TODAY})::int AS days_left,
           CASE WHEN expires_on < ${TODAY} THEN 'expired' WHEN expires_on <= ${TODAY} + $2::int THEN 'expiring' ELSE 'valid' END AS state
         FROM docs ORDER BY expires_on, entity_name`,
        [orgId, windowDays],
      ),
      db().query(
        `SELECT COUNT(*) FILTER (WHERE status <> 'resolved')::int AS open_incidents,
           COUNT(*) FILTER (WHERE status = 'investigating')::int AS investigating_incidents,
           COUNT(*) FILTER (WHERE date_trunc('month', ${LOCAL("occurred_at")}) = date_trunc('month', ${TODAY}))::int AS incidents_this_month,
           COALESCE(SUM(cost) FILTER (WHERE date_trunc('year', ${LOCAL("occurred_at")}) = date_trunc('year', ${TODAY})), 0) AS incident_cost_ytd,
           COUNT(*) FILTER (WHERE date_trunc('year', ${LOCAL("occurred_at")}) = date_trunc('year', ${TODAY}))::int AS incidents_ytd,
           COUNT(*) FILTER (WHERE severity IN ('high', 'critical') AND status <> 'resolved')::int AS open_high_severity
         FROM compliance_incidents WHERE organization_id = $1`,
        [orgId],
      ),
      db().query(
        `SELECT incident_type, COUNT(*)::int AS count, COALESCE(SUM(cost), 0) AS cost
         FROM compliance_incidents WHERE organization_id = $1 AND ${LOCAL("occurred_at")} >= date_trunc('month', ${TODAY}) - interval '11 months'
         GROUP BY incident_type ORDER BY count DESC`,
        [orgId],
      ),
      db().query(
        `SELECT to_char(m.month, 'Mon YY') AS label, m.month::date AS month, COUNT(i.id)::int AS count, COALESCE(SUM(i.cost), 0) AS cost,
                (m.month = date_trunc('month', ${TODAY})) AS partial
         FROM generate_series(date_trunc('month', ${TODAY}) - interval '11 months', date_trunc('month', ${TODAY}), interval '1 month') AS m(month)
         LEFT JOIN compliance_incidents i ON i.organization_id = $1 AND date_trunc('month', ${LOCAL("i.occurred_at")}) = m.month
         GROUP BY m.month ORDER BY m.month`,
        [orgId],
      ),
    ]);

    const docs = documents.rows;
    const expired = docs.filter((d) => d.state === "expired").length;
    const expiring = docs.filter((d) => d.state === "expiring").length;
    const valid = docs.length - expired;
    return ok({
      window: windowDays,
      summary: {
        expired_documents: expired,
        expiring_documents: expiring,
        total_documents: docs.length,
        compliance_score: docs.length ? Math.round((valid / docs.length) * 1000) / 10 : 100,
        ...incidents.rows[0],
      },
      documents: docs,
      incidentsByType: byType.rows,
      incidentsByMonth: byMonth.rows,
    });
  } catch (error) { return apiError(error); }
}
