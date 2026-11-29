import "server-only";
import { z } from "zod";
import { db } from "./db";

const optionalText = z.string().trim().max(500).optional().nullable();
const resourceDefinitions = {
  clients: {
    table: "clients",
    search: ["code", "name", "contact_name", "email", "phone"],
    create: z.object({
      code: z.string().trim().min(2).max(30), name: z.string().trim().min(2).max(160),
      contact_name: optionalText, email: z.email().optional().nullable(), phone: optionalText,
      credit_limit: z.coerce.number().min(0).default(0), outstanding: z.coerce.number().min(0).default(0),
      payment_terms_days: z.coerce.number().int().min(0).max(365).default(30), active: z.boolean().default(true),
    }),
  },
  drivers: {
    table: "drivers",
    search: ["employee_code", "name", "phone", "license_number"],
    create: z.object({
      employee_code: z.string().trim().min(2).max(30), name: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(7).max(30), cnic: optionalText, license_number: z.string().trim().min(3).max(60),
      license_type: z.string().trim().min(2).max(30).default("HTV"), license_expires_on: z.iso.date().optional().nullable(),
      safety_score: z.coerce.number().min(0).max(100).default(100),
      status: z.enum(["available", "driving", "off_duty", "suspended"]).default("available"),
      current_hours: z.coerce.number().min(0).max(24).default(0),
    }),
  },
  vehicles: {
    table: "vehicles",
    search: ["registration_number", "make", "model", "vehicle_type", "current_location"],
    create: z.object({
      registration_number: z.string().trim().min(3).max(30), make: z.string().trim().min(2).max(80),
      model: z.string().trim().min(1).max(80), vehicle_type: z.string().trim().min(2).max(80),
      capacity_tons: z.coerce.number().positive().max(200),
      status: z.enum(["available", "on_route", "maintenance", "offline"]).default("available"),
      odometer_km: z.coerce.number().int().min(0).default(0), fuel_level: z.coerce.number().min(0).max(100).default(100),
      latitude: z.coerce.number().min(-90).max(90).optional().nullable(), longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
      current_location: optionalText, next_service_on: z.iso.date().optional().nullable(),
      insurance_expires_on: z.iso.date().optional().nullable(), fitness_expires_on: z.iso.date().optional().nullable(),
    }),
  },
  invoices: {
    table: "invoices",
    search: ["invoice_number"],
    create: z.object({
      invoice_number: z.string().trim().min(3).max(40), shipment_id: z.uuid(), client_id: z.uuid(),
      subtotal: z.coerce.number().min(0), tax_amount: z.coerce.number().min(0).default(0),
      status: z.enum(["draft", "sent", "paid", "overdue", "void"]).default("draft"),
      issued_on: z.iso.date(), due_on: z.iso.date(), paid_at: z.iso.datetime().optional().nullable(),
    }),
  },
  maintenance: {
    table: "maintenance_work_orders",
    search: ["work_order_number", "title", "priority", "status"],
    create: z.object({
      vehicle_id: z.uuid(), work_order_number: z.string().trim().min(3).max(40), title: z.string().trim().min(3).max(180),
      priority: z.enum(["normal", "high", "critical"]).default("normal"),
      status: z.enum(["scheduled", "in_progress", "completed", "cancelled"]).default("scheduled"),
      scheduled_on: z.iso.date(), completed_on: z.iso.date().optional().nullable(),
      estimated_cost: z.coerce.number().min(0).default(0), actual_cost: z.coerce.number().min(0).optional().nullable(),
      odometer_km: z.coerce.number().int().min(0).optional().nullable(), notes: optionalText,
    }),
  },
} as const;

export type CRMResource = keyof typeof resourceDefinitions;

export function isCRMResource(value: string): value is CRMResource {
  return value in resourceDefinitions;
}

/** Joins that turn foreign keys into readable labels in listings. */
const listSelect: Record<CRMResource, { from: string; extraSearch: string[] }> = {
  clients: { from: "clients t", extraSearch: [] },
  drivers: { from: "drivers t", extraSearch: [] },
  vehicles: { from: "vehicles t", extraSearch: [] },
  invoices: { from: "invoices t LEFT JOIN shipments s ON s.id = t.shipment_id LEFT JOIN clients c ON c.id = t.client_id", extraSearch: ["s.shipment_number", "c.name"] },
  maintenance: { from: "maintenance_work_orders t LEFT JOIN vehicles v ON v.id = t.vehicle_id", extraSearch: ["v.registration_number"] },
};
const listColumns: Record<CRMResource, string> = {
  clients: "t.*", drivers: "t.*", vehicles: "t.*",
  invoices: "t.*, s.shipment_number, c.name AS client_name",
  maintenance: "t.*, v.registration_number",
};

export async function listResource(resource: CRMResource, organizationId: string, search?: string, status?: string, paging?: { limit: number; offset: number } | null) {
  const definition = resourceDefinitions[resource];
  const params: unknown[] = [organizationId];
  const conditions = ["t.organization_id = $1"];
  if (search) {
    params.push(`%${search}%`);
    const columns = [...definition.search.map((column) => `t.${column}::text`), ...listSelect[resource].extraSearch];
    conditions.push(`(${columns.map((column) => `${column} ILIKE $${params.length}`).join(" OR ")})`);
  }
  if (status && ["drivers", "vehicles", "invoices", "maintenance"].includes(resource)) {
    params.push(status);
    conditions.push(`t.status::text = $${params.length}`);
  }
  if (status && resource === "clients") conditions.push(status === "inactive" ? "t.active = false" : "t.active = true");
  const order = resource === "maintenance" ? "t.scheduled_on DESC" : resource === "invoices" ? "t.issued_on DESC, t.invoice_number DESC" : "t.created_at DESC";
  const where = conditions.join(" AND ");
  if (!paging) {
    const result = await db().query(`SELECT ${listColumns[resource]} FROM ${listSelect[resource].from} WHERE ${where} ORDER BY ${order} LIMIT 250`, params);
    return result.rows;
  }
  const [rows, total] = await Promise.all([
    db().query(`SELECT ${listColumns[resource]} FROM ${listSelect[resource].from} WHERE ${where} ORDER BY ${order} LIMIT ${paging.limit} OFFSET ${paging.offset}`, params),
    db().query(`SELECT COUNT(*)::int AS n FROM ${listSelect[resource].from} WHERE ${where}`, params),
  ]);
  return { rows: rows.rows, total: total.rows[0].n };
}

export async function createResource(resource: CRMResource, organizationId: string, input: unknown) {
  const definition = resourceDefinitions[resource];
  const data = definition.create.parse(input) as Record<string, unknown>;
  const columns = ["organization_id", ...Object.keys(data)];
  const values = [organizationId, ...Object.values(data)];
  const placeholders = values.map((_, index) => `$${index + 1}`);
  const result = await db().query(`INSERT INTO ${definition.table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING *`, values);
  return result.rows[0];
}

export async function updateResource(resource: CRMResource, organizationId: string, id: string, input: unknown) {
  const definition = resourceDefinitions[resource];
  const data = definition.create.partial().parse(input) as Record<string, unknown>;
  const entries = Object.entries(data);
  if (!entries.length) throw new Error("No fields supplied");
  const values = entries.map(([, value]) => value);
  const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
  values.push(id, organizationId);
  const result = await db().query(`UPDATE ${definition.table} SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
  return result.rows[0] ?? null;
}

export async function deleteResource(resource: CRMResource, organizationId: string, id: string) {
  const definition = resourceDefinitions[resource];
  const result = await db().query(`DELETE FROM ${definition.table} WHERE id = $1 AND organization_id = $2 RETURNING id`, [id, organizationId]);
  return result.rowCount === 1;
}

/** The create-validation schema for a resource (used by bulk import). */
export function createSchemaFor(resource: CRMResource) {
  return resourceDefinitions[resource].create;
}
