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

export async function listResource(resource: CRMResource, organizationId: string, search?: string, status?: string) {
  const definition = resourceDefinitions[resource];
  const params: unknown[] = [organizationId];
  const conditions = ["organization_id = $1"];
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(${definition.search.map((column) => `${column} ILIKE $${params.length}`).join(" OR ")})`);
  }
  if (status && ["drivers", "vehicles", "invoices", "maintenance"].includes(resource)) {
    params.push(status);
    conditions.push(`status::text = $${params.length}`);
  }
  const result = await db().query(`SELECT * FROM ${definition.table} WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC LIMIT 250`, params);
  return result.rows;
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
