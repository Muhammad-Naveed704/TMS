import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { freeDrivers, freeTrucks } from "@/lib/server/availability";

export async function GET() {
  try {
    const orgId = (await requirePermission("nav.shipments")).organizationId;
    const [trucks, drivers] = await Promise.all([freeTrucks(orgId), freeDrivers(orgId)]);
    return ok({ trucks, drivers });
  } catch (error) {
    return apiError(error);
  }
}
