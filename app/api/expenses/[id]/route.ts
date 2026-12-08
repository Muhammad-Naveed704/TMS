import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, auditSnapshot, changedFields, requirePermission } from "@/lib/server/auth";
import { archiveOne } from "@/lib/server/archive";
import { linkExpense } from "@/lib/server/expense-links";

const patchSchema = z.object({
  vehicle_id: z.uuid().optional().nullable(), shipment_id: z.uuid().optional().nullable(), load_id: z.uuid().optional().nullable(),
  category: z.enum(["fuel", "maintenance", "toll", "driver", "insurance", "parking", "challan", "other"]).optional(),
  vendor: z.string().trim().max(160).optional().nullable(), amount: z.coerce.number().positive().max(100_000_000).optional(),
  status: z.enum(["paid", "pending", "rejected"]).optional(), liters: z.coerce.number().positive().max(100_000).optional().nullable(),
  incurred_at: z.iso.datetime().optional(), receipt_number: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required");

type Context = { params: Promise<{ id: string }> };

/** One expense as the list shows it (used to reopen its page after a refresh). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.expenses");
    const id = z.uuid().parse((await params).id);
    const result = await db().query(
      `SELECT e.*, v.registration_number, v.make, v.model, s.shipment_number, l.load_number,
         cu.name AS created_by_name, uu.name AS updated_by_name, au.name AS approved_by_name
       FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id LEFT JOIN shipments s ON s.id = e.shipment_id LEFT JOIN loads l ON l.id = e.load_id
         LEFT JOIN users cu ON cu.id = e.created_by LEFT JOIN users uu ON uu.id = e.updated_by LEFT JOIN users au ON au.id = e.approved_by
       WHERE e.id = $1 AND e.organization_id = $2`,
      [id, actor.organizationId],
    );
    return result.rowCount ? ok(result.rows[0]) : Response.json({ error: "Expense not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params; const input = patchSchema.parse(await request.json());
    const linker = await requirePermission("nav.expenses");
    // When the truck or trip changes, fill the other side (truck → its trip that day; trip → its truck).
    let autoLoadNumber: string | null = null;
    if (input.vehicle_id !== undefined || input.load_id !== undefined) {
      const current = (await db().query("SELECT vehicle_id, load_id, incurred_at FROM trip_expenses WHERE id = $1 AND organization_id = $2", [id, linker.organizationId])).rows[0];
      if (current) {
        const link = await linkExpense(linker.organizationId, {
          vehicle_id: input.vehicle_id !== undefined ? input.vehicle_id : current.vehicle_id,
          load_id: input.load_id !== undefined ? input.load_id : current.load_id,
          incurred_at: input.incurred_at ?? new Date(current.incurred_at).toISOString(),
        });
        input.vehicle_id = link.vehicle_id; input.load_id = link.load_id; autoLoadNumber = link.auto_load_number;
      }
    }
    const entries = Object.entries(input); const values = entries.map(([, value]) => value);
    // An emptied vendor falls back to the category name (the new category when this request changes it).
    const categoryIndex = entries.findIndex(([column]) => column === "category");
    const assignments = entries.map(([column], index) => column === "vendor"
      ? `vendor = COALESCE(NULLIF($${index + 1}::text, ''), initcap(${categoryIndex >= 0 ? `$${categoryIndex + 1}::text` : "category"}))`
      : `${column} = $${index + 1}`);
    const actor = await requirePermission("nav.expenses");
    // Track who changed it. A status decision (paid / rejected) also records the approver and time;
    // going back to pending clears them.
    values.push(actor.id);
    const actorParam = `$${values.length}::uuid`;
    assignments.push(`updated_by = ${actorParam}`, "updated_at = now()");
    const statusIndex = entries.findIndex(([column]) => column === "status");
    if (statusIndex >= 0) {
      const next = `$${statusIndex + 1}::text`;
      assignments.push(
        `approved_by = CASE WHEN status IS DISTINCT FROM ${next} THEN (CASE WHEN ${next} = 'pending' THEN NULL ELSE ${actorParam} END) ELSE approved_by END`,
        `approved_at = CASE WHEN status IS DISTINCT FROM ${next} THEN (CASE WHEN ${next} = 'pending' THEN NULL ELSE now() END) ELSE approved_at END`,
      );
    }
    values.push(id, actor.organizationId);
    const before = (await db().query("SELECT * FROM trip_expenses WHERE id = $1 AND organization_id = $2", [id, actor.organizationId])).rows[0];
    const result = await db().query(`UPDATE trip_expenses SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
    if (!result.rowCount) return Response.json({ error: "Expense not found" }, { status: 404 });
    const changes = changedFields(before, result.rows[0]);
    if (Object.keys(changes).length) await audit(actor, changes.status ? `expense.${String(changes.status.to)}` : "expense.updated", "expense", id, { changes });
    return ok({ ...result.rows[0], auto_load_number: autoLoadNumber });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const actor = await requirePermission("nav.expenses");
    const before = (await db().query("SELECT * FROM trip_expenses WHERE id = $1 AND organization_id = $2", [id, actor.organizationId])).rows[0];
    const archiveId = before ? await archiveOne("expense", actor.organizationId, id, actor.id) : null;
    if (!archiveId) return Response.json({ error: "Expense not found" }, { status: 404 });
    await audit(actor, "expense.archived", "expense", id, { archive_id: archiveId, record: auditSnapshot(before) });
    return ok({ success: true, archive_id: archiveId });
  } catch (error) { return apiError(error); }
}
