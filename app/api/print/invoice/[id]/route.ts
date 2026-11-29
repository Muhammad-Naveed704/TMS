import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };

/** Everything printed on a freight invoice. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.invoices");
    const { id } = await params;
    const result = await db().query(
      `SELECT i.id, i.invoice_number, i.subtotal, i.tax_amount, i.total_amount, i.status, i.issued_on, i.due_on, i.paid_at,
         s.shipment_number, s.consignment_number, s.origin_city, s.destination_city, s.cargo_description, s.cargo_weight_tons, s.packages,
         s.delivered_at, s.pickup_at, v.registration_number,
         c.name AS client_name, c.code AS client_code, c.contact_name AS client_contact, c.phone AS client_phone, c.email AS client_email, c.payment_terms_days,
         o.name AS company_name, o.address AS company_address, o.phone AS company_phone, o.operations_email AS company_email, o.ntn AS company_ntn, o.strn AS company_strn
       FROM invoices i
       JOIN shipments s ON s.id = i.shipment_id
       JOIN clients c ON c.id = i.client_id
       JOIN organizations o ON o.id = i.organization_id
       LEFT JOIN vehicles v ON v.id = s.vehicle_id
       WHERE i.id = $1 AND i.organization_id = $2`,
      [id, user.organizationId],
    );
    if (!result.rowCount) return Response.json({ error: "Invoice not found" }, { status: 404 });
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}
