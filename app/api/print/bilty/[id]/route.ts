import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };

/** Everything printed on a bilty (consignment note) for one shipment. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.shipments");
    const { id } = await params;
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
      [id, user.organizationId],
    );
    if (!result.rowCount) return Response.json({ error: "Shipment not found" }, { status: 404 });
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}
