import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requireUser } from "@/lib/server/auth";
import { beginSetup, checkPassword, confirmSetup } from "@/lib/server/two-factor";

const startSchema = z.object({ password: z.string().min(1).max(200) });

/** Step 1: confirm the password, get a new secret (shown as a QR code). Nothing changes until step 2. */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { password } = startSchema.parse(await request.json());
    await checkPassword(user.id, password);
    return ok(await beginSetup(user.id, user.email));
  } catch (error) { return apiError(error); }
}

const confirmSchema = z.object({ code: z.string().trim().min(6).max(10) });

/** Step 2: the first code from the app turns two-step login on and returns the backup codes (shown once). */
export async function PUT(request: Request) {
  try {
    const user = await requireUser();
    const { code } = confirmSchema.parse(await request.json());
    const backupCodes = await confirmSetup(user.id, code);
    await audit(user, "auth.two_factor_enabled", "user", user.id);
    return ok({ backupCodes });
  } catch (error) { return apiError(error); }
}
