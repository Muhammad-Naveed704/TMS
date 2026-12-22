import { toast } from "sonner";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { tr } from "@/lib/i18n";

type ConfirmOptions = {
  description?: string; confirmLabel?: string; cancelLabel?: string;
  /** red confirm button, for delete / cancel actions that cannot be undone */
  danger?: boolean;
};

/**
 * In-app replacement for window.confirm: a card with Yes / No buttons that slides in from the side.
 * Resolves true only when the user clicks the confirm button.
 */
export function confirmToast(title: string, { description, confirmLabel = tr("Yes"), cancelLabel = tr("No"), danger = false }: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const Icon = danger ? Trash2 : AlertTriangle;
    toast.custom((id) => {
      const close = (value: boolean) => { done(value); toast.dismiss(id); };
      return (
        <div role="alertdialog" aria-label={title} className="w-[min(340px,calc(100vw-32px))] rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-3 text-start shadow-[0_12px_32px_rgba(16,45,39,.16)]">
          <div className="flex gap-2.5">
            <span className={danger ? "grid size-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600" : "grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600"}>
              <Icon size={16} strokeWidth={2.3} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-black leading-5 text-(--fp-tx-102d27)">{title}</p>
              {description && <p className="mt-0.5 text-xs leading-[1.45] text-(--fp-tx-5f7a72)">{description}</p>}
            </div>
            <button type="button" onClick={() => close(false)} aria-label={tr("Close")} className="-me-1 -mt-1 grid size-6 shrink-0 place-items-center rounded-md text-(--fp-tx-89a099) transition-colors hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-45665d)">
              <X size={14} />
            </button>
          </div>
          <div className="mt-2.5 flex justify-end gap-1.5">
            <button type="button" onClick={() => close(false)} className="inline-flex h-8 items-center rounded-lg border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-bold text-(--fp-tx-45665d) transition-colors hover:bg-(--fp-bg-f2f7f5)">
              {cancelLabel}
            </button>
            <button type="button" autoFocus onClick={() => close(true)} className={danger
              ? "inline-flex h-8 items-center rounded-lg bg-rose-solid px-3 text-xs font-extrabold text-white transition-colors hover:bg-rose-solid-strong"
              : "inline-flex h-8 items-center rounded-lg bg-(--fp-bg-0f5448) px-3 text-xs font-extrabold text-white transition-colors hover:bg-(--fp-bg-0b4239)"}>
              {confirmLabel}
            </button>
          </div>
        </div>
      );
    }, {
      duration: Infinity,
      unstyled: true,
      onDismiss: () => done(false),
      onAutoClose: () => done(false),
    });
  });
}

/** confirmToast with English Yes / No, for screens kept in English (Settings). */
export const confirmToastEn = (title: string, options: ConfirmOptions = {}) => confirmToast(title, { confirmLabel: "Yes", cancelLabel: "No", ...options });
