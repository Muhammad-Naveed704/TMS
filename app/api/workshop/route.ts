import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { commandSchema, indexQuery, listWorkshop, runWorkshopCommand, serviceVehicles, workshopDetail } from "@/lib/server/workshop";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("nav.maintenance");
    const params = new URL(request.url).searchParams;
    if (params.has("id")) return ok(await workshopDetail(actor, z.uuid().parse(params.get("id"))));
    if (params.get("view") === "service") return ok(await serviceVehicles(actor));
    return ok(await listWorkshop(actor, indexQuery.parse(Object.fromEntries(params))));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("nav.maintenance");
    return ok(await runWorkshopCommand(actor, commandSchema.parse(await request.json())));
  } catch (error) {
    return apiError(error);
  }
}
