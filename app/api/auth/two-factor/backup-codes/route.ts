import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, requireUser } from "@/lib/server/auth";
import { checkPassword, newCodesFor, twoFactorStatus } from "@/lib/server/two-factor";

const schema = z.object({ password: z.string().min(1).max(200) });

/** New set of 10 backup codes; the old ones stop working. */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { password } = schema.parse(await request.json());
    if (!(await twoFactorStatus(user.id)).enabled) throw new HttpError("Turn on two-step login first");
    await checkPassword(user.id, password);
    const backupCodes = await newCodesFor(user.id);
    await audit(user, "auth.backup_codes_renewed", "user", user.id);
    return ok({ backupCodes });
  } catch (error) { return apiError(error); }
}
