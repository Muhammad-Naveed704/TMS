import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { clientStatement } from "@/lib/server/invoices";

type Context = { params: Promise<{ id: string }> };

/** Customer statement (khata): opening balance, invoices and payments in the date range, closing balance. */
export async function GET(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.clients");
    const { id } = await params;
    z.uuid().parse(id);
    const url = new URL(request.url);
    return ok(await clientStatement(actor.organizationId, id, { from: url.searchParams.get("from"), to: url.searchParams.get("to") }));
  } catch (error) {
    return apiError(error);
  }
}
