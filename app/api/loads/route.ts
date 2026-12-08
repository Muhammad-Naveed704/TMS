import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";
import { assertCapacity, attachShipments } from "@/lib/server/loads";
import { assertFreeForNewTrip, freeDrivers, freeTrucks } from "@/lib/server/availability";

const createLoadSchema = z.object({
  vehicle_id: z.uuid(),
  driver_id: z.uuid(),
  shipment_ids: z.array(z.uuid()).min(1, "Select at least one shipment").max(50),
  planned_departure_at: z.iso.datetime().optional().nullable(),
  origin_city: z.string().trim().min(2).max(100).optional().nullable(),
  destination_city: z.string().trim().min(2).max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const loadSelect = `
  SELECT l.*, v.registration_number, v.make AS vehicle_make, v.model AS vehicle_model, v.capacity_tons,
    d.name AS driver_name, d.phone AS driver_phone,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', s.id, 'shipment_number', s.shipment_number, 'consignment_number', s.consignment_number,
        'client_name', c.name, 'origin_city', s.origin_city, 'destination_city', s.destination_city,
        'cargo_description', s.cargo_description, 'cargo_weight_tons', s.cargo_weight_tons,
        'freight_amount', s.freight_amount, 'status', s.status, 'progress', s.progress
      ) ORDER BY s.created_at)
      FROM shipments s JOIN clients c ON c.id = s.client_id WHERE s.load_id = l.id
    ), '[]'::json) AS shipments,
    (SELECT COALESCE(SUM(e.amount), 0) FROM trip_expenses e WHERE e.load_id = l.id AND e.status <> 'rejected') AS expense_total
  FROM loads l
  JOIN vehicles v ON v.id = l.vehicle_id
  JOIN drivers d ON d.id = l.driver_id
`;

/**
 * Everything the dispatch board needs in one round trip.
 * `?done=all` (or a number of days, default 14) sets how far back completed / cancelled loads go.
 * Open loads are fetched on their own so old finished loads never push them out of the limit.
 */
export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.routes")).organizationId;
    const doneParam = new URL(request.url).searchParams.get("done") ?? "14";
    const doneDays = doneParam === "all" ? null : Math.min(365, Math.max(1, Math.trunc(Number(doneParam)) || 14));
    const [open, finished, unassigned, vehicles, drivers, settings] = await Promise.all([
      db().query(
        `${loadSelect} WHERE l.organization_id = $1 AND l.status IN ('planned', 'in_transit')
         ORDER BY l.created_at DESC LIMIT 300`,
        [orgId],
      ),
      db().query(
        `${loadSelect} WHERE l.organization_id = $1 AND l.status IN ('completed', 'cancelled')
           AND ($2::int IS NULL OR l.updated_at >= now() - make_interval(days => $2::int))
         ORDER BY COALESCE(l.completed_at, l.updated_at) DESC LIMIT 300`,
        [orgId, doneDays],
      ),
      db().query(
        `SELECT s.id, s.shipment_number, s.consignment_number, c.name AS client_name, s.origin_city, s.destination_city,
           s.cargo_description, s.cargo_weight_tons, s.freight_amount, s.created_at
         FROM shipments s JOIN clients c ON c.id = s.client_id
         WHERE s.organization_id = $1 AND s.status = 'pending' AND s.load_id IS NULL
         ORDER BY s.created_at`,
        [orgId],
      ),
      freeTrucks(orgId),
      freeDrivers(orgId),
      db().query("SELECT COALESCE((settings->>'route_optimization')::boolean, true) AS route_optimization FROM organizations WHERE id = $1", [orgId]),
    ]);
    return ok({ loads: [...open.rows, ...finished.rows], unassigned: unassigned.rows, vehicles, drivers, route_optimization: settings.rows[0]?.route_optimization ?? true });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission("nav.routes");
    const orgId = user.organizationId;
    const input = createLoadSchema.parse(await request.json());
    const record = await transaction(async (client) => {
      await assertFreeForNewTrip(client, orgId, input.vehicle_id, input.driver_id);
      const picked = await client.query(
        "SELECT id, origin_city, destination_city FROM shipments WHERE id = ANY($1::uuid[]) AND organization_id = $2 AND status = 'pending' AND load_id IS NULL ORDER BY array_position($1::uuid[], id)",
        [input.shipment_ids, orgId],
      );
      if (picked.rowCount !== new Set(input.shipment_ids).size) throw new HttpError("Some shipments are no longer pending or already belong to another load");
      const loadNumber = `LD-${`${Date.now()}`.slice(-8)}`;
      const result = await client.query(
        `INSERT INTO loads (organization_id, load_number, vehicle_id, driver_id, origin_city, destination_city, planned_departure_at, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [
          orgId, loadNumber, input.vehicle_id, input.driver_id,
          input.origin_city || picked.rows[0].origin_city,
          input.destination_city || picked.rows.at(-1).destination_city,
          input.planned_departure_at ?? null, input.notes ?? null,
        ],
      );
      const load = result.rows[0];
      await attachShipments(client, orgId, load, input.shipment_ids);
      await assertCapacity(client, load.id);
      return load;
    });
    await audit(user, "load.created", "load", record.id, { load_number: record.load_number, shipments: input.shipment_ids.length });
    return created(record);
  } catch (error) { return apiError(error); }
}
