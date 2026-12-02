import { apiError, HttpError, ok } from "@/lib/server/api";
import { ARCHIVE, archiveEntityOf, isArchiveEntity, restoreRecord } from "@/lib/server/archive";
import { audit, requireUser } from "@/lib/server/auth";
import { AuthError } from "@/lib/server/auth-errors";

/** Put an archived record back. Archive managers can restore anything; others only records from pages they can use (the "Undo" after a delete). */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const entity = await archiveEntityOf(user.organizationId, id);
    if (!entity || !isArchiveEntity(entity)) throw new HttpError("This record is no longer in the archive", 404);
    if (!user.permissions.includes("archive.manage") && !user.permissions.includes(ARCHIVE[entity].permission)) {
      throw new AuthError("You do not have permission to perform this action", 403);
    }
    const restored = await restoreRecord(user.organizationId, id);
    await audit(user, `${restored.entity_type}.restored`, restored.entity_type, restored.entity_id, { label: restored.label, archive_id: id });
    return ok({ success: true, ...restored });
  } catch (error) { return apiError(error); }
}
