import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { listInvoicePayments } from "@/lib/server/invoices";

type Context = { params: Promise<{ id: string }> };

/** Every payment (instalment) received on one invoice. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.invoices");
    const { id } = await params;
    z.uuid().parse(id);
    return ok(await listInvoicePayments(actor.organizationId, id));
  } catch (error) {
    return apiError(error);
  }
}
