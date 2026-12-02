import { apiError, ok } from "@/lib/server/api";
import { purgeArchived } from "@/lib/server/archive";
import { audit, requirePermission } from "@/lib/server/auth";

/** Delete an archived record forever. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePermission("archive.manage");
    const { id } = await params;
    const removed = await purgeArchived(user.organizationId, id);
    await audit(user, `${removed.entity_type}.deleted_forever`, removed.entity_type, removed.entity_id, { label: removed.label, archive_id: id });
    return ok({ success: true });
  } catch (error) { return apiError(error); }
}
