import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

export async function GET() {
  try {
    const orgId = (await requirePermission("nav.control_tower")).organizationId;
    const [
      shipmentStats,
      fleetStats,
      financeStats,
      driverStats,
      trend,
      recent,
      alerts,
    ] = await Promise.all([
      db().query(
        `SELECT COUNT(*) FILTER (WHERE status NOT IN ('delivered','cancelled'))::int AS active_shipments, COUNT(*) FILTER (WHERE status = 'in_transit')::int AS in_transit, COUNT(*) FILTER (WHERE status = 'delivered' AND delivered_at::date = CURRENT_DATE)::int AS delivered_today, COUNT(*) FILTER (WHERE status = 'delayed')::int AS exceptions, COALESCE(ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'delivered' AND delivered_at <= eta) / NULLIF(COUNT(*) FILTER (WHERE status = 'delivered'), 0), 1), 100) AS on_time_rate FROM shipments WHERE organization_id = $1`,
        [orgId],
      ),
      db().query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'on_route')::int AS on_route, COUNT(*) FILTER (WHERE status = 'available')::int AS available, COUNT(*) FILTER (WHERE status = 'maintenance')::int AS maintenance, ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'on_route') / NULLIF(COUNT(*),0), 1) AS utilization FROM vehicles WHERE organization_id = $1`,
        [orgId],
      ),
      db().query(
        `SELECT COALESCE(SUM(freight_amount) FILTER (WHERE created_at >= date_trunc('month', CURRENT_DATE)), 0) AS revenue, COALESCE((SELECT SUM(amount) FROM trip_expenses WHERE organization_id = $1 AND incurred_at >= date_trunc('month', CURRENT_DATE)), 0) AS expenses, COALESCE((SELECT SUM(total_amount) FROM invoices WHERE organization_id = $1 AND status IN ('sent','overdue')), 0) AS receivables FROM shipments WHERE organization_id = $1`,
        [orgId],
      ),
      db().query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'available')::int AS available, ROUND(AVG(safety_score), 1) AS average_score, COUNT(*) FILTER (WHERE current_hours >= 7)::int AS hours_alerts FROM drivers WHERE organization_id = $1`,
        [orgId],
      ),
      db().query(
        `SELECT calendar.day::date AS date, to_char(calendar.day, 'Mon DD') AS day, COALESCE(SUM(s.freight_amount), 0) AS revenue, COUNT(s.id)::int AS loads FROM generate_series(CURRENT_DATE - 89, CURRENT_DATE, interval '1 day') AS calendar(day) LEFT JOIN shipments s ON s.organization_id = $1 AND s.created_at::date = calendar.day::date GROUP BY calendar.day ORDER BY calendar.day`,
        [orgId],
      ),
      db().query(
        `SELECT s.id, s.shipment_number, s.consignment_number, s.origin_city, s.destination_city, s.status, s.progress, s.eta, s.freight_amount, c.name AS client_name, d.name AS driver_name, v.registration_number FROM shipments s JOIN clients c ON c.id = s.client_id LEFT JOIN drivers d ON d.id = s.driver_id LEFT JOIN vehicles v ON v.id = s.vehicle_id WHERE s.organization_id = $1 ORDER BY s.created_at DESC LIMIT 6`,
        [orgId],
      ),
      db().query(
        `SELECT 'license' AS type, name || ' license expires soon' AS title, license_expires_on::text AS due FROM drivers WHERE organization_id = $1 AND license_expires_on BETWEEN CURRENT_DATE AND CURRENT_DATE + 30 UNION ALL SELECT 'service', registration_number || ' service is due', next_service_on::text FROM vehicles WHERE organization_id = $1 AND next_service_on BETWEEN CURRENT_DATE AND CURRENT_DATE + 14 ORDER BY due LIMIT 6`,
        [orgId],
      ),
    ]);
    return ok({
      shipments: shipmentStats.rows[0],
      fleet: fleetStats.rows[0],
      finance: financeStats.rows[0],
      drivers: driverStats.rows[0],
      trend: trend.rows,
      recentShipments: recent.rows,
      alerts: alerts.rows,
    });
  } catch (error) {
    return apiError(error);
  }
}
