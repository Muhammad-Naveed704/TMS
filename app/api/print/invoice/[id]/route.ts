import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";
import { invoiceBalanceSql, invoiceDisplayStatusSql, listInvoicePayments } from "@/lib/server/invoices";

type Context = { params: Promise<{ id: string }> };

/** Everything printed on a freight invoice: header, customer, company and one line per bilty. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.invoices");
    const { id } = await params;
    const result = await db().query(
      `SELECT i.id, i.invoice_number, i.subtotal, i.tax_amount, i.total_amount, i.amount_paid, ${invoiceBalanceSql("i")} AS balance,
         i.issued_on, i.due_on, i.paid_at,
         i.payment_bank_name, i.payer_account_number, i.payer_iban, i.payment_reference,
         (EXISTS (SELECT 1 FROM invoice_payments pp WHERE pp.invoice_id = i.id AND pp.proof_data IS NOT NULL)
           OR EXISTS (SELECT 1 FROM invoice_payment_receipts pr WHERE pr.invoice_id = i.id AND pr.organization_id = i.organization_id)) AS has_payment_receipt,
         ${invoiceDisplayStatusSql("i")} AS status,
         c.name AS client_name, c.code AS client_code, c.contact_name AS client_contact, c.phone AS client_phone, c.email AS client_email, c.payment_terms_days,
         o.name AS company_name, o.address AS company_address, o.phone AS company_phone, o.operations_email AS company_email, o.ntn AS company_ntn, o.strn AS company_strn
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       JOIN organizations o ON o.id = i.organization_id
       WHERE i.id = $1 AND i.organization_id = $2`,
      [id, user.organizationId],
    );
    if (!result.rowCount) return Response.json({ error: "Invoice not found" }, { status: 404 });
    // One line per bilty. A cancelled (or very old) invoice has no item rows any more: fall back to its first bilty.
    const items = await db().query(
      `SELECT s.id AS shipment_id, s.shipment_number, s.consignment_number, s.origin_city, s.destination_city, s.cargo_description, s.cargo_weight_tons, s.packages,
         s.delivered_at, s.pickup_at, s.created_at, v.registration_number, x.amount
       FROM (
         SELECT ii.shipment_id, ii.amount FROM invoice_items ii WHERE ii.invoice_id = $1
         UNION ALL
         SELECT i.shipment_id, i.subtotal FROM invoices i
         WHERE i.id = $1 AND i.shipment_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoice_items e WHERE e.invoice_id = i.id)
       ) x
       JOIN shipments s ON s.id = x.shipment_id AND s.organization_id = $2
       LEFT JOIN vehicles v ON v.id = s.vehicle_id
       ORDER BY COALESCE(s.delivered_at, s.created_at), s.consignment_number`,
      [id, user.organizationId],
    );
    // Every instalment received, for the payment receipt.
    const payments = await listInvoicePayments(user.organizationId, id);
    return ok({ ...result.rows[0], items: items.rows, payments });
  } catch (error) { return apiError(error); }
}
