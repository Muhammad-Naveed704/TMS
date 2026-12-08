import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };

/**
 * One load with everything its documents need: truck, driver, company, every shipment (receiver, address,
 * payment to collect), trip expenses and the invoices that bill its shipments.
 * Used by the load page and its loading slip / trip sheet / trip summary.
 */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.routes");
    const { id } = await params;
    const org = user.organizationId;
    const head = await db().query(
      `SELECT l.id, l.load_number, l.status, l.origin_city, l.destination_city, l.planned_departure_at, l.departed_at, l.completed_at,
         l.notes, l.created_at, l.updated_at,
         l.driver_advance, l.driver_advance_note, l.driver_advance_at, adv.name AS driver_advance_by_name,
         v.id AS vehicle_id, v.registration_number, v.make AS vehicle_make, v.model AS vehicle_model, v.vehicle_type, v.capacity_tons, v.odometer_km,
         d.id AS driver_id, d.name AS driver_name, d.phone AS driver_phone, d.cnic AS driver_cnic, d.license_number AS driver_license, d.employee_code AS driver_code,
         o.name AS company_name, o.address AS company_address, o.phone AS company_phone, o.operations_email AS company_email, o.ntn AS company_ntn, o.strn AS company_strn
       FROM loads l
       JOIN vehicles v ON v.id = l.vehicle_id
       JOIN drivers d ON d.id = l.driver_id
       JOIN organizations o ON o.id = l.organization_id
       LEFT JOIN users adv ON adv.id = l.driver_advance_by
       WHERE l.id = $1 AND l.organization_id = $2`,
      [id, org],
    );
    if (!head.rowCount) return Response.json({ error: "Load not found" }, { status: 404 });

    const [shipments, expenses, invoices] = await Promise.all([
      db().query(
        `SELECT s.id, s.shipment_number, s.consignment_number, s.status, s.progress, s.origin_city, s.origin_address, s.destination_city, s.destination_address,
           s.cargo_description, s.cargo_weight_tons, s.packages, s.freight_amount, s.payment_mode, s.consignee_name, s.consignee_phone,
           s.pickup_at, s.eta, s.delivered_at, s.notes, c.name AS client_name, c.phone AS client_phone
         FROM shipments s JOIN clients c ON c.id = s.client_id
         WHERE s.load_id = $1 AND s.organization_id = $2
         ORDER BY s.created_at`,
        [id, org],
      ),
      db().query(
        `SELECT e.id, e.expense_number, e.category, e.vendor, e.amount, e.status, e.liters, e.incurred_at, e.receipt_number, e.notes,
           e.created_at, e.updated_at, e.approved_at,
           cu.name AS created_by_name, uu.name AS updated_by_name, au.name AS approved_by_name,
           (SELECT COUNT(*)::int FROM trip_expense_slips s WHERE s.expense_id = e.id) AS slip_count
         FROM trip_expenses e
         LEFT JOIN users cu ON cu.id = e.created_by
         LEFT JOIN users uu ON uu.id = e.updated_by
         LEFT JOIN users au ON au.id = e.approved_by
         WHERE e.load_id = $1 AND e.organization_id = $2
         ORDER BY e.incurred_at`,
        [id, org],
      ),
      db().query(
        `SELECT DISTINCT i.id, i.invoice_number, i.status, i.total_amount, i.issued_on, c.name AS client_name
         FROM invoices i JOIN clients c ON c.id = i.client_id
         WHERE i.organization_id = $2 AND (
           i.shipment_id IN (SELECT s.id FROM shipments s WHERE s.load_id = $1)
           OR EXISTS (SELECT 1 FROM invoice_items ii JOIN shipments s ON s.id = ii.shipment_id WHERE ii.invoice_id = i.id AND s.load_id = $1)
         )
         ORDER BY i.issued_on, i.invoice_number`,
        [id, org],
      ),
    ]);
    return ok({ ...head.rows[0], shipments: shipments.rows, expenses: expenses.rows, invoices: invoices.rows });
  } catch (error) {
    return apiError(error);
  }
}
