import { audit, currentUser, destroySession } from "@/lib/server/auth";

export async function POST() {
  const user = await currentUser().catch(() => null);
  if (user) await audit(user, "auth.logout", "user", user.id).catch(() => undefined);
  await destroySession();
  return Response.json({ success: true });
}
