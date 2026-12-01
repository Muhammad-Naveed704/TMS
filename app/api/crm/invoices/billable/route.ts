import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { listBillableShipments } from "@/lib/server/invoices";

/**
 * GET /api/crm/invoices/billable?client_id=<uuid>[&invoice_id=<uuid>]
 * Delivered bilties of the customer that are not on an invoice yet. With invoice_id, that invoice's own bilties
 * are included with selected = true (for editing).
 */
export async function GET(request: Request) {
  try {
    const actor = await requirePermission("nav.invoices");
    const url = new URL(request.url);
    const clientId = z.uuid().parse(url.searchParams.get("client_id"));
    const invoiceId = z.uuid().nullable().parse(url.searchParams.get("invoice_id") || null);
    return ok(await listBillableShipments(actor.organizationId, clientId, invoiceId));
  } catch (error) { return apiError(error); }
}
