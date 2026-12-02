import { z } from "zod";
import { apiError, ok, HttpError } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { recordInvoicePayment } from "@/lib/server/invoices";

type Context = { params: Promise<{ id: string }> };
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);

export async function POST(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.invoices");
    const { id } = await params;
    z.uuid().parse(id);
    const form = await request.formData();
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === "string" ? value : undefined;
    };
    const receiptValue = form.get("receipt");
    let receipt;
    if (receiptValue !== null) {
      if (typeof receiptValue === "string") throw new HttpError("Choose a valid receipt file", 422);
      if (!receiptValue.size) throw new HttpError("Receipt file is empty", 422);
      if (receiptValue.size > MAX_RECEIPT_BYTES) throw new HttpError("Receipt files may be up to 5 MB", 422);
      if (!allowedMimeTypes.has(receiptValue.type)) throw new HttpError("Upload a PDF, JPG or PNG receipt", 422);
      receipt = {
        fileName: receiptValue.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180) || "payment-receipt",
        mimeType: receiptValue.type,
        data: Buffer.from(await receiptValue.arrayBuffer()),
      };
    }

    const payment = {
      paid_at: text("paid_at"),
      amount: text("amount"),
      method: text("method"),
      notes: text("notes"),
      payment_bank_name: text("payment_bank_name"),
      payer_account_number: text("payer_account_number"),
      payer_iban: text("payer_iban"),
      payment_reference: text("payment_reference"),
    };
    const result = await recordInvoicePayment(actor.organizationId, id, payment, receipt);
    await audit(actor, "invoice.payment_received", "invoice", id, {
      receipt_number: result.payment?.receipt_number, amount: result.payment?.amount, method: result.payment?.method,
      paid_at: result.payment?.paid_at, invoice_status: result.status, amount_paid: result.amount_paid, with_proof: Boolean(receipt),
    });
    return ok(result);
  } catch (error) {
    return apiError(error);
  }
}
