import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

/** Fleet positions plus each vehicle's open (planned / in-transit) load. */
export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.tracking")).organizationId;
    const url = new URL(request.url);
    const values: unknown[] = [orgId];
    const where = ["v.organization_id = $1"];
    const q = url.searchParams.get("q")?.trim();
    if (q) {
      values.push(`%${q}%`);
      const p = `$${values.length}`;
      where.push(`(v.registration_number ILIKE ${p} OR v.current_location ILIKE ${p} OR v.make ILIKE ${p} OR d.name ILIKE ${p} OR l.origin_city ILIKE ${p} OR l.destination_city ILIKE ${p})`);
    }
    const status = url.searchParams.get("status");
    if (status && status !== "all") { values.push(status); where.push(`v.status::text = $${values.length}`); }

    const [vehicles, counts, settings] = await Promise.all([
      db().query(
        `SELECT v.id, v.registration_number, v.make, v.model, v.vehicle_type, v.capacity_tons, v.status,
           v.latitude, v.longitude,
           CASE WHEN g.last_position_at IS NOT NULL THEN CONCAT(ROUND(v.latitude, 5), ', ', ROUND(v.longitude, 5)) ELSE v.current_location END AS current_location,
           v.fuel_level, v.odometer_km, v.next_service_on, v.updated_at,
           g.id AS gps_device_id, g.status AS gps_status, g.last_position_at AS gps_fix_time,
           gp.speed_kmh AS gps_speed_kmh, gp.ignition AS gps_ignition,
           l.id AS load_id, l.load_number, l.status AS load_status, l.origin_city, l.destination_city,
           l.planned_departure_at, l.departed_at,
           d.name AS driver_name, d.phone AS driver_phone,
           (SELECT COUNT(*)::int FROM shipments s WHERE s.load_id = l.id) AS shipment_count,
           (SELECT COALESCE(ROUND(AVG(s.progress)), 0)::int FROM shipments s WHERE s.load_id = l.id) AS progress,
           (SELECT COALESCE(SUM(s.cargo_weight_tons), 0) FROM shipments s WHERE s.load_id = l.id AND s.status <> 'cancelled') AS load_weight,
           (SELECT COALESCE(json_agg(json_build_object('shipment_number', s.shipment_number, 'client_name', c.name, 'status', s.status,
              'origin_city', s.origin_city, 'origin_address', s.origin_address, 'destination_city', s.destination_city, 'destination_address', s.destination_address)
              ORDER BY s.created_at), '[]'::json)
            FROM shipments s JOIN clients c ON c.id = s.client_id WHERE s.load_id = l.id AND s.status <> 'cancelled') AS stops
         FROM vehicles v
         LEFT JOIN gps_devices g ON g.vehicle_id = v.id AND g.organization_id = v.organization_id
         LEFT JOIN LATERAL (SELECT speed_kmh, ignition FROM gps_positions WHERE device_id = g.id AND valid ORDER BY fix_time DESC LIMIT 1) gp ON true
         LEFT JOIN loads l ON l.vehicle_id = v.id AND l.status IN ('planned', 'in_transit')
         LEFT JOIN drivers d ON d.id = l.driver_id
         WHERE ${where.join(" AND ")}
         ORDER BY CASE v.status WHEN 'on_route' THEN 0 WHEN 'available' THEN 1 WHEN 'maintenance' THEN 2 ELSE 3 END, v.registration_number`,
        values,
      ),
      db().query("SELECT status::text, COUNT(*)::int AS count FROM vehicles WHERE organization_id = $1 GROUP BY status", [orgId]),
      db().query("SELECT settings->>'live_tracking' AS live_tracking FROM organizations WHERE id = $1", [orgId]),
    ]);
    const byStatus = Object.fromEntries(counts.rows.map((row) => [row.status, row.count]));
    return ok({
      vehicles: vehicles.rows,
      counts: { on_route: byStatus.on_route ?? 0, available: byStatus.available ?? 0, maintenance: byStatus.maintenance ?? 0, offline: byStatus.offline ?? 0 },
      live_tracking: settings.rows[0]?.live_tracking !== "false",
      fetched_at: new Date().toISOString(),
    });
  } catch (error) { return apiError(error); }
}
