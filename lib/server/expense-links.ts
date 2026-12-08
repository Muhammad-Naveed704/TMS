import "server-only";
import { db } from "./db";

/**
 * Fills the missing side of an expense's truck / trip link, so it shows on the trip's expenses,
 * expense challan, trip summary and Trip profit:
 *  - trip given, no truck  → the trip's truck
 *  - truck given, no trip  → the trip that truck was on at the expense date (on the road first, else the closest one
 *    that had started by then and was not finished more than a day before)
 * Returns the ids to save and the trip number when it was linked automatically.
 */
export async function linkExpense(organizationId: string, input: { vehicle_id?: string | null; load_id?: string | null; incurred_at?: string | null }) {
  let vehicleId = input.vehicle_id ?? null;
  let loadId = input.load_id ?? null;
  let autoLoad: string | null = null;
  if (loadId && !vehicleId) {
    const trip = await db().query("SELECT vehicle_id FROM loads WHERE id = $1 AND organization_id = $2", [loadId, organizationId]);
    vehicleId = trip.rows[0]?.vehicle_id ?? null;
  }
  if (vehicleId && !loadId) {
    const at = input.incurred_at ?? new Date().toISOString();
    const trip = await db().query(
      `SELECT id, load_number FROM loads
       WHERE organization_id = $1 AND vehicle_id = $2 AND status <> 'cancelled'
         AND COALESCE(departed_at, planned_departure_at, created_at) <= $3::timestamptz + interval '1 day'
         AND (completed_at IS NULL OR completed_at >= $3::timestamptz - interval '1 day')
       ORDER BY (status = 'in_transit') DESC, COALESCE(departed_at, planned_departure_at, created_at) DESC
       LIMIT 1`,
      [organizationId, vehicleId, at],
    );
    if (trip.rowCount) { loadId = trip.rows[0].id; autoLoad = trip.rows[0].load_number; }
  }
  return { vehicle_id: vehicleId, load_id: loadId, auto_load_number: autoLoad };
}
