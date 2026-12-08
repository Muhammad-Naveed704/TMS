import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };
const schema = z.object({
  amount: z.coerce.number().min(0).max(100_000_000),
  note: z.string().trim().max(300).optional().nullable(),
});

/** Sets the cash advance given to the driver for this trip (0 clears it). Records who set it and when. */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.expenses");
    const id = z.uuid().parse((await params).id);
    const input = schema.parse(await request.json());
    const amount = Math.round(input.amount * 100) / 100;
    const before = await db().query("SELECT load_number, status, driver_advance FROM loads WHERE id = $1 AND organization_id = $2", [id, actor.organizationId]);
    if (!before.rowCount) return Response.json({ error: "Load not found" }, { status: 404 });
    if (before.rows[0].status === "cancelled") throw new HttpError("This load is cancelled.");
    const result = await db().query(
      `UPDATE loads SET driver_advance = $3, driver_advance_note = $4, driver_advance_by = $5, driver_advance_at = now(), updated_at = now()
       WHERE id = $1 AND organization_id = $2 RETURNING id, driver_advance, driver_advance_note, driver_advance_at`,
      [id, actor.organizationId, amount, input.note || null, actor.id],
    );
    await audit(actor, "load.driver_advance", "load", id, { load_number: before.rows[0].load_number, from: Number(before.rows[0].driver_advance), to: amount });
    return ok({ ...result.rows[0], driver_advance_by_name: actor.name });
  } catch (error) { return apiError(error); }
}
