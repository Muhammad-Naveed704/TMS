import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string; slipId: string }> };

/** Shows one slip in the browser (inline, so photos work in <img>); add ?download=1 to save it. */
export async function GET(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.expenses");
    const p = await params;
    const id = z.uuid().parse(p.id); const slipId = z.uuid().parse(p.slipId);
    const result = await db().query<{ file_name: string; mime_type: string; file_data: Buffer }>(
      "SELECT file_name, mime_type, file_data FROM trip_expense_slips WHERE id = $1 AND expense_id = $2 AND organization_id = $3",
      [slipId, id, actor.organizationId],
    );
    const slip = result.rows[0];
    if (!slip) return Response.json({ error: "Slip not found" }, { status: 404 });
    const download = new URL(request.url).searchParams.get("download") === "1";
    return new Response(new Uint8Array(slip.file_data), {
      headers: {
        "Content-Type": slip.mime_type,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(slip.file_name)}`,
        "Content-Length": String(slip.file_data.length),
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        // Only JPG / PNG / WEBP / PDF are accepted (no SVG/HTML). Images also get a locked-down policy;
        // PDFs are left to the browser's own sandboxed viewer (a CSP sandbox would block it).
        ...(slip.mime_type.startsWith("image/") ? { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
      },
    });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.expenses");
    const p = await params;
    const id = z.uuid().parse(p.id); const slipId = z.uuid().parse(p.slipId);
    const result = await db().query(
      "DELETE FROM trip_expense_slips WHERE id = $1 AND expense_id = $2 AND organization_id = $3 RETURNING file_name",
      [slipId, id, actor.organizationId],
    );
    if (!result.rowCount) return Response.json({ error: "Slip not found" }, { status: 404 });
    await db().query("UPDATE trip_expenses SET updated_by = $2, updated_at = now() WHERE id = $1", [id, actor.id]);
    await audit(actor, "expense.slip_removed", "expense", id, { slip_id: slipId, file_name: result.rows[0].file_name });
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
