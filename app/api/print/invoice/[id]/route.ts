import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { getInvoiceData } from "@/lib/server/print-data";
import { publicTokenFor } from "@/lib/server/public-documents";

type Context = { params: Promise<{ id: string }> };

/** Everything printed on a freight invoice: header, customer, company, one line per bilty and the payments received. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const user = await requirePermission("nav.invoices");
    const id = z.uuid().parse((await params).id);
    const invoice = await getInvoiceData(user.organizationId, id);
    if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
    // With public links on, the QR opens the invoice, its bilties and receipts on the web.
    return ok({ ...invoice, ...(await publicTokenFor(user.organizationId, "invoice", id)) });
  } catch (error) { return apiError(error); }
}
