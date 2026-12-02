import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { audit, requireUser } from "@/lib/server/auth";
import { checkPassword, disableTwoFactor, requireCurrentCode, twoFactorStatus } from "@/lib/server/two-factor";

/** Two-step login status of the signed-in user. */
export async function GET() {
  try {
    const user = await requireUser();
    return ok({ ...(await twoFactorStatus(user.id)), requiredForMe: user.level === 1 && !user.isOwner });
  } catch (error) { return apiError(error); }
}

const offSchema = z.object({ password: z.string().min(1).max(200), code: z.string().trim().min(6).max(20) });

/** Turn it off: needs the password and a current code (or a backup code). */
export async function DELETE(request: Request) {
  try {
    const user = await requireUser();
    const input = offSchema.parse(await request.json());
    const status = await twoFactorStatus(user.id);
    if (!status.enabled) throw new HttpError("Two-step login is already off");
    if (status.companyRequiresForAdmins && user.level === 1 && !user.isOwner) throw new HttpError("Your company requires two-step login for company admins. It cannot be turned off.");
    await checkPassword(user.id, input.password);
    await requireCurrentCode(user.id, input.code);
    await disableTwoFactor(user.id);
    await audit(user, "auth.two_factor_disabled", "user", user.id);
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
