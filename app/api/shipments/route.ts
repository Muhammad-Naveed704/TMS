import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";

const createShipmentSchema = z.object({
  client_id: z.uuid(),
  origin_city: z.string().trim().min(2).max(100),
  origin_address: z.string().trim().max(300).optional().nullable(),
  destination_city: z.string().trim().min(2).max(100),
  destination_address: z.string().trim().max(300).optional().nullable(),
  cargo_description: z.string().trim().min(3).max(300),
  cargo_weight_tons: z.coerce.number().positive().max(200),
  freight_amount: z.coerce.number().min(0),
  pickup_at: z.iso.datetime().optional().nullable(),
  eta: z.iso.datetime().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  consignee_name: z.string().trim().max(160).optional().nullable(),
  consignee_phone: z.string().trim().max(40).optional().nullable(),
  packages: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  payment_mode: z.enum(["to_pay", "paid", "on_account"]).default("on_account"),
});

const selectSql = `
  SELECT s.*, c.name AS client_name,
    d.name AS driver_name, d.phone AS driver_phone,
    v.registration_number, v.make AS vehicle_make, v.model AS vehicle_model,
    l.load_number, l.status AS load_status
  FROM shipments s
  JOIN clients c ON c.id = s.client_id
  LEFT JOIN loads l ON l.id = s.load_id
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
      conditions.push(`(s.shipment_number ILIKE $${values.length} OR s.consignment_number ILIKE $${values.length} OR c.name ILIKE $${values.length} OR s.origin_city ILIKE $${values.length} OR s.destination_city ILIKE $${values.length})`);
    }
    if (status) {
      values.push(status);
      conditions.push(`s.status::text = $${values.length}`);
    }
    if (url.searchParams.get("uninvoiced") === "1") conditions.push("s.status = 'delivered' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.shipment_id = s.id)");
    const paging = readPaging(url);
    if (!paging) {
      const result = await db().query(`${selectSql} WHERE ${conditions.join(" AND ")} ORDER BY s.created_at DESC LIMIT 250`, values);
      return ok(result.rows);
    }
    const [rows, total, stats] = await Promise.all([
      db().query(`${selectSql} WHERE ${conditions.join(" AND ")} ORDER BY s.created_at DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT COUNT(*)::int AS n FROM shipments s JOIN clients c ON c.id = s.client_id WHERE ${conditions.join(" AND ")}`, values),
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
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const input = createShipmentSchema.parse(await request.json());
    const suffix = `${Date.now()}`.slice(-8);
    const record = await transaction(async (client) => {
      const clientCheck = await client.query("SELECT id FROM clients WHERE id = $1 AND organization_id = $2 AND active = true", [input.client_id, orgId]);
      if (!clientCheck.rowCount) throw new Error("Client is not active or does not exist");
      const result = await client.query(
        `INSERT INTO shipments (
          organization_id, shipment_number, consignment_number, client_id,
          origin_city, origin_address, destination_city, destination_address,
          cargo_description, cargo_weight_tons, freight_amount, pickup_at, eta, notes,
          consignee_name, consignee_phone, packages, payment_mode
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
        [orgId, `ORD-${suffix}`, `CN-${suffix}`, input.client_id, input.origin_city, input.origin_address, input.destination_city, input.destination_address, input.cargo_description, input.cargo_weight_tons, input.freight_amount, input.pickup_at, input.eta, input.notes, input.consignee_name ?? null, input.consignee_phone ?? null, input.packages ?? null, input.payment_mode],
      );
      await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, description, location) VALUES ($1, 'created', 'Booking created', 'Shipment entered in FleetPulse', $2)", [result.rows[0].id, input.origin_city]);
      return result.rows[0];
    });
    return created(record);
  } catch (error) { return apiError(error); }
}
