import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

const patchSchema = z.object({
  vehicle_id: z.uuid().optional().nullable(), shipment_id: z.uuid().optional().nullable(), load_id: z.uuid().optional().nullable(),
  category: z.enum(["fuel", "maintenance", "toll", "driver", "insurance", "parking", "other"]).optional(),
  vendor: z.string().trim().max(160).optional().nullable(), amount: z.coerce.number().positive().max(100_000_000).optional(),
  status: z.enum(["paid", "pending", "rejected"]).optional(), liters: z.coerce.number().positive().max(100_000).optional().nullable(),
  incurred_at: z.iso.datetime().optional(), receipt_number: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required");

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id } = await params; const input = patchSchema.parse(await request.json());
    const entries = Object.entries(input); const values = entries.map(([, value]) => value);
    // An emptied vendor falls back to the category name (the new category when this request changes it).
    const categoryIndex = entries.findIndex(([column]) => column === "category");
    const assignments = entries.map(([column], index) => column === "vendor"
      ? `vendor = COALESCE(NULLIF($${index + 1}::text, ''), initcap(${categoryIndex >= 0 ? `$${categoryIndex + 1}::text` : "category"}))`
      : `${column} = $${index + 1}`);
    values.push(id, (await requirePermission("nav.expenses")).organizationId);
    const result = await db().query(`UPDATE trip_expenses SET ${assignments.join(", ")} WHERE id = $${values.length - 1} AND organization_id = $${values.length} RETURNING *`, values);
    return result.rowCount ? ok(result.rows[0]) : Response.json({ error: "Expense not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const result = await db().query("DELETE FROM trip_expenses WHERE id = $1 AND organization_id = $2 RETURNING id", [id, (await requirePermission("nav.expenses")).organizationId]);
    return result.rowCount ? Response.json({ success: true }) : Response.json({ error: "Expense not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}
