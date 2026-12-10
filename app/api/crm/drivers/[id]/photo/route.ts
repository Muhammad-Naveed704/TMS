import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

type Context = { params: Promise<{ id: string }> };

const MAX_BYTES = 2 * 1024 * 1024;

/** Reads the real image type from the first bytes (never trust the Content-Type header alone). */
function sniff(bytes: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length > 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

async function driverExists(organizationId: string, id: string) {
  const found = await db().query("SELECT 1 FROM drivers WHERE id = $1 AND organization_id = $2", [id, organizationId]);
  return Boolean(found.rowCount);
}

/** The driver's photo (for the ID card and lists). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.drivers");
    const id = z.uuid().parse((await params).id);
    const result = await db().query<{ mime_type: string; file_data: Buffer }>(
      "SELECT mime_type, file_data FROM driver_photos WHERE driver_id = $1 AND organization_id = $2",
      [id, actor.organizationId],
    );
    const photo = result.rows[0];
    if (!photo) return Response.json({ error: "No photo" }, { status: 404 });
    return new Response(new Uint8Array(photo.file_data), {
      headers: {
        "Content-Type": photo.mime_type,
        "Content-Length": String(photo.file_data.length),
        "Content-Disposition": "inline",
        // The URL carries ?v=<updated time>, so a changed photo gets a new URL.
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) { return apiError(error); }
}

/** Uploads or replaces the photo. Body: the raw JPEG / PNG / WebP bytes. */
export async function PUT(request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.drivers");
    const id = z.uuid().parse((await params).id);
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ error: "The photo must be smaller than 2 MB" }, { status: 413 });
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES) return Response.json({ error: "The photo must be smaller than 2 MB" }, { status: 413 });
    const mime = sniff(bytes);
    if (!mime || bytes.length < 100) return Response.json({ error: "Upload a JPG, PNG or WebP photo" }, { status: 415 });
    if (!(await driverExists(actor.organizationId, id))) return Response.json({ error: "Driver not found" }, { status: 404 });
    const saved = await db().query<{ updated_at: string }>(
      `INSERT INTO driver_photos (driver_id, organization_id, mime_type, file_data, updated_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (driver_id) DO UPDATE SET mime_type = EXCLUDED.mime_type, file_data = EXCLUDED.file_data, updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING floor(extract(epoch FROM updated_at))::bigint::text AS updated_at`,
      [id, actor.organizationId, mime, bytes, actor.id],
    );
    await audit(actor, "driver.photo_updated", "driver", id, { bytes: bytes.length, mime_type: mime });
    return ok({ photo_version: saved.rows[0].updated_at });
  } catch (error) { return apiError(error); }
}

/** Removes the photo; the card falls back to initials. */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const actor = await requirePermission("nav.drivers");
    const id = z.uuid().parse((await params).id);
    const removed = await db().query("DELETE FROM driver_photos WHERE driver_id = $1 AND organization_id = $2", [id, actor.organizationId]);
    if (removed.rowCount) await audit(actor, "driver.photo_removed", "driver", id);
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
