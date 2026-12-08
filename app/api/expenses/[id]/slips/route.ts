import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ id: string }> };
const MAX_SLIP_BYTES = 5 * 1024 * 1024;
const MAX_SLIPS = 10;
const allowed = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/** Slips (photos / PDFs) of one expense, without the file bytes. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.expenses");
    const id = z.uuid().parse((await params).id);
    const result = await db().query(
      `SELECT s.id, s.file_name, s.mime_type, s.file_size, s.uploaded_at, COALESCE(u.name, 'Former user') AS uploaded_by_name
       FROM trip_expense_slips s LEFT JOIN users u ON u.id = s.uploaded_by
       WHERE s.expense_id = $1 AND s.organization_id = $2 ORDER BY s.uploaded_at`,
      [id, actor.organizationId],
    );
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}

/** Upload one slip as multipart form field "file" (JPG, PNG, WEBP or PDF, up to 5 MB). */
export async function POST(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.expenses");
    const id = z.uuid().parse((await params).id);
    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") throw new HttpError("Choose a slip photo or PDF", 422);
    if (!file.size) throw new HttpError("The file is empty", 422);
    if (file.size > MAX_SLIP_BYTES) throw new HttpError("A slip can be up to 5 MB", 422);
    if (!allowed.has(file.type)) throw new HttpError("Upload a JPG, PNG, WEBP photo or a PDF", 422);
    const expense = await db().query(
      "SELECT e.id, e.expense_number, (SELECT COUNT(*)::int FROM trip_expense_slips s WHERE s.expense_id = e.id) AS slips FROM trip_expenses e WHERE e.id = $1 AND e.organization_id = $2",
      [id, actor.organizationId],
    );
    if (!expense.rowCount) return Response.json({ error: "Expense not found" }, { status: 404 });
    if (expense.rows[0].slips >= MAX_SLIPS) throw new HttpError(`An expense can have up to ${MAX_SLIPS} slips`, 422);
    const name = file.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180) || "slip";
    const result = await db().query(
      `INSERT INTO trip_expense_slips (organization_id, expense_id, file_name, mime_type, file_size, file_data, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, file_name, mime_type, file_size, uploaded_at`,
      [actor.organizationId, id, name, file.type, file.size, Buffer.from(await file.arrayBuffer()), actor.id],
    );
    await db().query("UPDATE trip_expenses SET updated_by = $2, updated_at = now() WHERE id = $1", [id, actor.id]);
    await audit(actor, "expense.slip_uploaded", "expense", id, { slip_id: result.rows[0].id, file_name: name, expense_number: expense.rows[0].expense_number });
    return created({ ...result.rows[0], uploaded_by_name: actor.name });
  } catch (error) { return apiError(error); }
}
