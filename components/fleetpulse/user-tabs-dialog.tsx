"use client";

import { useCallback, useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Lock, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";
import { english } from "@/lib/i18n";

type ModuleRow = { id: string; code: string; name: string; description: string | null; module: string; active: boolean; set_by_level: number | null; set_by_user_id: string | null; can_toggle: boolean };
type Payload = { user: { id: string; name: string; level: number; is_self: boolean }; modules: ModuleRow[] };

/**
 * Team & roles → Tabs: switch the tabs a user gets from their roles on/off for that user only.
 * Rules (enforced by the API): yourself or people below you; tabs switched off by a higher level stay locked.
 */
export function UserTabsDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { user: sessionUser, refresh } = useAuth();
  const [data, setData] = useState<Payload | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const t = english; // Settings stays in English

  const load = useCallback(async () => {
    try { setData(await api.get<Payload>(`/api/users/${userId}/modules`)); }
    catch (error) { toast.error(english("Could not load pages"), { description: error instanceof Error ? error.message : undefined }); onClose(); }
  }, [userId, onClose]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  async function toggle(tab: ModuleRow) {
    if (!data) return;
    setBusyId(tab.id);
    try {
      await api.patch(`/api/users/${userId}/modules`, { permission_id: tab.id, active: !tab.active });
      toast.success(t(tab.active ? "{name} turned off" : "{name} turned on", { name: t(tab.name) }), { description: data.user.is_self ? t("Your menu updates right away.") : t("Only for {name}.", { name: data.user.name }) });
      await load();
      if (data.user.is_self) refresh();
    } catch (error) { toast.error(t("Could not change the page"), { description: error instanceof Error ? error.message : undefined }); }
    finally { setBusyId(null); }
  }

  const groups = Object.entries((data?.modules ?? []).reduce<Record<string, ModuleRow[]>>((acc, m) => { (acc[m.module] ??= []).push(m); return acc; }, {}));
  const onCount = data?.modules.filter((m) => m.active).length ?? 0;

  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/55 backdrop-blur-sm" />
      <Dialog.Content dir="ltr" lang="en" className="leading-normal fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-surface shadow-2xl outline-none">
        <div className="flex items-start justify-between bg-(--fp-bg-0f5448) px-6 py-5 text-white">
          <div>
            <Dialog.Title className="text-lg font-semibold">{data ? (data.user.is_self ? t("My pages & access") : t("Pages for {name}", { name: data.user.name })) : t("Pages")}</Dialog.Title>
            <Dialog.Description className="mt-1 text-xs text-fixed-emerald-100/75">{data ? t(data.user.is_self ? "{on} of {total} pages on · turning a page off hides it only for you; their role is not changed." : "{on} of {total} pages on · turning a page off hides it only for this user; their role is not changed.", { on: onCount, total: data.modules.length }) : t("Loading…")}</Dialog.Description>
          </div>
          <Dialog.Close aria-label={t("Close")} className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close>
        </div>
        <div className="space-y-5 p-6">
          {!data ? <p className="flex items-center gap-2 text-sm text-(--fp-tx-789088)"><RefreshCw size={16} className="animate-spin" />{t("Loading pages…")}</p>
            : !data.modules.length ? <p className="py-8 text-center text-sm text-(--fp-tx-789088)">{t("This user's roles don't give any pages yet.")}</p>
            : groups.map(([group, items]) => <fieldset key={group}>
              <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[.12em] text-(--fp-tx-5f7e75)">{t(group)}</legend>
              <div className="grid gap-2 sm:grid-cols-2">{items.map((tab) => <div key={tab.id} className={cn("flex items-center gap-3 rounded-[10px] border p-3", tab.active ? "border-(--fp-ln-b8d6ce) bg-(--fp-bg-f1f8f6)" : "border-(--fp-ln-e1eae7)")}>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-semibold", tab.active ? "text-(--fp-tx-31584f)" : "text-(--fp-tx-9aaba6)")}>{t(tab.name)}</p>
                  {tab.active ? <p className="mt-0.5 truncate text-xs text-(--fp-tx-8aa098)">{tab.description && t(tab.description)}</p>
                    : <p className="mt-0.5 flex items-center gap-1 text-[11px] text-(--fp-tx-a07a2a)">{!tab.can_toggle && <Lock size={11} />}{tab.set_by_user_id === sessionUser?.id ? t("Turned off by you") : t("Turned off by L{level}", { level: tab.set_by_level })}{!tab.can_toggle ? ` ${t("— locked")}` : ""}</p>}
                </div>
                <button type="button" role="switch" aria-checked={tab.active} aria-label={t("Toggle {name}", { name: t(tab.name) })} disabled={!tab.can_toggle || busyId === tab.id} onClick={() => toggle(tab)}
                  className={cn("relative h-6 w-11 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50", tab.active ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448)" : "border-(--fp-ln-cbdad5) bg-(--fp-bg-dfe9e6)")}>
                  <span className={cn("absolute top-[3px] size-4 rounded-full bg-surface shadow-sm transition-all", tab.active ? "start-[22px]" : "start-[3px]")} />
                </button>
              </div>)}</div>
            </fieldset>)}
          <p className="rounded-xl bg-(--fp-bg-f7faf9) px-3 py-2 text-[11px] text-(--fp-tx-789088)">{t("You can turn pages on or off for yourself and for people below your level. A page turned off by a higher level stays locked for everyone below it. To give a new page, change the user's role, or open \"Advanced access settings\" under Team & roles.")}</p>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
