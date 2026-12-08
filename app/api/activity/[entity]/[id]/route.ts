import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

type Context = { params: Promise<{ entity: string; id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const { entity, id } = await params;
    const kind = z.enum(["invoice", "shipment", "expense", "incident"]).parse(entity);
    const recordId = z.uuid().parse(id);
    const orgId = (await requirePermission(kind === "invoice" ? "nav.invoices" : kind === "expense" ? "nav.expenses" : kind === "incident" ? "nav.compliance" : "nav.shipments")).organizationId;
    const result = await db().query(
      `SELECT a.id, a.action, a.created_at, COALESCE(u.name, 'Former user') AS actor_name
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id AND u.organization_id = a.organization_id
       WHERE a.organization_id = $1 AND a.entity_type = $2 AND a.entity_id = $3
       ORDER BY a.created_at DESC, a.id DESC LIMIT 100`,
      [orgId, kind, recordId],
    );
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}
