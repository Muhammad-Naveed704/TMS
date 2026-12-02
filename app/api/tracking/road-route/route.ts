import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";

const position = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);
const input = z.object({ stops: z.array(position).min(2).max(25) });
const output = z.object({
  code: z.literal("Ok"),
  routes: z.array(z.object({
    distance: z.number().nonnegative(),
    duration: z.number().nonnegative(),
    geometry: z.object({
      type: z.literal("LineString"),
      coordinates: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(2),
    }),
  })).min(1),
});

export async function POST(request: Request) {
  try {
    await requirePermission("nav.tracking");
    const { stops } = input.parse(await request.json());
    const provider = process.env.OSRM_BASE_URL?.replace(/\/+$/, "");
    if (!provider) return ok({ status: "unconfigured" });

    const profile = encodeURIComponent(process.env.OSRM_PROFILE || "driving");
    const coordinates = stops.map(([lat, lng]) => `${lng},${lat}`).join(";");
    try {
      const response = await fetch(
        `${provider}/route/v1/${profile}/${coordinates}?overview=full&geometries=geojson&steps=false&generate_hints=false`,
        { signal: AbortSignal.timeout(6500), cache: "no-store", redirect: "error" },
      );
      if (!response.ok) return ok({ status: "unavailable" });
      const result = output.safeParse(await response.json());
      if (!result.success) return ok({ status: "unavailable" });

      const route = result.data.routes[0];
      return ok({
        status: "ready",
        points: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        distanceKm: route.distance / 1000,
        durationMinutes: route.duration / 60,
      });
    } catch {
      return ok({ status: "unavailable" });
    }
  } catch (error) {
    return apiError(error);
  }
}
