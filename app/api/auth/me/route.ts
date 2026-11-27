import { ok } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";

export async function GET() {
  const user = await currentUser();
  return user ? ok(user) : Response.json({ error: "Authentication required" }, { status: 401 });
}
