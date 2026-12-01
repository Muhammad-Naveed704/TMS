import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { db, transaction } from "./db";
import { HttpError } from "./api";
import { isUniqueViolation, nextCode } from "./codes";

/** Statuses a person can set by hand. "overdue" is never stored by the app: a sent invoice past its due date shows as overdue. */
export const INVOICE_STATUSES = ["draft", "sent", "paid", "void"] as const;
export const DEFAULT_TAX_RATE = 16;

/** Shown status: sent + past due date = overdue (old rows saved as 'overdue' stay overdue). Use with an invoices alias. */
export const invoiceDisplayStatusSql = (alias = "i") => `CASE WHEN ${alias}.status = 'sent' AND ${alias}.due_on < CURRENT_DATE THEN 'overdue' ELSE ${alias}.status::text END`;

/** WHERE condition for the invoices status filter, matching the shown status above. */
export function invoiceStatusCondition(alias: string, status: string, param: string) {
  if (status === "overdue") return `(${alias}.status = 'overdue' OR (${alias}.status = 'sent' AND ${alias}.due_on < CURRENT_DATE))`;
  if (status === "sent") return `(${alias}.status = 'sent' AND ${alias}.due_on >= CURRENT_DATE)`;
  return `${alias}.status::text = ${param}`;
}

/**
 * Customer balance due = opening balance (clients.outstanding) + total of invoices still to be paid (sent or overdue).
 * Drafts, paid and cancelled invoices are not counted. Use with a clients alias.
 */
export const clientBalanceSql = (alias = "c") =>
  `(${alias}.outstanding + COALESCE((SELECT SUM(bi.total_amount) FROM invoices bi WHERE bi.client_id = ${alias}.id AND bi.status IN ('sent', 'overdue')), 0))`;

const money2 = (value: number) => Math.round(value * 100) / 100;
const uuidList = z.array(z.uuid()).max(500, "Too many bilties on one invoice");

const createSchema = z.object({
  invoice_number: z.string().trim().min(3).max(40).optional().nullable(),
  client_id: z.uuid(),
  shipment_ids: uuidList.optional(),
  /** Old single-bilty form; treated as shipment_ids = [shipment_id]. */
  shipment_id: z.uuid().optional().nullable(),
  tax_rate: z.coerce.number().min(0).max(100).optional().nullable(),
  tax_amount: z.coerce.number().min(0).optional().nullable(),
  status: z.enum(INVOICE_STATUSES).optional(),
  issued_on: z.iso.date().optional().nullable(),
  due_on: z.iso.date().optional().nullable(),
  paid_at: z.iso.datetime().optional().nullable(),
});
const updateSchema = createSchema.partial();
type UpdateInput = z.infer<typeof updateSchema>;
const paymentSchema = z.object({
  paid_at: z.iso.datetime(),
  payment_bank_name: z.string().trim().max(120).optional().nullable(),
  payer_account_number: z.string().trim().max(80).optional().nullable(),
  payer_iban: z.string().trim().max(80).optional().nullable(),
  payment_reference: z.string().trim().max(120).optional().nullable(),
});

type ShipmentRow = { id: string; shipment_number: string; consignment_number: string; client_id: string; status: string; freight_amount: number; billed_on: string | null };
export type InvoiceReceiptUpload = { fileName: string; mimeType: string; data: Buffer };

/** Locks and checks the chosen bilties: same customer, delivered, not on another invoice. */
async function checkShipments(client: PoolClient, organizationId: string, clientId: string, ids: string[], invoiceId: string | null) {
  if (!ids.length) throw new HttpError("Select at least one bilty for this invoice", 422);
  const result = await client.query<ShipmentRow>(
    `SELECT s.id, s.shipment_number, s.consignment_number, s.client_id, s.status::text AS status, s.freight_amount,
       (SELECT ii.invoice_id::text FROM invoice_items ii WHERE ii.shipment_id = s.id) AS billed_on
     FROM shipments s WHERE s.organization_id = $1 AND s.id = ANY($2::uuid[]) FOR UPDATE OF s`,
    [organizationId, ids],
  );
  if (result.rowCount !== ids.length) throw new HttpError("Some selected bilties were not found. Refresh and try again.", 404);
  for (const row of result.rows) {
    const name = row.consignment_number || row.shipment_number;
    if (row.client_id !== clientId) throw new HttpError(`Bilty ${name} belongs to another customer`, 422);
    const alreadyHere = invoiceId !== null && row.billed_on === invoiceId;
    if (row.billed_on && !alreadyHere) throw new HttpError(`Bilty ${name} is already on another invoice`, 409);
    if (row.status !== "delivered" && !alreadyHere) throw new HttpError(`Bilty ${name} is not delivered yet`, 422);
  }
  return result.rows;
}

async function writeItems(client: PoolClient, organizationId: string, invoiceId: string, shipments: ShipmentRow[]) {
  await client.query("DELETE FROM invoice_items WHERE invoice_id = $1", [invoiceId]);
  try {
    await client.query(
      `INSERT INTO invoice_items (organization_id, invoice_id, shipment_id, amount)
       SELECT $1, $2, s.id, s.freight_amount FROM shipments s WHERE s.organization_id = $1 AND s.id = ANY($3::uuid[])`,
      [organizationId, invoiceId, shipments.map((s) => s.id)],
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError("One of these bilties is already on another invoice. Refresh and try again.", 409);
    throw error;
  }
}

const unique = (ids: string[]) => [...new Set(ids)];

export async function createInvoice(organizationId: string, input: unknown) {
  const data = createSchema.parse(input);
  const ids = unique(data.shipment_ids ?? (data.shipment_id ? [data.shipment_id] : []));
  const status = data.status ?? "draft";
  return transaction(async (client) => {
    const customer = await client.query("SELECT id, payment_terms_days FROM clients WHERE id = $1 AND organization_id = $2", [data.client_id, organizationId]);
    if (!customer.rowCount) throw new HttpError("Customer not found", 404);
    const shipments = await checkShipments(client, organizationId, data.client_id, ids, null);
    const subtotal = money2(shipments.reduce((sum, s) => sum + Number(s.freight_amount), 0));
    const taxAmount = data.tax_rate != null ? money2((subtotal * data.tax_rate) / 100) : data.tax_amount != null ? money2(data.tax_amount) : money2((subtotal * DEFAULT_TAX_RATE) / 100);
    const first = ids[0];
    let invoiceNumber = data.invoice_number || null;
    for (let attempt = 0; ; attempt += 1) {
      if (!data.invoice_number) invoiceNumber = await nextCode("invoices.invoice_number", organizationId, `INV-${new Date().getFullYear()}`, 5, client);
      try {
        await client.query("SAVEPOINT invoice_insert");
        const inserted = await client.query(
          `INSERT INTO invoices (organization_id, invoice_number, shipment_id, client_id, subtotal, tax_amount, status, issued_on, due_on, paid_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::invoice_status, COALESCE($8::date, CURRENT_DATE), COALESCE($9::date, COALESCE($8::date, CURRENT_DATE) + $10::int),
             CASE WHEN $12::boolean THEN COALESCE($11::timestamptz, now()) END)
           RETURNING *`,
          [organizationId, invoiceNumber, first, data.client_id, subtotal, taxAmount, status, data.issued_on ?? null, data.due_on ?? null, customer.rows[0].payment_terms_days, data.paid_at ?? null, status === "paid"],
        );
        await client.query("RELEASE SAVEPOINT invoice_insert");
        const invoice = inserted.rows[0];
        if (status !== "void") await writeItems(client, organizationId, invoice.id, shipments);
        return invoice;
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT invoice_insert");
        // Auto number taken by someone saving at the same moment: try the next one.
        if (isUniqueViolation(error) && !data.invoice_number && attempt < 3) continue;
        if (isUniqueViolation(error)) throw new HttpError("This invoice number is already used", 409);
        throw error;
      }
    }
  });
}

export async function recordInvoicePayment(organizationId: string, id: string, input: unknown, receipt?: InvoiceReceiptUpload) {
  const data = paymentSchema.parse(input);
  return transaction(async (client) => {
    const found = await client.query("SELECT id, status FROM invoices WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, organizationId]);
    if (!found.rowCount) throw new HttpError("Invoice not found", 404);
    if (found.rows[0].status === "void") throw new HttpError("A cancelled invoice cannot be marked as paid", 409);
    if (found.rows[0].status === "paid") throw new HttpError("This invoice is already marked as paid", 409);

    const updated = await client.query(
      `UPDATE invoices SET status = 'paid', paid_at = $3::timestamptz, payment_bank_name = $4,
         payer_account_number = $5, payer_iban = $6, payment_reference = $7, updated_at = now()
       WHERE id = $1 AND organization_id = $2
       RETURNING id, invoice_number, status, paid_at`,
      [id, organizationId, data.paid_at, data.payment_bank_name ?? null, data.payer_account_number ?? null, data.payer_iban ?? null, data.payment_reference ?? null],
    );

    if (receipt) {
      await client.query(
        `INSERT INTO invoice_payment_receipts (invoice_id, organization_id, file_name, mime_type, file_data)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (invoice_id) DO UPDATE SET file_name = EXCLUDED.file_name, mime_type = EXCLUDED.mime_type,
           file_data = EXCLUDED.file_data, uploaded_at = now()`,
        [id, organizationId, receipt.fileName, receipt.mimeType, receipt.data],
      );
    }
    return updated.rows[0];
  });
}

export async function updateInvoice(organizationId: string, id: string, input: unknown) {
  const raw = (input ?? {}) as Record<string, unknown>;
  const parsed = updateSchema.parse(input);
  // Only fields actually sent (zod fills defaults for missing ones).
  const data = Object.fromEntries(Object.entries(parsed).filter(([key]) => key in raw)) as UpdateInput;
  return transaction(async (client) => {
    const found = await client.query("SELECT * FROM invoices WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, organizationId]);
    if (!found.rowCount) return null;
    const current = found.rows[0];
    if (current.status === "void") throw new HttpError("This invoice is cancelled and cannot be changed", 409);

    const sets: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown, cast = "") => { values.push(value); sets.push(`${column} = $${values.length}${cast}`); };

    const clientId = data.client_id ?? current.client_id;
    const voiding = data.status === "void";
    let subtotal = Number(current.subtotal);
    if (data.client_id && data.client_id !== current.client_id) {
      const customer = await client.query("SELECT id FROM clients WHERE id = $1 AND organization_id = $2", [data.client_id, organizationId]);
      if (!customer.rowCount) throw new HttpError("Customer not found", 404);
      if (!data.shipment_ids && !voiding) throw new HttpError("Select the bilties for the new customer", 422);
      set("client_id", data.client_id);
    }
    const ids = data.shipment_ids ? unique(data.shipment_ids) : data.shipment_id ? [data.shipment_id] : null;
    if (ids && !voiding) {
      const shipments = await checkShipments(client, organizationId, clientId, ids, id);
      await writeItems(client, organizationId, id, shipments);
      subtotal = money2(shipments.reduce((sum, s) => sum + Number(s.freight_amount), 0));
      set("subtotal", subtotal);
      set("shipment_id", ids[0]);
    }
    if (data.tax_rate != null) set("tax_amount", money2((subtotal * data.tax_rate) / 100));
    else if (data.tax_amount != null) set("tax_amount", money2(data.tax_amount));
    else if (ids && !voiding) {
      // Bilties changed: keep the same tax % as before.
      const oldRate = Number(current.subtotal) > 0 ? Number(current.tax_amount) / Number(current.subtotal) : DEFAULT_TAX_RATE / 100;
      set("tax_amount", money2(subtotal * oldRate));
    }
    if (data.invoice_number) set("invoice_number", data.invoice_number);
    if (data.issued_on) set("issued_on", data.issued_on, "::date");
    if (data.due_on) set("due_on", data.due_on, "::date");
    if (data.status) {
      set("status", data.status, "::invoice_status");
      if (data.status === "paid") set("paid_at", data.paid_at ?? (current.status === "paid" ? current.paid_at : null) ?? new Date().toISOString(), "::timestamptz");
      else set("paid_at", null);
    } else if (data.paid_at !== undefined && current.status === "paid") set("paid_at", data.paid_at ?? new Date().toISOString(), "::timestamptz");
    // Cancelling frees its bilties so they can be billed again.
    if (voiding) await client.query("DELETE FROM invoice_items WHERE invoice_id = $1", [id]);
    if (!sets.length) return current;

    values.push(id, organizationId);
    try {
      const result = await client.query(`UPDATE invoices SET ${sets.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
      return result.rows[0];
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError("This invoice number is already used", 409);
      throw error;
    }
  });
}

/** Only drafts (and cancelled invoices) can be deleted; sent/paid invoices must be cancelled instead. */
export async function deleteInvoice(organizationId: string, id: string) {
  return transaction(async (client) => {
    const found = await client.query("SELECT status::text AS status FROM invoices WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, organizationId]);
    if (!found.rowCount) return false;
    if (!["draft", "void"].includes(found.rows[0].status)) throw new HttpError("A sent or paid invoice cannot be deleted. Use \"Cancel invoice\" instead.", 409);
    const result = await client.query("DELETE FROM invoices WHERE id = $1 AND organization_id = $2", [id, organizationId]);
    return result.rowCount === 1;
  });
}

/**
 * Delivered bilties of one customer that are not on any invoice yet.
 * With invoiceId, that invoice's own bilties are included too (selected = true) so it can be edited.
 */
export async function listBillableShipments(organizationId: string, clientId: string, invoiceId?: string | null) {
  const result = await db().query(
    `SELECT s.id, s.shipment_number, s.consignment_number, s.origin_city, s.destination_city, s.cargo_description, s.cargo_weight_tons,
       s.freight_amount, s.delivered_at, s.created_at, (ii.invoice_id IS NOT NULL) AS selected
     FROM shipments s
     LEFT JOIN invoice_items ii ON ii.shipment_id = s.id
     WHERE s.organization_id = $1 AND s.client_id = $2
       AND ((s.status = 'delivered' AND ii.invoice_id IS NULL) OR ii.invoice_id = $3::uuid)
     ORDER BY COALESCE(s.delivered_at, s.created_at) DESC
     LIMIT 500`,
    [organizationId, clientId, invoiceId ?? null],
  );
  return result.rows;
}
