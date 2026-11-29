import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";

const INCIDENT_TYPES = ["accident", "breakdown", "traffic_violation", "cargo_damage", "theft", "other"] as const;

const patchSchema = z.object({
  status: z.enum(["open", "investigating", "resolved"]).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  incident_type: z.enum(INCIDENT_TYPES).optional(),
  vehicle_id: z.uuid().optional().nullable(),
  driver_id: z.uuid().optional().nullable(),
  shipment_id: z.uuid().optional().nullable(),
  location: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().min(5).max(2000).optional(),
  cost: z.coerce.number().min(0).max(100_000_000).optional(),
  occurred_at: z.iso.datetime().optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required");

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const user = await requirePermission("nav.compliance");
    const input = patchSchema.parse(await request.json());
    const fields = new Map<string, unknown>(Object.entries(input));
    const assignments = [...fields.keys()].map((column, index) => `${column} = $${index + 1}`);
    // resolved_at follows the status: stamped when resolved, cleared when re-opened.
    if (input.status === "resolved") assignments.push("resolved_at = COALESCE(resolved_at, now())");
    else if (input.status) assignments.push("resolved_at = NULL");
    const values = [...fields.values(), id, user.organizationId];
    const result = await db().query(
      `UPDATE compliance_incidents SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`,
      values,
    );
    if (!result.rowCount) throw new HttpError("Incident not found", 404);
    await audit(user, "incident.updated", "incident", id, { ...input });
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const user = await requirePermission("nav.compliance");
    const result = await db().query("DELETE FROM compliance_incidents WHERE id = $1 AND organization_id = $2 RETURNING incident_number", [id, user.organizationId]);
    if (!result.rowCount) throw new HttpError("Incident not found", 404);
    await audit(user, "incident.deleted", "incident", id, { incident_number: result.rows[0].incident_number });
    return Response.json({ success: true });
  } catch (error) { return apiError(error); }
}
