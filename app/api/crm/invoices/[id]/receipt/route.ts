import { z } from "zod";
import { apiError } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";
import { paymentProof } from "@/lib/server/invoices";
import { fileResponse } from "@/lib/server/files";

type Context = { params: Promise<{ id: string }> };

/** Downloads the latest payment proof of an invoice (older invoices kept it in invoice_payment_receipts). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.invoices");
    const { id } = await params;
    z.uuid().parse(id);
    let receipt = await paymentProof(actor.organizationId, id);
    if (!receipt) {
      const old = await db().query<{ file_name: string; mime_type: string; file_data: Buffer }>(
        `SELECT file_name, mime_type, file_data FROM invoice_payment_receipts WHERE invoice_id = $1 AND organization_id = $2`,
        [id, actor.organizationId],
      );
      receipt = old.rows[0] ?? null;
    }
    if (!receipt) return Response.json({ error: "Payment receipt not found" }, { status: 404 });
    return fileResponse(receipt);
  } catch (error) {
    return apiError(error);
  }
}

