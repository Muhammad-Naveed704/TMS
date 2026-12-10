import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { getBiltyData } from "@/lib/server/print-data";
import { publicTokenFor } from "@/lib/server/public-documents";

type Context = { params: Promise<{ id: string }> };

/** Everything printed on a bilty (consignment note) for one shipment. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.shipments");
    const id = z.uuid().parse((await params).id);
    const bilty = await getBiltyData(user.organizationId, id);
    if (!bilty) return Response.json({ error: "Shipment not found" }, { status: 404 });
    // With public links on, the QR opens the bilty and its invoices / receipts on the web.
    return ok({ ...bilty, ...(await publicTokenFor(user.organizationId, "bilty", id)) });
  } catch (error) { return apiError(error); }
}
