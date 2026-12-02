import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { deleteInvoicePayment, paymentProof } from "@/lib/server/invoices";
import { fileResponse } from "@/lib/server/files";

type Context = { params: Promise<{ id: string; paymentId: string }> };

/** Downloads the proof file uploaded with this payment. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.invoices");
    const { id, paymentId } = await params;
    z.uuid().parse(id); z.uuid().parse(paymentId);
    const proof = await paymentProof(actor.organizationId, id, paymentId);
    if (!proof) return Response.json({ error: "No proof file for this payment" }, { status: 404 });
    return fileResponse(proof);
  } catch (error) {
    return apiError(error);
  }
}

/** Removes a payment entered by mistake. */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.invoices");
    const { id, paymentId } = await params;
    z.uuid().parse(id); z.uuid().parse(paymentId);
    const result = await deleteInvoicePayment(actor.organizationId, id, paymentId);
    await audit(actor, "invoice.payment_removed", "invoice", id, { ...result.removed, invoice_status: result.status, amount_paid: result.amount_paid });
    return ok(result);
  } catch (error) {
    return apiError(error);
  }
}
