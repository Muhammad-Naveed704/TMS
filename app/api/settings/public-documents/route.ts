import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { publicDocumentsStatus, setPublicDocuments } from "@/lib/server/public-documents";

/** Is "open documents by QR scan" on for this company? */
export async function GET() {
  try {
    const actor = await requirePermission("settings.manage");
    return ok(await publicDocumentsStatus(actor.organizationId));
  } catch (error) { return apiError(error); }
}

const schema = z.object({
  enabled: z.boolean().optional(), renew: z.boolean().optional(),
  kinds: z.object({ bilty: z.boolean(), invoice: z.boolean(), receipt: z.boolean() }).partial().optional(),
}).refine((value) => value.enabled !== undefined || value.renew || value.kinds, { message: "Nothing to change" });

/** Switches public QR links on/off; `renew` makes new links (QR codes printed before stop working). */
export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission("settings.manage");
    const input = schema.parse(await request.json());
    const status = await setPublicDocuments(actor.organizationId, input);
    const action = input.renew ? "settings.public_documents_renewed" : input.enabled === true ? "settings.public_documents_on" : input.enabled === false ? "settings.public_documents_off" : "settings.public_documents_types";
    await audit(actor, action, "organization", actor.organizationId, input.kinds ? { kinds: input.kinds } : {});
    return ok(status);
  } catch (error) { return apiError(error); }
}
