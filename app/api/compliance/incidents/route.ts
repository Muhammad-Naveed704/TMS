import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";

const INCIDENT_TYPES = ["accident", "breakdown", "traffic_violation", "cargo_damage", "theft", "other"] as const;
const SEVERITIES = ["low", "medium", "high", "critical"] as const;

const createSchema = z.object({
  incident_type: z.enum(INCIDENT_TYPES),
  severity: z.enum(SEVERITIES).default("medium"),
  vehicle_id: z.uuid().optional().nullable(),
  driver_id: z.uuid().optional().nullable(),
  shipment_id: z.uuid().optional().nullable(),
  location: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().min(5).max(2000),
  cost: z.coerce.number().min(0).max(100_000_000).default(0),
  occurred_at: z.iso.datetime().optional(),
});

const listSelect = `
  SELECT i.*, v.registration_number, d.name AS driver_name, s.shipment_number
  FROM compliance_incidents i
  LEFT JOIN vehicles v ON v.id = i.vehicle_id
  LEFT JOIN drivers d ON d.id = i.driver_id
  LEFT JOIN shipments s ON s.id = i.shipment_id
`;

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.compliance")).organizationId;
    const url = new URL(request.url);
    const values: unknown[] = [orgId];
    const where = ["i.organization_id = $1"];
    const q = url.searchParams.get("q")?.trim();
    if (q) {
      values.push(`%${q}%`);
      const p = `$${values.length}`;
      where.push(`(i.incident_number ILIKE ${p} OR i.description ILIKE ${p} OR i.location ILIKE ${p} OR v.registration_number ILIKE ${p} OR d.name ILIKE ${p} OR s.shipment_number ILIKE ${p})`);
    }
    for (const key of ["status", "severity", "incident_type"] as const) {
      const value = url.searchParams.get(key === "incident_type" ? "type" : key);
      if (value && value !== "all") { values.push(value); where.push(`i.${key} = $${values.length}`); }
    }
    const from = url.searchParams.get("from");
    if (from) { values.push(from); where.push(`i.occurred_at >= $${values.length}::date`); }
    const to = url.searchParams.get("to");
    if (to) { values.push(to); where.push(`i.occurred_at < $${values.length}::date + 1`); }

    const filter = `WHERE ${where.join(" AND ")}`;
    const paging = readPaging(url);
    if (!paging) {
      const result = await db().query(`${listSelect} ${filter} ORDER BY i.occurred_at DESC LIMIT 250`, values);
      return ok(result.rows);
    }
    const [rows, total] = await Promise.all([
      db().query(`${listSelect} ${filter} ORDER BY i.occurred_at DESC, i.id DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT COUNT(*)::int AS total FROM compliance_incidents i LEFT JOIN vehicles v ON v.id = i.vehicle_id LEFT JOIN drivers d ON d.id = i.driver_id LEFT JOIN shipments s ON s.id = i.shipment_id ${filter}`, values),
    ]);
    return ok({ rows: rows.rows, total: total.rows[0].total, page: paging.page, pageSize: paging.pageSize });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission("nav.compliance");
    const input = createSchema.parse(await request.json());
    const next = await db().query(
      `SELECT COALESCE(MAX(NULLIF(regexp_replace(incident_number, '\\D', '', 'g'), '')::int), 0) + 1 AS n FROM compliance_incidents WHERE organization_id = $1`,
      [user.organizationId],
    );
    const number = `INC-${String(next.rows[0].n).padStart(5, "0")}`;
    const result = await db().query(
      `INSERT INTO compliance_incidents (organization_id, incident_number, incident_type, severity, vehicle_id, driver_id, shipment_id, location, description, cost, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11::timestamptz, now())) RETURNING *`,
      [user.organizationId, number, input.incident_type, input.severity, input.vehicle_id ?? null, input.driver_id ?? null, input.shipment_id ?? null, input.location ?? null, input.description, input.cost, input.occurred_at ?? null],
    );
    await audit(user, "incident.created", "incident", result.rows[0].id, { incident_number: number, type: input.incident_type });
    return created(result.rows[0]);
  } catch (error) { return apiError(error); }
}
