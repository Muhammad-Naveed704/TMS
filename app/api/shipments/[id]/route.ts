import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, auditSnapshot, changedFields, requirePermission } from "@/lib/server/auth";
import { archiveRecord } from "@/lib/server/archive";
import { assertCapacity, completeLoadIfDone, detachShipments, lockLoad, startLoad } from "@/lib/server/loads";
import { normalizeCity } from "@/lib/cities";
import { cargoQuantitiesSchema, weightInTons } from "@/lib/cargo-quantities";
import { cargoItemSchema, routeStopSchema } from "@/lib/shipment-allocation";

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable().transform((value) => (value === undefined ? undefined : value || null));

/** Booking fields that can be edited while the shipment is still pending or assigned. */
const BOOKING_FIELDS = ["client_id", "origin_city", "origin_address", "destination_city", "destination_address", "cargo_description", "cargo_weight_tons", "cargo_quantities", "freight_amount", "pickup_at", "consignee_name", "consignee_phone", "packages", "payment_mode"] as const;

const patchSchema = z.object({
  status: z.enum(["pending", "assigned", "in_transit", "delivered", "cancelled", "delayed"]).optional(),
  progress: z.coerce.number().int().min(0).max(100).optional(),
  eta: z.iso.datetime().optional().nullable(),
  notes: optionalText(1000),
  current_location: z.string().trim().max(200).optional(),
  // booking edit
  client_id: z.uuid().optional(),
  origin_city: z.string().trim().min(2).max(100).transform(normalizeCity).optional(),
  origin_address: optionalText(300),
  destination_city: z.string().trim().min(2).max(100).transform(normalizeCity).optional(),
  destination_address: optionalText(300),
  cargo_description: z.string().trim().max(300).optional(),
  cargo_weight_tons: z.coerce.number().min(0).max(1_000_000_000).optional(),
  cargo_quantities: cargoQuantitiesSchema.optional(),
  cargo_items: z.array(cargoItemSchema).max(200).optional(),
  route_stops: z.array(routeStopSchema).max(50).optional(),
  freight_amount: z.coerce.number().min(0).optional(),
  pickup_at: z.iso.datetime().optional().nullable(),
  consignee_name: optionalText(160),
  consignee_phone: optionalText(40),
  packages: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  payment_mode: z.enum(["to_pay", "paid", "on_account"]).optional(),
}).refine((value) => Object.values(value).some((field) => field !== undefined), "At least one field is required");

const EDITABLE_STATUSES = ["pending", "assigned"];
const lockedMessage = (status: string) =>
  status === "delivered" ? "This shipment is already delivered and cannot be changed."
  : status === "cancelled" ? "This shipment is cancelled and cannot be changed."
  : "This shipment is already on the way. Only a booking that is waiting for a truck or has a truck assigned can be changed.";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const shipment = await db().query(`SELECT s.*, c.name AS client_name, d.name AS driver_name, v.registration_number,
      g.reference_number AS group_number, g.total_weight_tons AS group_weight_tons, g.cargo_items AS group_items, g.route_stops,
      (SELECT ii.invoice_id FROM invoice_items ii WHERE ii.shipment_id = s.id) AS invoice_id
      FROM shipments s JOIN clients c ON c.id = s.client_id LEFT JOIN drivers d ON d.id = s.driver_id LEFT JOIN vehicles v ON v.id = s.vehicle_id
      LEFT JOIN shipment_groups g ON g.id = s.shipment_group_id AND g.organization_id = s.organization_id
      WHERE s.id = $1 AND s.organization_id = $2`, [id, (await requirePermission("nav.shipments")).organizationId]);
    if (!shipment.rowCount) return Response.json({ error: "Shipment not found" }, { status: 404 });
    const events = await db().query("SELECT * FROM shipment_events WHERE shipment_id = $1 ORDER BY occurred_at DESC", [id]);
    const siblings = shipment.rows[0].shipment_group_id ? await db().query(
      `SELECT s.id, s.shipment_number, s.consignment_number, s.status, s.cargo_weight_tons, s.freight_amount,
        v.registration_number, d.name AS driver_name FROM shipments s
        LEFT JOIN vehicles v ON v.id = s.vehicle_id LEFT JOIN drivers d ON d.id = s.driver_id
        WHERE s.shipment_group_id = $1 AND s.organization_id = $2 ORDER BY s.created_at, s.id`,
      [shipment.rows[0].shipment_group_id, shipment.rows[0].organization_id],
    ) : null;
    return ok({ ...shipment.rows[0], events: events.rows, sibling_bilties: siblings?.rows ?? [] });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const actor = await requirePermission("nav.shipments");
    const orgId = actor.organizationId;
    const { current_location, cargo_items, route_stops, ...parsed } = patchSchema.parse(await request.json());
    const before = (await db().query("SELECT * FROM shipments WHERE id = $1 AND organization_id = $2", [id, orgId])).rows[0];
    // Drop keys that were not sent so they are not overwritten with NULL.
    const data = Object.fromEntries(Object.entries(parsed).filter(([, value]) => value !== undefined)) as Partial<typeof parsed>;
    if (cargo_items?.length) {
      data.cargo_weight_tons = cargo_items.reduce((sum, item) => sum + item.weight_tons, 0);
      data.cargo_quantities = [];
    } else if (data.cargo_quantities) {
      data.cargo_weight_tons = weightInTons(data.cargo_quantities);
      if (data.cargo_weight_tons > 1_000_000_000) throw new HttpError("Cargo weight exceeds the supported limit");
    } else if (data.cargo_weight_tons !== undefined) {
      data.cargo_quantities = [];
    }
    const record = await transaction(async (client) => {
      const current = await client.query("SELECT id, status, load_id, shipment_group_id FROM shipments WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, orgId]);
      if (!current.rowCount) return null;
      const currentStatus: string = current.rows[0].status;
      let loadId: string | null = current.rows[0].load_id;
      const editsBooking = BOOKING_FIELDS.some((field) => data[field] !== undefined);
      if (current.rows[0].shipment_group_id && (editsBooking || cargo_items || route_stops)) {
        const siblings = await client.query("SELECT id, status, load_id FROM shipments WHERE shipment_group_id = $1 AND organization_id = $2 FOR UPDATE", [current.rows[0].shipment_group_id, orgId]);
        if (siblings.rows.length !== 1 || currentStatus !== "pending" || loadId) throw new HttpError("This booking already has vehicle bilties. Cargo and route cannot be changed after allocation.");
        const group = await client.query("SELECT * FROM shipment_groups WHERE id = $1 AND organization_id = $2 FOR UPDATE", [current.rows[0].shipment_group_id, orgId]);
        const stops = route_stops ?? group.rows[0].route_stops;
        const items = cargo_items ?? group.rows[0].cargo_items;
        if (new Set(stops.map((stop: { id: string }) => stop.id)).size !== stops.length || new Set(items.map((item: { id: string }) => item.id)).size !== items.length || items.some((item: { station_id: string }) => !stops.some((stop: { id: string }) => stop.id === item.station_id))) throw new HttpError("Item stations must exist and be unique");
        if (stops.at(-1)?.city.toLowerCase() !== (data.destination_city ?? group.rows[0].destination_city).toLowerCase()) throw new HttpError("Final station must match the destination city");
        const groupWeight = data.cargo_weight_tons ?? Number(group.rows[0].total_weight_tons);
        if (groupWeight > 1_000_000_000) throw new HttpError("Booking weight exceeds the supported limit");
        await client.query(`UPDATE shipment_groups SET client_id = $2, origin_city = $3, destination_city = $4, total_weight_tons = $5, total_freight = $6, cargo_items = $7, route_stops = $8 WHERE id = $1`,
          [current.rows[0].shipment_group_id, data.client_id ?? group.rows[0].client_id, data.origin_city ?? group.rows[0].origin_city, data.destination_city ?? group.rows[0].destination_city, groupWeight, data.freight_amount ?? group.rows[0].total_freight, JSON.stringify(items), JSON.stringify(stops)]);
        data.cargo_weight_tons = groupWeight;
      }
      if (editsBooking && !EDITABLE_STATUSES.includes(currentStatus)) throw new HttpError(lockedMessage(currentStatus));
      if (data.client_id) {
        const clientCheck = await client.query("SELECT id FROM clients WHERE id = $1 AND organization_id = $2 AND active = true", [data.client_id, orgId]);
        if (!clientCheck.rowCount) throw new HttpError("This customer is not active or does not exist");
      }
      // Use a map so each column is assigned only once (Postgres rejects duplicate SET columns).
      const fields = new Map<string, unknown>(Object.entries(data));
      if (fields.has("cargo_quantities")) fields.set("cargo_quantities", JSON.stringify(data.cargo_quantities));
      if (current.rows[0].shipment_group_id && cargo_items) fields.set("cargo_manifest", JSON.stringify(cargo_items));
      if (data.status === "cancelled" && currentStatus !== "cancelled") {
        if (!EDITABLE_STATUSES.includes(currentStatus)) throw new HttpError(currentStatus === "delivered" ? lockedMessage(currentStatus) : "This shipment is already on the way and cannot be cancelled.");
        if (loadId) {
          // Take the shipment off its planned trip first; an emptied planned trip is cancelled so the truck is free again.
          const load = await lockLoad(client, loadId, orgId);
          if (load.status !== "planned") throw new HttpError(`Trip ${load.load_number} has already left. This shipment cannot be cancelled now.`);
          await detachShipments(client, loadId, [id]);
          const remaining = await client.query("SELECT COUNT(*)::int AS n FROM shipments WHERE load_id = $1 AND status <> 'cancelled'", [loadId]);
          if (!remaining.rows[0].n) await client.query("UPDATE loads SET status = 'cancelled' WHERE id = $1", [loadId]);
          loadId = null;
        }
        fields.set("vehicle_id", null);
        fields.set("driver_id", null);
        fields.set("progress", 0);
      }
      if (data.status === "in_transit" && loadId && current.rows[0].status === "assigned") {
        // Shipments on a load leave together: starting one starts the whole trip.
        await startLoad(client, await lockLoad(client, loadId, orgId));
        fields.delete("status");
        fields.delete("progress");
      }
      if (data.status === "delivered") {
        fields.set("delivered_at", new Date().toISOString());
        fields.set("progress", 100);
      }
      if (!fields.size) {
        if (current_location) await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, location) VALUES ($1, 'location', 'Location updated', $2)", [id, current_location]);
        return (await client.query("SELECT * FROM shipments WHERE id = $1", [id])).rows[0];
      }
      const entries = [...fields.entries()];
      const values = entries.map(([, value]) => value);
      const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
      values.push(id, orgId);
      const result = await client.query(`UPDATE shipments SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
      if (!result.rowCount) return null;
      if (loadId && data.cargo_weight_tons !== undefined) await assertCapacity(client, loadId);
      if (editsBooking && !data.status) {
        await client.query("INSERT INTO shipment_events (shipment_id, event_type, title) VALUES ($1, 'edited', 'Booking details changed')", [id]);
      }
      if (current_location || data.status) {
        await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, location, metadata) VALUES ($1, $2, $3, $4, $5)", [id, data.status ?? "location", data.status ? `Status changed to ${data.status.replaceAll("_", " ")}` : "Location updated", current_location, JSON.stringify({ progress: data.progress })]);
      }
      if (data.status === "delivered" || data.status === "cancelled") {
        if (loadId) {
          // Multi-drop: free the truck only once every shipment on the load is done.
          await completeLoadIfDone(client, loadId);
        } else if (data.status === "delivered") {
          await client.query("UPDATE vehicles SET status = 'available' WHERE id = $1", [result.rows[0].vehicle_id]);
          await client.query("UPDATE drivers SET status = 'available', current_hours = 0 WHERE id = $1", [result.rows[0].driver_id]);
        }
      }
      return result.rows[0];
    });
    if (record) {
      const changes = changedFields(before, record);
      const action = changes.status ? `shipment.${String(changes.status.to)}` : "shipment.updated";
      if (Object.keys(changes).length) await audit(actor, action, "shipment", id, { shipment_number: record.shipment_number, changes });
    }
    return record ? ok(record) : Response.json({ error: "Shipment not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const actor = await requirePermission("nav.shipments");
    const archived = await transaction(async (client) => {
      const found = await client.query("SELECT * FROM shipments WHERE id = $1 AND organization_id = $2 AND status IN ('pending', 'cancelled') FOR UPDATE", [id, actor.organizationId]);
      if (!found.rowCount) return null;
      return { row: found.rows[0], archiveId: await archiveRecord(client, "shipment", actor.organizationId, id, actor.id) };
    });
    if (!archived) return Response.json({ error: "Only pending or cancelled shipments can be deleted" }, { status: 409 });
    await audit(actor, "shipment.archived", "shipment", id, { archive_id: archived.archiveId, record: auditSnapshot(archived.row) });
    return ok({ success: true, archive_id: archived.archiveId });
  } catch (error) { return apiError(error); }
}
