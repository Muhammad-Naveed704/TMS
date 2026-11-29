import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, currentUser, requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

export async function GET() {
  const user = await currentUser();
  return user ? ok(user) : Response.json({ error: "Authentication required" }, { status: 401 });
}

/** Any signed-in user may update their own name, phone and job title (not roles, status or email). */
const profileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  job_title: z.string().trim().max(100).optional().nullable(),
}).refine((value) => Object.keys(value).length > 0, "Nothing to update");

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const input = profileSchema.parse(await request.json());
    const entries = Object.entries(input).filter(([, v]) => v !== undefined);
    await db().query(`UPDATE users SET ${entries.map(([k], i) => `${k} = $${i + 1}`).join(", ")} WHERE id = $${entries.length + 1}`, [...entries.map(([, v]) => (v === "" ? null : v)), user.id]);
    await audit(user, "profile.updated", "user", user.id, { fields: entries.map(([k]) => k) });
    return ok(await currentUser());
  } catch (error) { return apiError(error); }
}
