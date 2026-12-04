import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";
import { assertCapacity, attachShipments, lockLoad } from "@/lib/server/loads";
import { assertFits, assertFreeForNewTrip, freeDrivers, freeTrucks, plannedTrips, tripSpace } from "@/lib/server/availability";
import { randomUUID } from "node:crypto";
import { takeCargo, tonsPrecision, type CargoItem } from "@/lib/shipment-allocation";

const itemWeightsSchema = z.array(z.object({ item_id: z.uuid(), weight_tons: z.coerce.number().min(0).refine(tonsPrecision, "Use at most six decimal places") })).max(200);

/** Dispatch a single shipment: either onto an existing planned load, or onto a new load with the given vehicle + driver. */
const assignmentSchema = z.union([
  z.object({ load_id: z.uuid(), weight_tons: z.coerce.number().positive().refine(tonsPrecision, "Use at most six decimal places").optional(), item_weights: itemWeightsSchema.optional() }),
  z.object({ driver_id: z.uuid(), vehicle_id: z.uuid(), weight_tons: z.coerce.number().positive().refine(tonsPrecision, "Use at most six decimal places").optional(), item_weights: itemWeightsSchema.optional() }),
]);
type Context = { params: Promise<{ id: string }> };

/** Choices for the "Assign truck" dialog: free trucks/drivers (same rule as Trip planning) and planned trips with space used. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const current = await db().query(
      "SELECT id, shipment_number, status, load_id, cargo_weight_tons, cargo_manifest, origin_city, destination_city FROM shipments WHERE id = $1 AND organization_id = $2",
      [id, orgId],
    );
    if (!current.rowCount) throw new HttpError("Shipment not found", 404);
    const shipment = current.rows[0];
    const [trucks, drivers, planned_trips] = await Promise.all([freeTrucks(orgId), freeDrivers(orgId), plannedTrips(orgId, shipment.origin_city)]);
    return ok({ shipment, trucks, drivers, planned_trips });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const user = await requirePermission("nav.shipments");
    const orgId = user.organizationId;
    const input = assignmentSchema.parse(await request.json());
    const { shipment, load } = await transaction(async (client) => {
      const current = await client.query(
        "SELECT * FROM shipments WHERE id = $1 AND organization_id = $2 AND status = 'pending' AND load_id IS NULL FOR UPDATE",
        [id, orgId],
      );
      if (!current.rowCount) throw new HttpError("This booking already has a truck, or it is no longer waiting for one. Refresh the page.");
      const weight = Number(current.rows[0].cargo_weight_tons ?? 0);
      const assignedWeight = input.item_weights ? input.item_weights.reduce((sum, item) => sum + item.weight_tons, 0) : input.weight_tons ?? weight;
      if (input.weight_tons !== undefined && Math.abs(input.weight_tons - assignedWeight) > 0.000001) throw new HttpError("Item allocations must equal the vehicle weight");
      if (assignedWeight > weight + 0.000001) throw new HttpError("Assigned weight exceeds the remaining cargo");
      if (assignedWeight <= 0) throw new HttpError("Enter a positive allocation weight");
      let load;
      if ("load_id" in input) {
        load = await lockLoad(client, input.load_id, orgId);
        if (load.status !== "planned") throw new HttpError(`Trip ${load.load_number} has already left or is closed. Pick a planned trip.`);
        const space = await tripSpace(client, load.id);
        assertFits({ weight: assignedWeight, capacity: space.capacity, used: space.used, truck: "", trip: load.load_number });
      } else {
        const truck = await assertFreeForNewTrip(client, orgId, input.vehicle_id, input.driver_id);
        assertFits({ weight: assignedWeight, capacity: truck.capacity_tons, truck: truck.registration_number });
        const inserted = await client.query(
          "INSERT INTO loads (organization_id, load_number, vehicle_id, driver_id, origin_city, destination_city) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
          [orgId, `LD-${`${Date.now()}`.slice(-8)}`, input.vehicle_id, input.driver_id, current.rows[0].origin_city, current.rows[0].destination_city],
        );
        load = inserted.rows[0];
      }
      let dispatchedId = id;
      if (assignedWeight < weight - 0.000001) {
        const source = current.rows[0];
        let groupId = source.shipment_group_id as string | null;
        let manifest = source.cargo_manifest as CargoItem[];
        if (!manifest?.length) manifest = [{ id: randomUUID(), station_id: randomUUID(), description: source.cargo_description || "Cargo", weight_tons: weight }];
        if (!groupId) {
          const group = await client.query(
            `INSERT INTO shipment_groups (organization_id, client_id, reference_number, origin_city, destination_city, total_weight_tons, total_freight, cargo_items, route_stops)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [orgId, source.client_id, `GRP-${randomUUID()}`, source.origin_city, source.destination_city, weight, source.freight_amount, JSON.stringify(manifest), JSON.stringify([{ id: manifest[0].station_id, city: source.destination_city }])],
          );
          groupId = group.rows[0].id;
          await client.query("UPDATE shipments SET shipment_group_id = $1, cargo_manifest = $2 WHERE id = $3", [groupId, JSON.stringify(manifest), id]);
        }
        let split: ReturnType<typeof takeCargo>;
        try { split = takeCargo(manifest, assignedWeight, input.item_weights); }
        catch (error) { throw new HttpError(error instanceof Error ? error.message : "Invalid item allocation"); }
        const allocatedFreight = Math.round(Number(source.freight_amount) * assignedWeight / weight * 100) / 100;
        const serial = `${Date.now()}${Math.floor(Math.random() * 10000).toString().padStart(4, "0")}`;
        const inserted = await client.query(
          `INSERT INTO shipments (organization_id, shipment_number, consignment_number, client_id, origin_city, origin_address, destination_city, destination_address,
            cargo_description, cargo_weight_tons, freight_amount, pickup_at, eta, notes, consignee_name, consignee_phone, packages, payment_mode,
            cargo_quantities, shipment_group_id, cargo_manifest)
           SELECT organization_id, $2, $3, client_id, origin_city, origin_address, destination_city, destination_address,
             cargo_description, $4, $5, pickup_at, eta, notes, consignee_name, consignee_phone, packages, payment_mode,
             '[]'::jsonb, $6, $7 FROM shipments WHERE id = $1 RETURNING id`,
          [id, `ORD-${serial}`, `CN-${serial}`, assignedWeight, allocatedFreight, groupId, JSON.stringify(split.assigned)],
        );
        dispatchedId = inserted.rows[0].id;
        await client.query("UPDATE shipments SET cargo_weight_tons = $2, freight_amount = freight_amount - $3, cargo_manifest = $4, cargo_quantities = '[]'::jsonb WHERE id = $1", [id, Math.round((weight - assignedWeight) * 1_000_000) / 1_000_000, allocatedFreight, JSON.stringify(split.pending)]);
        await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, description) VALUES ($1, 'created', 'Vehicle bilty created', $2)", [dispatchedId, `Split from ${source.shipment_number}`]);
        await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, description) VALUES ($1, 'edited', 'Cargo assigned to another vehicle', $2)", [id, `${assignedWeight} t allocated to ${load.load_number}`]);
      } else if (input.item_weights) {
        const source = current.rows[0];
        const manifest = source.cargo_manifest as CargoItem[];
        try { takeCargo(manifest, assignedWeight, input.item_weights); }
        catch (error) { throw new HttpError(error instanceof Error ? error.message : "Invalid item allocation"); }
      }
      await attachShipments(client, orgId, load, [dispatchedId]);
      await assertCapacity(client, load.id);
      const route = await client.query(`SELECT g.route_stops, s.cargo_manifest FROM shipments s JOIN shipment_groups g ON g.id = s.shipment_group_id
        WHERE s.id = $1 AND s.organization_id = $2`, [dispatchedId, orgId]);
      if (route.rowCount) {
        const stops = route.rows[0].route_stops as { id: string; city: string; address?: string }[];
        const items = route.rows[0].cargo_manifest as CargoItem[];
        const last = stops.filter((stop) => items.some((item) => item.station_id === stop.id)).at(-1);
        if (last) {
          await client.query("UPDATE shipments SET destination_city = $2, destination_address = $3 WHERE id = $1", [dispatchedId, last.city, last.address ?? null]);
          if (!("load_id" in input)) await client.query("UPDATE loads SET destination_city = $2 WHERE id = $1", [load.id, last.city]);
        }
      }
      const result = await client.query("SELECT * FROM shipments WHERE id = $1", [dispatchedId]);
      return { shipment: result.rows[0], load };
    });
    await audit(user, "load_id" in input ? "shipment.added_to_load" : "shipment.assigned", "shipment", shipment.id, { load_number: load.load_number, source_shipment_id: id, weight_tons: shipment.cargo_weight_tons });
    if (shipment.id !== id) await audit(user, "shipment.allocation_reduced", "shipment", id, { assigned_bilty_id: shipment.id, weight_tons: shipment.cargo_weight_tons, load_number: load.load_number });
    return ok(shipment);
  } catch (error) { return apiError(error); }
}
