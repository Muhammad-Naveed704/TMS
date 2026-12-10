import { archiveOne, type ArchiveEntity } from "./archive";
import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { db, transaction } from "./db";
import { isUniqueViolation, nextCode, type CodeTarget } from "./codes";
import { clientBalanceSql, createInvoice, deleteInvoice, invoiceBalanceSql, invoiceDisplayStatusSql, invoiceStatusCondition, updateInvoice } from "./invoices";

const optionalText = z.string().trim().max(500).optional().nullable();
/** Code made by the server when left empty (see autoCodes). */
const autoCode = z.string().trim().min(2).max(30).optional().nullable();
const resourceDefinitions = {
  clients: {
    table: "clients",
    search: ["code", "name", "contact_name", "email", "phone"],
    create: z.object({
      code: autoCode, name: z.string().trim().min(2).max(160),
      contact_name: optionalText, email: z.email().optional().nullable(), phone: optionalText,
      credit_limit: z.coerce.number().min(0).default(0), outstanding: z.coerce.number().min(0).default(0),
      payment_terms_days: z.coerce.number().int().min(0).max(365).default(30), active: z.boolean().default(true),
    }),
  },
  drivers: {
    table: "drivers",
    search: ["employee_code", "name", "phone", "license_number"],
    create: z.object({
      employee_code: autoCode, name: z.string().trim().min(2).max(120),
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
    // Create/update/delete go through lib/server/invoices.ts (many bilties per invoice).
    table: "invoices",
    search: ["invoice_number"],
    create: z.object({
      invoice_number: z.string().trim().min(3).max(40), shipment_id: z.uuid(), client_id: z.uuid(),
      subtotal: z.coerce.number().min(0), tax_amount: z.coerce.number().min(0).default(0),
      status: z.enum(["draft", "sent", "paid", "void"]).default("draft"),
      issued_on: z.iso.date(), due_on: z.iso.date(), paid_at: z.iso.datetime().optional().nullable(),
    }),
  },
  maintenance: {
    table: "maintenance_work_orders",
    search: ["work_order_number", "title", "priority", "status"],
    create: z.object({
      vehicle_id: z.uuid(), work_order_number: z.string().trim().min(3).max(40).optional().nullable(), title: z.string().trim().min(3).max(180),
      priority: z.enum(["normal", "high", "critical"]).default("normal"),
      status: z.enum(["scheduled", "in_progress", "completed", "cancelled"]).default("scheduled"),
      scheduled_on: z.iso.date(), completed_on: z.iso.date().optional().nullable(),
      estimated_cost: z.coerce.number().min(0).default(0), actual_cost: z.coerce.number().min(0).optional().nullable(),
      odometer_km: z.coerce.number().int().min(0).optional().nullable(), notes: optionalText,
      // 0009_maintenance_details.sql
      category: z.enum(["oil_service", "tyres", "brakes", "engine", "electrical", "suspension", "body", "inspection", "other"]).optional().nullable(),
      workshop: z.string().trim().max(160).optional().nullable(), mechanic: z.string().trim().max(120).optional().nullable(),
      parts_cost: z.coerce.number().min(0).optional().nullable(), labor_cost: z.coerce.number().min(0).optional().nullable(),
      // 0010_maintenance_tyres.sql: one entry per tyre worked on
      tyres: z.array(z.object({
        position: z.string().trim().max(40),
        action: z.enum(["new", "replaced", "repaired", "rotated", "retreaded"]),
        serial_no: z.string().trim().max(60).optional().nullable(),
        old_serial_no: z.string().trim().max(60).optional().nullable(),
        brand: z.string().trim().max(60).optional().nullable(),
        size: z.string().trim().max(40).optional().nullable(),
        warranty_start: z.iso.date().optional().nullable(),
        warranty_end: z.iso.date().optional().nullable(),
        warranty_km: z.coerce.number().int().min(0).max(10_000_000).optional().nullable(),
        tread_mm: z.coerce.number().min(0).max(40).optional().nullable(),
        price: z.coerce.number().min(0).max(100_000_000).optional().nullable(),
      }).refine((tyre) => !tyre.warranty_start || !tyre.warranty_end || tyre.warranty_start <= tyre.warranty_end, "Warranty end must be after its start"))
        .max(30).optional().nullable().transform((value) => (value == null ? value : JSON.stringify(value))),
    }),
  },
} as const;

export type CRMResource = keyof typeof resourceDefinitions;

/** Codes the server fills in when the form leaves them empty, e.g. CL-0001, DRV-0001, WO-0001. */
const autoCodes: Partial<Record<CRMResource, { column: string; target: CodeTarget; prefix: string }>> = {
  clients: { column: "code", target: "clients.code", prefix: "CL" },
  drivers: { column: "employee_code", target: "drivers.employee_code", prefix: "DRV" },
  maintenance: { column: "work_order_number", target: "maintenance_work_orders.work_order_number", prefix: "WO" },
};

/** One saved record as it is now (used to keep old values in the audit trail). */
export async function getResourceRow(resource: CRMResource, organizationId: string, id: string) {
  const result = await db().query(`SELECT * FROM ${resourceDefinitions[resource].table} WHERE id = $1 AND organization_id = $2`, [id, organizationId]);
  return (result.rows[0] ?? null) as Record<string, unknown> | null;
}

/** Singular name used in the audit trail and the archive ("client", "vehicle", …). */
export const auditEntity: Record<CRMResource, ArchiveEntity> = { clients: "client", drivers: "driver", vehicles: "vehicle", invoices: "invoice", maintenance: "maintenance" };

export function isCRMResource(value: string): value is CRMResource {
  return value in resourceDefinitions;
}

/** Joins that turn foreign keys into readable labels in listings. */
const invoiceBilties = "(SELECT string_agg(bs.consignment_number, ', ' ORDER BY bs.consignment_number) FROM invoice_items bi JOIN shipments bs ON bs.id = bi.shipment_id WHERE bi.invoice_id = t.id)";
const listSelect: Record<CRMResource, { from: string; extraSearch: string[] }> = {
  clients: { from: "clients t", extraSearch: [] },
  drivers: { from: "drivers t", extraSearch: [] },
  vehicles: { from: "vehicles t", extraSearch: [] },
  invoices: {
    from: "invoices t LEFT JOIN shipments s ON s.id = t.shipment_id LEFT JOIN clients c ON c.id = t.client_id",
    extraSearch: ["s.shipment_number", "s.consignment_number", "c.name", invoiceBilties],
  },
  maintenance: { from: "maintenance_work_orders t LEFT JOIN vehicles v ON v.id = t.vehicle_id", extraSearch: ["v.registration_number"] },
};
const listColumns: Record<CRMResource, string> = {
  // balance_due = opening balance + unpaid (sent/overdue) invoices.
  clients: `t.*, ${clientBalanceSql("t")} AS balance_due`,
  // photo_version changes when the photo changes (used as ?v= so browsers reload it).
  drivers: "t.*, (SELECT floor(extract(epoch FROM p.updated_at))::bigint::text FROM driver_photos p WHERE p.driver_id = t.id) AS photo_version",
  vehicles: "t.*",
  // status = shown status (a sent invoice past its due date is "overdue").
  invoices: `t.id, t.organization_id, t.invoice_number, t.shipment_id, t.client_id, t.subtotal, t.tax_amount, t.total_amount, t.amount_paid, ${invoiceBalanceSql("t")} AS balance,
    ${invoiceDisplayStatusSql("t")} AS status, t.issued_on, t.due_on, t.paid_at, t.payment_bank_name, t.payer_account_number, t.payer_iban, t.payment_reference,
    (EXISTS (SELECT 1 FROM invoice_payments pp WHERE pp.invoice_id = t.id AND pp.proof_data IS NOT NULL) OR EXISTS (SELECT 1 FROM invoice_payment_receipts pr WHERE pr.invoice_id = t.id AND pr.organization_id = t.organization_id)) AS has_payment_receipt,
    t.created_at, t.updated_at,
    s.shipment_number, c.name AS client_name, c.payment_terms_days,
    COALESCE(${invoiceBilties}, s.consignment_number) AS bilty_numbers,
    (SELECT COUNT(*) FROM invoice_items bc WHERE bc.invoice_id = t.id)::int AS bilty_count`,
  maintenance: "t.*, v.registration_number",
};

/** One record with the same columns as the list (labels, balances, shown status), e.g. to reopen it after a page refresh. */
export async function getListRow(resource: CRMResource, organizationId: string, id: string) {
  const result = await db().query(`SELECT ${listColumns[resource]} FROM ${listSelect[resource].from} WHERE t.organization_id = $1 AND t.id = $2`, [organizationId, id]);
  return (result.rows[0] ?? null) as Record<string, unknown> | null;
}

export async function listResource(resource: CRMResource, organizationId: string, search?: string, status?: string, paging?: { limit: number; offset: number } | null) {
  const definition = resourceDefinitions[resource];
  const params: unknown[] = [organizationId];
  const conditions = ["t.organization_id = $1"];
  if (search) {
    params.push(`%${search}%`);
    const columns = [...definition.search.map((column) => `t.${column}::text`), ...listSelect[resource].extraSearch];
    conditions.push(`(${columns.map((column) => `${column} ILIKE $${params.length}`).join(" OR ")})`);
  }
  if (status && resource === "invoices") {
    if (!["overdue", "sent", "partial"].includes(status)) params.push(status);
    conditions.push(invoiceStatusCondition("t", status, `$${params.length}`));
  } else if (status && ["drivers", "vehicles", "maintenance"].includes(resource)) {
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

/**
 * A completed job card with a final cost becomes one maintenance expense (vendor "Workshop", paid).
 * Linked by trip_expenses.maintenance_id, so saving again only corrects the amount/truck instead of adding another row.
 */
async function syncMaintenanceExpense(client: PoolClient, organizationId: string, job: Record<string, unknown>) {
  const cost = Number(job.actual_cost ?? 0);
  if (job.status !== "completed" || !(cost > 0)) return;
  const jobNumber = String(job.work_order_number);
  await client.query(
    `INSERT INTO trip_expenses (organization_id, expense_number, vehicle_id, category, vendor, amount, status, incurred_at, receipt_number, notes, maintenance_id)
     VALUES ($1, $2, $3, 'maintenance', 'Workshop', $4, 'paid', ($5::date + time '12:00')::timestamptz, $6, $7, $8)
     ON CONFLICT (maintenance_id) WHERE maintenance_id IS NOT NULL
     DO UPDATE SET amount = EXCLUDED.amount, vehicle_id = EXCLUDED.vehicle_id`,
    [organizationId, `EXP-JC-${jobNumber}`.slice(0, 60), job.vehicle_id, cost, String(job.completed_on ?? job.scheduled_on ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10), jobNumber, `Job card ${jobNumber}`, job.id],
  );
}

export async function createResource(resource: CRMResource, organizationId: string, input: unknown) {
  if (resource === "invoices") return createInvoice(organizationId, input);
  const definition = resourceDefinitions[resource];
  const data = definition.create.parse(input) as Record<string, unknown>;
  const auto = autoCodes[resource];
  const generate = auto && !data[auto.column];
  return transaction(async (client) => {
    for (let attempt = 0; ; attempt += 1) {
      if (auto && generate) data[auto.column] = await nextCode(auto.target, organizationId, auto.prefix, 4, client);
      const columns = ["organization_id", ...Object.keys(data)];
      const values = [organizationId, ...Object.values(data)];
      const placeholders = values.map((_, index) => `$${index + 1}`);
      try {
        await client.query("SAVEPOINT resource_insert");
        const result = await client.query(`INSERT INTO ${definition.table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING *`, values);
        await client.query("RELEASE SAVEPOINT resource_insert");
        const row = result.rows[0];
        if (resource === "maintenance") await syncMaintenanceExpense(client, organizationId, row);
        return row;
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT resource_insert");
        // Auto code taken by someone saving at the same moment: take the next one.
        if (generate && isUniqueViolation(error) && attempt < 3) continue;
        throw error;
      }
    }
  });
}

export async function updateResource(resource: CRMResource, organizationId: string, id: string, input: unknown) {
  if (resource === "invoices") return updateInvoice(organizationId, id, input);
  const definition = resourceDefinitions[resource];
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const parsed = definition.create.partial().parse(input) as Record<string, unknown>;
  const auto = autoCodes[resource];
  // Only change fields that were sent (zod would otherwise fill defaults such as status for missing ones);
  // an empty auto code keeps the current code.
  const entries = Object.entries(parsed).filter(([column, value]) => column in raw && !(auto?.column === column && !value));
  if (!entries.length) throw new Error("No fields supplied");
  const values = entries.map(([, value]) => value);
  const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
  values.push(id, organizationId);
  return transaction(async (client) => {
    const result = await client.query(`UPDATE ${definition.table} SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
    const row = result.rows[0] ?? null;
    if (row && resource === "maintenance") await syncMaintenanceExpense(client, organizationId, row);
    return row;
  });
}

/** "Delete" moves the record to the archive (restorable for 30 days). Returns the archive id, or null when not found. */
export async function deleteResource(resource: CRMResource, organizationId: string, id: string, actorId: string | null) {
  if (resource === "invoices") return deleteInvoice(organizationId, id, actorId);
  return archiveOne(auditEntity[resource], organizationId, id, actorId);
}

/** The create-validation schema for a resource (used by bulk import). */
export function createSchemaFor(resource: CRMResource) {
  return resourceDefinitions[resource].create;
}
