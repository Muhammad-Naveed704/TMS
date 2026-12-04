import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, auditSnapshot, requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";
import { normalizeCity } from "@/lib/cities";
import { cargoQuantitiesSchema, weightInTons } from "@/lib/cargo-quantities";
import { assertFits, assertFreeForNewTrip } from "@/lib/server/availability";
import { assertCapacity, attachShipments } from "@/lib/server/loads";
import { randomUUID } from "node:crypto";
import { cargoItemSchema, routeStopSchema, takeCargo, vehicleAllocationSchema } from "@/lib/shipment-allocation";

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable().transform((value) => value || null);

/** The customer and route are required. Other booking details can be completed later. */
const bookingFields = {
  client_id: z.uuid(),
  origin_city: z.string().trim().min(2).max(100).transform(normalizeCity),
  origin_address: optionalText(300),
  destination_city: z.string().trim().min(2).max(100).transform(normalizeCity),
  destination_address: optionalText(300),
  cargo_description: z.string().trim().max(300).default(""),
  cargo_weight_tons: z.coerce.number().min(0).max(1_000_000_000).default(0),
  cargo_quantities: cargoQuantitiesSchema.optional(),
  freight_amount: z.coerce.number().min(0).default(0),
  pickup_at: z.iso.datetime().optional().nullable(),
  eta: z.iso.datetime().optional().nullable(),
  notes: optionalText(1000),
  consignee_name: optionalText(160),
  consignee_phone: optionalText(40),
  packages: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  payment_mode: z.enum(["to_pay", "paid", "on_account"]),
};

const createShipmentSchema = z.object({
  ...bookingFields,
  payment_mode: bookingFields.payment_mode.default("on_account"),
  vehicle_id: z.uuid().optional(),
  driver_id: z.uuid().optional(),
  cargo_items: z.array(cargoItemSchema).max(200).default([]),
  route_stops: z.array(routeStopSchema).max(50).default([]),
  allocations: z.array(vehicleAllocationSchema).max(100).default([]),
  confirm_over_capacity: z.boolean().default(false),
}).refine((value) => Boolean(value.vehicle_id) === Boolean(value.driver_id), {
  message: "Select both a truck and a driver",
});

const selectSql = `
  SELECT s.*, c.name AS client_name, g.reference_number AS group_number,
    (SELECT ii.invoice_id FROM invoice_items ii WHERE ii.shipment_id = s.id) AS invoice_id,
    d.name AS driver_name, d.phone AS driver_phone,
    v.registration_number, v.make AS vehicle_make, v.model AS vehicle_model,
    l.load_number, l.status AS load_status
  FROM shipments s
  JOIN clients c ON c.id = s.client_id
  LEFT JOIN loads l ON l.id = s.load_id
  LEFT JOIN shipment_groups g ON g.id = s.shipment_group_id AND g.organization_id = s.organization_id
  LEFT JOIN drivers d ON d.id = s.driver_id
  LEFT JOIN vehicles v ON v.id = s.vehicle_id
`;

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const url = new URL(request.url);
    const q = url.searchParams.get("q");
    const status = url.searchParams.get("status");
    const values: unknown[] = [orgId];
    const conditions = ["s.organization_id = $1"];
    if (q) {
      values.push(`%${q}%`);
      conditions.push(`(s.shipment_number ILIKE $${values.length} OR s.consignment_number ILIKE $${values.length} OR g.reference_number ILIKE $${values.length} OR c.name ILIKE $${values.length} OR s.origin_city ILIKE $${values.length} OR s.destination_city ILIKE $${values.length})`);
    }
    if (status) {
      values.push(status);
      conditions.push(`s.status::text = $${values.length}`);
    }
    if (url.searchParams.get("uninvoiced") === "1") conditions.push("s.status = 'delivered' AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.shipment_id = s.id)");
    const paging = readPaging(url);
    if (!paging) {
      const result = await db().query(`${selectSql} WHERE ${conditions.join(" AND ")} ORDER BY s.created_at DESC LIMIT 250`, values);
      return ok(result.rows);
    }
    const [rows, total, stats] = await Promise.all([
      db().query(`${selectSql} WHERE ${conditions.join(" AND ")} ORDER BY s.created_at DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT COUNT(*)::int AS n FROM shipments s JOIN clients c ON c.id = s.client_id LEFT JOIN shipment_groups g ON g.id = s.shipment_group_id AND g.organization_id = s.organization_id WHERE ${conditions.join(" AND ")}`, values),
      db().query(
        `SELECT COUNT(*) FILTER (WHERE status NOT IN ('delivered','cancelled'))::int AS active, COUNT(*) FILTER (WHERE status = 'in_transit')::int AS transit,
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
           COALESCE(SUM(freight_amount) FILTER (WHERE status <> 'cancelled' AND created_at >= date_trunc('month', CURRENT_DATE)), 0) AS month_value
         FROM shipments WHERE organization_id = $1`,
        [orgId],
      ),
    ]);
    return ok({ rows: rows.rows, total: total.rows[0].n, page: paging.page, pageSize: paging.pageSize, stats: stats.rows[0] });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("nav.shipments");
    const orgId = actor.organizationId;
    const input = createShipmentSchema.parse(await request.json());
    const quantityWeight = input.cargo_quantities ? weightInTons(input.cargo_quantities) : input.cargo_weight_tons;
    const cargoWeight = input.cargo_items.length ? input.cargo_items.reduce((total, item) => total + item.weight_tons, 0) : quantityWeight;
    if (input.cargo_items.length && quantityWeight > 0 && Math.abs(cargoWeight - quantityWeight) > 0.000001) throw new HttpError("Item weights must equal the booking weight");
    if (cargoWeight > 1_000_000_000) throw new HttpError("Booking weight exceeds the supported limit");
    if (input.allocations.length && (input.vehicle_id || input.driver_id)) throw new HttpError("Use vehicle allocations or the single truck fields, not both");
    const allocations = input.allocations.length ? input.allocations : input.vehicle_id && input.driver_id ? [{ vehicle_id: input.vehicle_id, driver_id: input.driver_id, weight_tons: cargoWeight, item_weights: undefined }] : [];
    if (allocations.some((row) => row.weight_tons <= 0) || allocations.reduce((sum, row) => sum + row.weight_tons, 0) > cargoWeight + 0.000001) throw new HttpError("Vehicle allocations exceed booking weight");
    if (new Set(allocations.map((row) => row.vehicle_id)).size !== allocations.length || new Set(allocations.map((row) => row.driver_id)).size !== allocations.length) throw new HttpError("Each truck and driver can be assigned only once");
    const stops = input.route_stops.length ? input.route_stops : [{ id: randomUUID(), city: input.destination_city, address: input.destination_address ?? undefined }];
    if (new Set(stops.map((stop) => stop.id)).size !== stops.length || new Set(input.cargo_items.map((item) => item.id)).size !== input.cargo_items.length) throw new HttpError("Duplicate item or stop");
    if (stops.at(-1)?.city.toLowerCase() !== input.destination_city.toLowerCase()) throw new HttpError("Final station must match the destination city");
    if (input.cargo_items.some((item) => !stops.some((stop) => stop.id === item.station_id))) throw new HttpError("Every item must have a destination station");
    const initialManifest = input.cargo_items.length ? input.cargo_items : cargoWeight > 0 ? [{ id: randomUUID(), description: input.cargo_description || "Cargo", station_id: stops.at(-1)!.id, weight_tons: cargoWeight }] : [];
    const capacityOverrides = new Map<string, { truck: string; capacity_tons: number; allocated_tons: number; load_id: string }>();
    const suffix = () => `${Date.now()}${Math.floor(Math.random() * 10000).toString().padStart(4, "0")}`;
    const record = await transaction(async (client) => {
      const clientCheck = await client.query("SELECT id FROM clients WHERE id = $1 AND organization_id = $2 AND active = true", [input.client_id, orgId]);
      if (!clientCheck.rowCount) throw new HttpError("This customer is not active or does not exist");
      const group = await client.query(
        `INSERT INTO shipment_groups (organization_id, client_id, reference_number, origin_city, destination_city, total_weight_tons, total_freight, cargo_items, route_stops)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [orgId, input.client_id, `GRP-${suffix()}`, input.origin_city, input.destination_city, cargoWeight, input.freight_amount, JSON.stringify(initialManifest), JSON.stringify(stops)],
      );
      const groupId = group.rows[0].id as string;
      let pendingManifest = initialManifest;
      let allocatedFreight = 0;
      let allocatedWeight = 0;
      let first: Record<string, unknown> | null = null;
      async function insertBilty(weight: number, freight: number, manifest: typeof initialManifest, destination = input.destination_city) {
        const serial = suffix();
        const result = await client.query(
        `INSERT INTO shipments (
          organization_id, shipment_number, consignment_number, client_id,
          origin_city, origin_address, destination_city, destination_address,
          cargo_description, cargo_weight_tons, freight_amount, pickup_at, eta, notes,
          consignee_name, consignee_phone, packages, payment_mode, cargo_quantities, shipment_group_id, cargo_manifest
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING *`,
        [orgId, `ORD-${serial}`, `CN-${serial}`, input.client_id, input.origin_city, input.origin_address, destination, destination === input.destination_city ? input.destination_address : stops.find((stop) => stop.city === destination)?.address ?? null, manifest.map((item) => item.description).filter(Boolean).join(", ").slice(0, 300) || input.cargo_description, weight, freight, input.pickup_at ?? null, input.eta ?? null, input.notes, input.consignee_name ?? null, input.consignee_phone ?? null, input.packages ?? null, input.payment_mode, JSON.stringify(allocations.length ? [] : input.cargo_quantities ?? []), groupId, JSON.stringify(manifest)],
        );
        await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, description, location) VALUES ($1, 'created', 'Booking created', 'Shipment entered in FleetPulse', $2)", [result.rows[0].id, input.origin_city]);
        return result.rows[0];
      }
      for (const allocation of allocations) {
        const truck = await assertFreeForNewTrip(client, orgId, allocation.vehicle_id, allocation.driver_id);
        const overloaded = allocation.weight_tons > Number(truck.capacity_tons) + 0.000001;
        if (overloaded && !input.confirm_over_capacity) assertFits({ weight: allocation.weight_tons, capacity: truck.capacity_tons, truck: truck.registration_number });
        let split: ReturnType<typeof takeCargo>;
        try { split = takeCargo(pendingManifest, allocation.weight_tons, allocation.item_weights); }
        catch (error) { throw new HttpError(error instanceof Error ? error.message : "Invalid item allocation"); }
        pendingManifest = split.pending;
        allocatedWeight += allocation.weight_tons;
        const nextFreight = cargoWeight ? Math.round(input.freight_amount * allocatedWeight / cargoWeight * 100) / 100 : 0;
        const freight = Math.round((nextFreight - allocatedFreight) * 100) / 100;
        allocatedFreight = nextFreight;
        const destination = stops.filter((stop) => split.assigned.some((item) => item.station_id === stop.id)).at(-1)?.city ?? input.destination_city;
        const bilty = await insertBilty(allocation.weight_tons, freight, split.assigned, destination);
        first ??= bilty;
        const load = await client.query(
        "INSERT INTO loads (organization_id, load_number, vehicle_id, driver_id, origin_city, destination_city, capacity_override_limit_tons, capacity_override_by, capacity_override_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $7::numeric IS NULL THEN NULL ELSE now() END) RETURNING *",
        [orgId, `LD-${suffix()}`, allocation.vehicle_id, allocation.driver_id, input.origin_city, destination, overloaded ? allocation.weight_tons : null, overloaded ? actor.id : null],
        );
        await attachShipments(client, orgId, load.rows[0], [bilty.id]);
        await assertCapacity(client, load.rows[0].id);
        if (overloaded) {
          capacityOverrides.set(bilty.id, { truck: truck.registration_number, capacity_tons: Number(truck.capacity_tons), allocated_tons: allocation.weight_tons, load_id: load.rows[0].id });
          await client.query(
            "INSERT INTO shipment_events (shipment_id, event_type, title, description) VALUES ($1, 'capacity_override', 'Truck capacity override confirmed', $2)",
            [bilty.id, `${allocation.weight_tons} t assigned to ${truck.registration_number} (capacity ${truck.capacity_tons} t) by ${actor.name}`],
          );
        }
      }
      const left = Math.round((cargoWeight - allocations.reduce((sum, row) => sum + row.weight_tons, 0)) * 1_000_000) / 1_000_000;
      if (left > 0.000001 || allocations.length === 0) {
        const pending = await insertBilty(Math.max(0, left), Math.round((input.freight_amount - allocatedFreight) * 100) / 100, pendingManifest);
        first ??= pending;
      } else if (allocatedFreight !== input.freight_amount && first) {
        await client.query("UPDATE shipments SET freight_amount = freight_amount + $1 WHERE id = $2", [Math.round((input.freight_amount - allocatedFreight) * 100) / 100, first.id]);
      }
      return (await client.query("SELECT * FROM shipments WHERE id = $1", [first!.id])).rows[0];
    });
    const createdBilties = await db().query("SELECT * FROM shipments WHERE shipment_group_id = $1 AND organization_id = $2", [record.shipment_group_id, orgId]);
    for (const bilty of createdBilties.rows) {
      await audit(actor, "shipment.created", "shipment", bilty.id, { group_id: record.shipment_group_id, record: auditSnapshot(bilty) });
      const override = capacityOverrides.get(bilty.id);
      if (override) await audit(actor, "shipment.capacity_overridden", "shipment", bilty.id, override);
    }
    return created(record);
  } catch (error) { return apiError(error); }
}
