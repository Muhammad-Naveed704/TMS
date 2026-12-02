import { toast } from "sonner";
import { archiveApi } from "@/lib/api-client";
import { tr } from "@/lib/i18n";

/** "Moved to archive" message with an Undo button that restores the record. */
export function archivedToast(message: string, archiveId: string | undefined, onRestored: () => void) {
  toast.success(message, {
    description: tr("You can restore it from the archive for 30 days."),
    duration: 8000,
    action: archiveId ? {
      label: tr("Undo"),
      onClick: async () => {
        try { await archiveApi.restore(archiveId); toast.success(tr("Restored")); onRestored(); }
        catch (error) { toast.error(error instanceof Error ? error.message : tr("Restore failed")); }
      },
    } : undefined,
  });
}
