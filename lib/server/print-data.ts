import "server-only";
import { db } from "./db";
import { invoiceBalanceSql, invoiceDisplayStatusSql, listInvoicePayments } from "./invoices";

/** Everything printed on a bilty (consignment note) for one shipment. */
export async function getBiltyData(organizationId: string, id: string) {
  const result = await db().query(
    `SELECT s.id, s.shipment_number, s.consignment_number, s.origin_city, s.origin_address, s.destination_city, s.destination_address,
       s.cargo_description, s.cargo_weight_tons, s.cargo_quantities, s.cargo_manifest, g.route_stops, g.reference_number AS group_number, s.freight_amount, s.status, s.pickup_at, s.eta, s.delivered_at, s.notes, s.created_at,
       s.consignee_name, s.consignee_phone, s.packages, s.payment_mode,
       c.name AS client_name, c.code AS client_code, c.contact_name AS client_contact, c.phone AS client_phone, c.email AS client_email,
       v.registration_number, v.vehicle_type, d.name AS driver_name, d.phone AS driver_phone, d.license_number AS driver_license,
       l.load_number,
       o.name AS company_name, o.address AS company_address, o.phone AS company_phone, o.operations_email AS company_email, o.ntn AS company_ntn, o.strn AS company_strn
     FROM shipments s
     JOIN clients c ON c.id = s.client_id
     JOIN organizations o ON o.id = s.organization_id
     LEFT JOIN vehicles v ON v.id = s.vehicle_id
     LEFT JOIN drivers d ON d.id = s.driver_id
     LEFT JOIN loads l ON l.id = s.load_id
     LEFT JOIN shipment_groups g ON g.id = s.shipment_group_id AND g.organization_id = s.organization_id
     WHERE s.id = $1 AND s.organization_id = $2`,
    [id, organizationId],
  );
  return (result.rows[0] ?? null) as Record<string, unknown> | null;
}

/** Everything printed on a freight invoice: header, customer, company, one line per bilty and every payment received. */
export async function getInvoiceData(organizationId: string, id: string) {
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
    [id, organizationId],
  );
  if (!result.rowCount) return null;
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
    [id, organizationId],
  );
  const payments = await listInvoicePayments(organizationId, id);
  return { ...result.rows[0], items: items.rows, payments } as Record<string, unknown> & { items: Record<string, unknown>[]; payments: Record<string, unknown>[] };
}
