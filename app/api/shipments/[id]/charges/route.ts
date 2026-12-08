import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { transaction } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({ freight_amount: z.coerce.number().min(0).max(1_000_000_000) });

/**
 * Sets only the transport charges of one bilty. Unlike a full booking edit this also works after a truck
 * is assigned or the trip is done (e.g. charges were left empty at booking), but never once the bilty is
 * on an invoice — then the invoice must be changed instead — and never for a cancelled bilty.
 */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.shipments");
    const { id } = await params;
    const { freight_amount } = schema.parse(await request.json());
    const amount = Math.round(freight_amount * 100) / 100;
    const record = await transaction(async (client) => {
      const current = await client.query(
        `SELECT s.id, s.shipment_number, s.status, s.freight_amount, s.shipment_group_id,
           EXISTS (SELECT 1 FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.shipment_id = s.id AND i.status <> 'void')
             OR EXISTS (SELECT 1 FROM invoices i WHERE i.shipment_id = s.id AND i.status <> 'void') AS invoiced
         FROM shipments s WHERE s.id = $1 AND s.organization_id = $2 FOR UPDATE OF s`,
        [id, actor.organizationId],
      );
      const row = current.rows[0];
      if (!row) return null;
      if (row.status === "cancelled") throw new HttpError("This shipment is cancelled and cannot be changed.");
      if (row.invoiced) throw new HttpError("This bilty is already on an invoice. Change the charges on the invoice instead.");
      const updated = await client.query("UPDATE shipments SET freight_amount = $2, updated_at = now() WHERE id = $1 RETURNING id, shipment_number, freight_amount", [id, amount]);
      // Keep the booking total in step with its bilties.
      if (row.shipment_group_id) await client.query(
        "UPDATE shipment_groups SET total_freight = (SELECT COALESCE(SUM(freight_amount), 0) FROM shipments WHERE shipment_group_id = $1 AND status <> 'cancelled') WHERE id = $1",
        [row.shipment_group_id],
      );
      await client.query("INSERT INTO shipment_events (shipment_id, event_type, title, description) VALUES ($1, 'charges_updated', 'Transport charges updated', $2)",
        [id, `Rs ${Number(row.freight_amount).toLocaleString("en-PK")} → Rs ${amount.toLocaleString("en-PK")} by ${actor.name}`]);
      return { ...updated.rows[0], previous: Number(row.freight_amount) };
    });
    if (!record) return Response.json({ error: "Shipment not found" }, { status: 404 });
    await audit(actor, "shipment.charges_updated", "shipment", id, { shipment_number: record.shipment_number, from: record.previous, to: amount });
    return ok(record);
  } catch (error) {
    return apiError(error);
  }
}
