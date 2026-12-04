import { apiError, created, HttpError } from "@/lib/server/api";
import { audit, auditSnapshot, requirePermission } from "@/lib/server/auth";
import { createInvoice } from "@/lib/server/invoices";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);

/** Creates an invoice and its first receipt in one database transaction. */
export async function POST(request: Request) {
  try {
    const actor = await requirePermission("nav.invoices");
    const form = await request.formData();
    const invoiceText = form.get("invoice");
    const paymentText = form.get("payment");
    if (typeof invoiceText !== "string" || typeof paymentText !== "string") throw new HttpError("Invoice and payment details are required", 422);
    let invoiceInput: unknown;
    let paymentInput: unknown;
    try {
      invoiceInput = JSON.parse(invoiceText);
      paymentInput = JSON.parse(paymentText);
    } catch { throw new HttpError("Invoice or payment details are invalid", 422); }
    const file = form.get("receipt");
    let receipt;
    if (file !== null) {
      if (typeof file === "string" || !file.size) throw new HttpError("Choose a valid receipt file", 422);
      if (file.size > MAX_RECEIPT_BYTES) throw new HttpError("Receipt files may be up to 5 MB", 422);
      if (!allowedMimeTypes.has(file.type)) throw new HttpError("Upload a PDF, JPG or PNG receipt", 422);
      receipt = {
        fileName: file.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180) || "payment-receipt",
        mimeType: file.type,
        data: Buffer.from(await file.arrayBuffer()),
      };
    }
    const result = await createInvoice(actor.organizationId, invoiceInput, paymentInput, receipt);
    await audit(actor, "invoice.created", "invoice", result.id, { record: auditSnapshot(result) });
    await audit(actor, "invoice.payment_received", "invoice", result.id, {
      receipt_number: result.initial_payment?.receipt_number,
      amount: result.initial_payment?.amount,
      method: result.initial_payment?.method,
      paid_at: result.initial_payment?.paid_at,
      invoice_status: result.status,
      amount_paid: result.amount_paid,
      with_proof: Boolean(receipt),
    });
    const invoice = { ...result };
    delete invoice.initial_payment;
    return created(invoice);
  } catch (error) { return apiError(error); }
}
