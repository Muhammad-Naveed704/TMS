import { ok } from "@/lib/server/api";
import { destroyPlatformSession } from "@/lib/server/platform-auth";

export async function POST() {
  await destroyPlatformSession();
  return ok({ signedOut: true });
}
