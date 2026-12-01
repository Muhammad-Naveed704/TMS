import { toast } from "sonner";
import { tr } from "@/lib/i18n";

type ConfirmOptions = { description?: string; confirmLabel?: string; cancelLabel?: string };

/**
 * In-app replacement for window.confirm: shows a toast with Yes / No buttons
 * and resolves true only when the user clicks the confirm button.
 */
export function confirmToast(title: string, { description, confirmLabel = tr("Yes"), cancelLabel = tr("No") }: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    toast.warning(title, {
      description,
      duration: Infinity,
      action: { label: confirmLabel, onClick: () => done(true) },
      cancel: { label: cancelLabel, onClick: () => done(false) },
      onDismiss: () => done(false),
      onAutoClose: () => done(false),
    });
  });
}

/** confirmToast with English Yes / No, for screens kept in English (Settings). */
export const confirmToastEn = (title: string, options: ConfirmOptions = {}) => confirmToast(title, { confirmLabel: "Yes", cancelLabel: "No", ...options });
