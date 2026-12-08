import { archiveRecord } from "./archive";
import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { db, transaction } from "./db";
import { HttpError } from "./api";
import { isUniqueViolation, nextCode } from "./codes";

/** Statuses a person can set by hand. "overdue" is never stored by the app: a sent invoice past its due date shows as overdue. */
export const INVOICE_STATUSES = ["draft", "sent", "paid", "void"] as const;
export const DEFAULT_TAX_RATE = 16;

/**
 * Shown status (use with an invoices alias):
 *  - sent + past due date = overdue (old rows saved as 'overdue' stay overdue), even if part of it is paid;
 *  - sent + some money received = partial ("Part paid");
 *  - otherwise the stored status.
 */
export const invoiceDisplayStatusSql = (alias = "i") => `CASE
  WHEN ${alias}.status = 'sent' AND ${alias}.due_on < CURRENT_DATE THEN 'overdue'
  WHEN ${alias}.status = 'sent' AND ${alias}.amount_paid > 0 THEN 'partial'
  ELSE ${alias}.status::text END`;

/** WHERE condition for the invoices status filter, matching the shown status above. */
export function invoiceStatusCondition(alias: string, status: string, param: string) {
  if (status === "overdue") return `(${alias}.status = 'overdue' OR (${alias}.status = 'sent' AND ${alias}.due_on < CURRENT_DATE))`;
  if (status === "sent") return `(${alias}.status = 'sent' AND ${alias}.due_on >= CURRENT_DATE AND ${alias}.amount_paid = 0)`;
  if (status === "partial") return `(${alias}.status = 'sent' AND ${alias}.due_on >= CURRENT_DATE AND ${alias}.amount_paid > 0)`;
  return `${alias}.status::text = ${param}`;
}

/**
 * Customer balance due = opening balance (clients.outstanding) + what is still owed on sent / overdue invoices
 * (total minus money already received). Drafts, paid and cancelled invoices are not counted. Use with a clients alias.
 */
export const clientBalanceSql = (alias = "c") =>
  `(${alias}.outstanding + COALESCE((SELECT SUM(bi.total_amount - bi.amount_paid) FROM invoices bi WHERE bi.client_id = ${alias}.id AND bi.status IN ('sent', 'overdue')), 0))`;

/** What is still owed on one invoice. Use with an invoices alias. */
export const invoiceBalanceSql = (alias = "i") => `GREATEST(${alias}.total_amount - ${alias}.amount_paid, 0)`;

export const PAYMENT_METHODS = ["cash", "bank", "cheque", "online"] as const;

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
const emptyToNull = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);
const paymentSchema = z.object({
  paid_at: z.iso.datetime(),
  /** Money received now. Left empty = everything still owed on the invoice. */
  amount: z.preprocess(emptyToNull, z.coerce.number().positive("Enter the amount received").optional().nullable()),
  method: z.preprocess(emptyToNull, z.enum(PAYMENT_METHODS).optional().nullable()),
  payment_bank_name: z.string().trim().max(120).optional().nullable(),
  payer_account_number: z.string().trim().max(80).optional().nullable(),
  payer_iban: z.string().trim().max(80).optional().nullable(),
  payment_reference: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

type ShipmentRow = { id: string; shipment_number: string; consignment_number: string; client_id: string; status: string; freight_amount: number; billed_on: string | null };
export type InvoiceReceiptUpload = { fileName: string; mimeType: string; data: Buffer };
type PaymentInput = z.infer<typeof paymentSchema>;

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

export async function createInvoice(organizationId: string, input: unknown, initialPayment?: unknown, receipt?: InvoiceReceiptUpload) {
  const data = createSchema.parse(input);
  const paymentData = initialPayment === undefined ? null : paymentSchema.parse(initialPayment);
  const ids = unique(data.shipment_ids ?? (data.shipment_id ? [data.shipment_id] : []));
  const status = data.status ?? "draft";
  if (status === "paid" || (paymentData && status === "void")) throw new HttpError("Choose Draft or Sent when receiving a payment", 422);
  return transaction(async (client) => {
    const customer = await client.query("SELECT id, payment_terms_days FROM clients WHERE id = $1 AND organization_id = $2", [data.client_id, organizationId]);
    if (!customer.rowCount) throw new HttpError("Customer not found", 404);
    const shipments = await checkShipments(client, organizationId, data.client_id, ids, null);
    const subtotal = money2(shipments.reduce((sum, s) => sum + Number(s.freight_amount), 0));
    const taxAmount = data.tax_rate != null ? money2((subtotal * data.tax_rate) / 100) : data.tax_amount != null ? money2(data.tax_amount) : money2((subtotal * DEFAULT_TAX_RATE) / 100);
    const first = ids[0];
    let invoiceNumber = data.invoice_number || null;
    let invoice;
    for (let attempt = 0; ; attempt += 1) {
      if (!data.invoice_number) invoiceNumber = await nextCode("invoices.invoice_number", organizationId, `INV-${new Date().getFullYear()}`, 5, client);
      try {
        await client.query("SAVEPOINT invoice_insert");
        const inserted = await client.query(
          `INSERT INTO invoices (organization_id, invoice_number, shipment_id, client_id, subtotal, tax_amount, status, issued_on, due_on)
           VALUES ($1, $2, $3, $4, $5, $6, $7::invoice_status, COALESCE($8::date, CURRENT_DATE), COALESCE($9::date, COALESCE($8::date, CURRENT_DATE) + $10::int))
           RETURNING *`,
          [organizationId, invoiceNumber, first, data.client_id, subtotal, taxAmount, status, data.issued_on ?? null, data.due_on ?? null, customer.rows[0].payment_terms_days],
        );
        await client.query("RELEASE SAVEPOINT invoice_insert");
        invoice = inserted.rows[0];
        break;
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT invoice_insert");
        // Auto number taken by someone saving at the same moment: try the next one.
        if (isUniqueViolation(error) && !data.invoice_number && attempt < 3) continue;
        if (isUniqueViolation(error)) throw new HttpError("This invoice number is already used", 409);
        throw error;
      }
    }
    if (!invoice) throw new Error("Could not create invoice");
    if (status !== "void") await writeItems(client, organizationId, invoice.id, shipments);
    if (!paymentData) return invoice;
    const payment = await recordInvoicePaymentInTransaction(client, organizationId, invoice.id, paymentData, receipt);
    const updated = (await client.query("SELECT * FROM invoices WHERE id = $1", [invoice.id])).rows[0];
    return { ...updated, initial_payment: payment.payment };
  });
}

/**
 * Recomputes amount_paid from the payments and sets the status to match:
 * fully received → paid (paid_at = last payment date); money still owed on a paid invoice → back to sent.
 */
async function syncPayments(client: PoolClient, invoiceId: string) {
  const result = await client.query(
    `UPDATE invoices i SET
       amount_paid = x.paid,
       status = CASE
         WHEN i.status = 'void' THEN i.status
         WHEN x.paid > 0 AND x.paid >= i.total_amount THEN 'paid'::invoice_status
         WHEN i.status = 'paid' THEN 'sent'::invoice_status
         WHEN i.status = 'draft' AND x.paid > 0 THEN 'sent'::invoice_status
         ELSE i.status END,
       paid_at = CASE WHEN x.paid > 0 AND x.paid >= i.total_amount THEN x.last_paid ELSE NULL END,
       updated_at = now()
     FROM (SELECT COALESCE(SUM(amount), 0) AS paid, MAX(paid_at) AS last_paid FROM invoice_payments WHERE invoice_id = $1) x
     WHERE i.id = $1
     RETURNING i.id, i.invoice_number, i.status::text AS status, i.total_amount, i.amount_paid, i.paid_at`,
    [invoiceId],
  );
  return result.rows[0];
}

/** Records money received on an invoice: the full amount still owed, or part of it (instalments). */
export async function recordInvoicePayment(organizationId: string, id: string, input: unknown, receipt?: InvoiceReceiptUpload) {
  const data = paymentSchema.parse(input);
  return transaction((client) => recordInvoicePaymentInTransaction(client, organizationId, id, data, receipt));
}

async function recordInvoicePaymentInTransaction(client: PoolClient, organizationId: string, id: string, data: PaymentInput, receipt?: InvoiceReceiptUpload) {
    const found = await client.query("SELECT id, client_id, invoice_number, status::text AS status, total_amount, amount_paid FROM invoices WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, organizationId]);
    if (!found.rowCount) throw new HttpError("Invoice not found", 404);
    const invoice = found.rows[0];
    if (invoice.status === "void") throw new HttpError("A cancelled invoice cannot receive a payment", 409);
    const owed = money2(Number(invoice.total_amount) - Number(invoice.amount_paid));
    if (invoice.status === "paid" || owed <= 0) throw new HttpError("This invoice is already fully paid", 409);
    const amount = money2(data.amount ?? owed);
    if (amount > owed) throw new HttpError(`Only PKR ${owed.toLocaleString("en-PK")} is left to receive on this invoice`, 422);

    let payment;
    for (let attempt = 0; ; attempt += 1) {
      const receiptNumber = await nextCode("invoice_payments.receipt_number", organizationId, `RCPT-${new Date(data.paid_at).getFullYear()}`, 5, client);
      try {
        await client.query("SAVEPOINT payment_insert");
        payment = (await client.query(
          `INSERT INTO invoice_payments (organization_id, invoice_id, client_id, receipt_number, amount, paid_at, method,
             bank_name, account_number, iban, reference, notes, proof_file_name, proof_mime_type, proof_data)
           VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           RETURNING id, receipt_number, amount, paid_at, method`,
          [organizationId, id, invoice.client_id, receiptNumber, amount, data.paid_at, data.method ?? null,
            data.payment_bank_name || null, data.payer_account_number || null, data.payer_iban || null, data.payment_reference || null, data.notes || null,
            receipt?.fileName ?? null, receipt?.mimeType ?? null, receipt?.data ?? null],
        )).rows[0];
        await client.query("RELEASE SAVEPOINT payment_insert");
        break;
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT payment_insert");
        if (isUniqueViolation(error) && attempt < 3) continue; // someone took this receipt number at the same moment
        throw error;
      }
    }

    // The old single-payment columns keep the latest payment's details (older screens and reports read them).
    await client.query(
      `UPDATE invoices SET payment_bank_name = $2, payer_account_number = $3, payer_iban = $4, payment_reference = $5 WHERE id = $1`,
      [id, data.payment_bank_name || null, data.payer_account_number || null, data.payer_iban || null, data.payment_reference || null],
    );
    const summary = await syncPayments(client, id);
    return { ...summary, payment };
}

/** All payments received on one invoice, oldest first. */
export async function listInvoicePayments(organizationId: string, invoiceId: string) {
  const result = await db().query(
    `SELECT p.id, p.receipt_number, p.amount, p.paid_at, p.method, p.bank_name, p.account_number, p.iban, p.reference, p.notes,
       p.proof_file_name, (p.proof_data IS NOT NULL) AS has_proof, p.created_at
     FROM invoice_payments p WHERE p.organization_id = $1 AND p.invoice_id = $2
     ORDER BY p.paid_at, p.created_at`,
    [organizationId, invoiceId],
  );
  return result.rows;
}

/** Removes a payment entered by mistake; the invoice goes back to part paid / sent. */
export async function deleteInvoicePayment(organizationId: string, invoiceId: string, paymentId: string) {
  return transaction(async (client) => {
    const found = await client.query("SELECT id FROM invoices WHERE id = $1 AND organization_id = $2 FOR UPDATE", [invoiceId, organizationId]);
    if (!found.rowCount) throw new HttpError("Invoice not found", 404);
    const removed = await client.query("DELETE FROM invoice_payments WHERE id = $1 AND invoice_id = $2 AND organization_id = $3 RETURNING receipt_number, amount, paid_at, method", [paymentId, invoiceId, organizationId]);
    if (!removed.rowCount) throw new HttpError("Payment not found", 404);
    return { ...(await syncPayments(client, invoiceId)), removed: removed.rows[0] as { receipt_number: string; amount: number; paid_at: string; method: string | null } };
  });
}

/** The proof file (PDF / photo) uploaded with one payment. */
export async function paymentProof(organizationId: string, invoiceId: string, paymentId?: string) {
  const result = await db().query<{ file_name: string; mime_type: string; file_data: Buffer }>(
    `SELECT proof_file_name AS file_name, proof_mime_type AS mime_type, proof_data AS file_data
     FROM invoice_payments
     WHERE organization_id = $1 AND invoice_id = $2 AND proof_data IS NOT NULL AND ($3::uuid IS NULL OR id = $3::uuid)
     ORDER BY paid_at DESC, created_at DESC LIMIT 1`,
    [organizationId, invoiceId, paymentId ?? null],
  );
  return result.rows[0] ?? null;
}

const statementSchema = z.object({ from: z.iso.date(), to: z.iso.date() });
type StatementEntry = {
  date: string; kind: "invoice" | "payment"; number: string; detail: string; debit: number; credit: number; balance: number; invoice_id: string;
  /** invoice rows: the bilties it bills; payment rows: the payment and whether a proof file was uploaded */
  bilties?: { id: string; number: string }[]; payment_id?: string; has_proof?: boolean;
};

/**
 * Customer statement (khata) for a date range:
 * opening balance → every invoice (debit, they owe more) and payment (credit, they paid) in the range with a running balance → closing balance.
 * Only sent / overdue / part-paid / paid invoices count; drafts and cancelled invoices are not on the statement.
 * The customer's opening balance (old unpaid money entered on the customer) is counted from the start.
 */
export async function clientStatement(organizationId: string, clientId: string, input: unknown) {
  const { from, to } = statementSchema.parse(input);
  if (from > to) throw new HttpError("The start date must be before the end date", 422);
  const pk = "Asia/Karachi";
  const customer = await db().query(
    `SELECT c.id, c.code, c.name, c.contact_name, c.phone, c.email, c.outstanding AS opening_balance, c.credit_limit, c.payment_terms_days,
       ${clientBalanceSql("c")} AS balance_due,
       o.name AS company_name, o.address AS company_address, o.phone AS company_phone, o.operations_email AS company_email, o.ntn AS company_ntn, o.strn AS company_strn
     FROM clients c JOIN organizations o ON o.id = c.organization_id
     WHERE c.id = $1 AND c.organization_id = $2`,
    [clientId, organizationId],
  );
  if (!customer.rowCount) throw new HttpError("Customer not found", 404);
  const counted = "i.status IN ('sent', 'overdue', 'paid')";

  const [before, invoices, payments, unpaid] = await Promise.all([
    db().query(
      `SELECT
         COALESCE((SELECT SUM(i.total_amount) FROM invoices i WHERE i.organization_id = $1 AND i.client_id = $2 AND ${counted} AND i.issued_on < $3::date), 0) AS billed,
         COALESCE((SELECT SUM(p.amount) FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
           WHERE p.organization_id = $1 AND p.client_id = $2 AND i.status <> 'void' AND (p.paid_at AT TIME ZONE '${pk}')::date < $3::date), 0) AS received`,
      [organizationId, clientId, from],
    ),
    db().query(
      `SELECT i.id, i.invoice_number, i.issued_on::text AS day, i.due_on::text AS due_on, i.total_amount,
         (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id)::int AS bilty_count,
         COALESCE((SELECT json_agg(json_build_object('id', s.id, 'number', s.consignment_number) ORDER BY s.consignment_number)
           FROM invoice_items ii JOIN shipments s ON s.id = ii.shipment_id WHERE ii.invoice_id = i.id), '[]'::json) AS bilties
       FROM invoices i WHERE i.organization_id = $1 AND i.client_id = $2 AND ${counted} AND i.issued_on BETWEEN $3::date AND $4::date`,
      [organizationId, clientId, from, to],
    ),
    db().query(
      `SELECT p.id, p.invoice_id, p.receipt_number, p.amount, p.method, p.reference, i.invoice_number, (p.proof_data IS NOT NULL) AS has_proof,
         ((p.paid_at AT TIME ZONE '${pk}')::date)::text AS day
       FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
       WHERE p.organization_id = $1 AND p.client_id = $2 AND i.status <> 'void'
         AND (p.paid_at AT TIME ZONE '${pk}')::date BETWEEN $3::date AND $4::date`,
      [organizationId, clientId, from, to],
    ),
    db().query(
      `SELECT i.id, i.invoice_number, i.issued_on::text AS issued_on, i.due_on::text AS due_on, i.total_amount, i.amount_paid,
         ${invoiceBalanceSql("i")} AS balance, GREATEST(CURRENT_DATE - i.due_on, 0)::int AS days_late
       FROM invoices i WHERE i.organization_id = $1 AND i.client_id = $2 AND i.status IN ('sent', 'overdue') AND i.total_amount > i.amount_paid
       ORDER BY i.due_on, i.invoice_number`,
      [organizationId, clientId],
    ),
  ]);

  const opening = money2(Number(customer.rows[0].opening_balance) + Number(before.rows[0].billed) - Number(before.rows[0].received));
  const rows = [
    ...invoices.rows.map((r) => ({ date: r.day, kind: "invoice" as const, number: r.invoice_number, detail: `${r.bilty_count}|${r.due_on}`, debit: Number(r.total_amount), credit: 0, invoice_id: r.id, bilties: r.bilties as { id: string; number: string }[] })),
    ...payments.rows.map((r) => ({ date: r.day, kind: "payment" as const, number: r.receipt_number, detail: `${r.invoice_number}|${r.method ?? ""}|${r.reference ?? ""}`, debit: 0, credit: Number(r.amount), invoice_id: r.invoice_id, payment_id: r.id as string, has_proof: Boolean(r.has_proof) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? a.number.localeCompare(b.number) : a.kind === "invoice" ? -1 : 1));
  let running = opening;
  const entries: StatementEntry[] = rows.map((row) => { running = money2(running + row.debit - row.credit); return { ...row, balance: running }; });
  const billed = money2(rows.reduce((sum, r) => sum + r.debit, 0));
  const received = money2(rows.reduce((sum, r) => sum + r.credit, 0));
  return {
    customer: customer.rows[0],
    from, to,
    opening_balance: opening,
    billed, received,
    closing_balance: money2(opening + billed - received),
    entries,
    unpaid_invoices: unpaid.rows,
  };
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
    const received = Number(current.amount_paid ?? 0);
    // Money is recorded through "Receive payment" (one entry per instalment), never by switching the status by hand.
    if (data.status === "void" && received > 0) throw new HttpError("This invoice has payments. Remove its payments first, then cancel it.", 409);
    if (data.status === "paid" && current.status !== "paid") throw new HttpError("Use \"Receive payment\" to record money received", 422);
    if (data.status && data.status !== "paid" && data.status !== "void" && current.status === "paid") throw new HttpError("This invoice is fully paid. Remove a payment first to change it.", 409);
    if (data.status === "draft" && received > 0) throw new HttpError("An invoice with payments cannot go back to draft", 409);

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
      const row = result.rows[0];
      if (voiding) return row;
      if (Number(row.total_amount) < received) {
        throw new HttpError(`The new total (PKR ${Number(row.total_amount).toLocaleString("en-PK")}) is less than the money already received (PKR ${received.toLocaleString("en-PK")}). Remove a payment first.`, 422);
      }
      // A changed total can make the invoice fully paid, or part paid again.
      if (received > 0) await syncPayments(client, id);
      return (await client.query("SELECT * FROM invoices WHERE id = $1", [id])).rows[0];
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError("This invoice number is already used", 409);
      throw error;
    }
  });
}

/** Only drafts (and cancelled invoices) can be deleted; sent/paid invoices must be cancelled instead. */
/** Draft and cancelled invoices can be deleted; they go to the archive (restorable for 30 days). */
export async function deleteInvoice(organizationId: string, id: string, actorId: string | null = null) {
  return transaction(async (client) => {
    const found = await client.query("SELECT status::text AS status FROM invoices WHERE id = $1 AND organization_id = $2 FOR UPDATE", [id, organizationId]);
    if (!found.rowCount) return null;
    if (!["draft", "void"].includes(found.rows[0].status)) throw new HttpError("A sent or paid invoice cannot be deleted. Use \"Cancel invoice\" instead.", 409);
    return archiveRecord(client, "invoice", organizationId, id, actorId);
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
