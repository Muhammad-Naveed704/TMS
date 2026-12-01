import { z } from "zod";
import { apiError } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.invoices");
    const { id } = await params;
    z.uuid().parse(id);
    const result = await db().query<{ file_name: string; mime_type: string; file_data: Buffer }>(
      `SELECT file_name, mime_type, file_data
       FROM invoice_payment_receipts WHERE invoice_id = $1 AND organization_id = $2`,
      [id, actor.organizationId],
    );
    if (!result.rowCount) return Response.json({ error: "Payment receipt not found" }, { status: 404 });

    const receipt = result.rows[0];
    return new Response(new Uint8Array(receipt.file_data), {
      headers: {
        "Content-Type": receipt.mime_type,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(receipt.file_name)}`,
        "Content-Length": String(receipt.file_data.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
