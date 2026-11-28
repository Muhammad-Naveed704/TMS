import { ok } from "@/lib/server/api";
import { currentPlatformAdmin } from "@/lib/server/platform-auth";

export async function GET() {
  const admin = await currentPlatformAdmin();
  return admin ? ok(admin) : Response.json({ error: "Platform sign-in required" }, { status: 401 });
}
