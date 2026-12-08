import { apiError, HttpError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { traccarConfigured, traccarDeviceHost } from "@/lib/server/traccar";
import { z } from "zod";

export async function GET() {
  try {
    const actor = await requirePermission("nav.fleet");
    const models = await db().query("SELECT brand, model, protocol, port, source_url, custom FROM gps_tracker_models WHERE enabled AND (organization_id IS NULL OR organization_id = $1) ORDER BY brand, model", [actor.organizationId]);
    return ok({ models: models.rows, configured: traccarConfigured(), host: traccarConfigured() ? traccarDeviceHost() : null });
  } catch (error) { return apiError(error); }
}

const newModel = z.object({ brand: z.string().trim().min(2).max(80), model: z.string().trim().min(2).max(100), protocol: z.string().trim().regex(/^[a-z0-9_]{2,40}$/), port: z.number().int().min(1).max(65535), source_url: z.url().startsWith("https://") });
export async function POST(request: Request) {
  try {
    const actor = await requirePermission("nav.fleet");
    if (actor.level > 1) return Response.json({ error: "Only administrators can add tracker models" }, { status: 403 });
    const input = newModel.parse(await request.json());
    const existing = await db().query("SELECT 1 FROM gps_tracker_models WHERE brand = $1 AND model = $2 AND (organization_id IS NULL OR organization_id = $3)", [input.brand, input.model, actor.organizationId]);
    if (existing.rowCount) throw new HttpError("This brand and model are already in your catalog", 409);
    const result = await db().query("INSERT INTO gps_tracker_models (organization_id, brand, model, protocol, port, source_url, custom) VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING *", [actor.organizationId, input.brand, input.model, input.protocol, input.port, input.source_url]);
    return ok(result.rows[0]);
  } catch (error) { return apiError(error); }
}
