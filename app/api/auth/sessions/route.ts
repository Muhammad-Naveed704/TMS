import { apiError, ok } from "@/lib/server/api";
import { currentSessionHash, requireUser } from "@/lib/server/auth";
import { listSessions } from "@/lib/server/sessions";

/** My signed-in devices; with ?scope=company (users.manage) every signed-in device in the company. */
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const company = new URL(request.url).searchParams.get("scope") === "company" && user.permissions.includes("users.manage");
    return ok(await listSessions(user.organizationId, await currentSessionHash(), company ? undefined : user.id, user.level === 0));
  } catch (error) { return apiError(error); }
}
