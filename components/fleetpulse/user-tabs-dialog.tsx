"use client";

import { useCallback, useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Lock, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";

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

  const load = useCallback(async () => {
    try { setData(await api.get<Payload>(`/api/users/${userId}/modules`)); }
    catch (error) { toast.error("Could not load tabs", { description: error instanceof Error ? error.message : undefined }); onClose(); }
  }, [userId, onClose]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  async function toggle(tab: ModuleRow) {
    if (!data) return;
    setBusyId(tab.id);
    try {
      await api.patch(`/api/users/${userId}/modules`, { permission_id: tab.id, active: !tab.active });
      toast.success(`${tab.name} ${tab.active ? "switched off" : "switched on"}`, { description: data.user.is_self ? "Your menu updates right away." : `Only for ${data.user.name}.` });
      await load();
      if (data.user.is_self) refresh();
    } catch (error) { toast.error("Could not change the tab", { description: error instanceof Error ? error.message : undefined }); }
    finally { setBusyId(null); }
  }

  const groups = Object.entries((data?.modules ?? []).reduce<Record<string, ModuleRow[]>>((acc, m) => { (acc[m.module] ??= []).push(m); return acc; }, {}));
  const onCount = data?.modules.filter((m) => m.active).length ?? 0;

  return <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] bg-white shadow-2xl outline-none">
        <div className="flex items-start justify-between bg-[#0f5448] px-6 py-5 text-white">
          <div>
            <Dialog.Title className="text-lg font-black">{data ? (data.user.is_self ? "My tabs & access" : `Tabs for ${data.user.name}`) : "Tabs"}</Dialog.Title>
            <Dialog.Description className="mt-1 text-xs text-emerald-100/75">{data ? `${onCount} of ${data.modules.length} tabs on · switching a tab off hides it only for ${data.user.is_self ? "you" : "this user"}; their role is not changed.` : "Loading…"}</Dialog.Description>
          </div>
          <Dialog.Close aria-label="Close" className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close>
        </div>
        <div className="space-y-5 p-6">
          {!data ? <p className="flex items-center gap-2 text-sm text-[#789088]"><RefreshCw size={16} className="animate-spin" />Loading tabs…</p>
            : !data.modules.length ? <p className="py-8 text-center text-sm text-[#789088]">This user&apos;s roles don&apos;t give any tabs yet.</p>
            : groups.map(([group, items]) => <fieldset key={group}>
              <legend className="mb-2 text-[11px] font-black uppercase tracking-[.12em] text-[#ef6c3b]">{group}</legend>
              <div className="grid gap-2 sm:grid-cols-2">{items.map((tab) => <div key={tab.id} className={cn("flex items-center gap-3 rounded-[10px] border p-3", tab.active ? "border-[#b8d6ce] bg-[#f1f8f6]" : "border-[#e1eae7]")}>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-black", tab.active ? "text-[#31584f]" : "text-[#9aaba6]")}>{tab.name}</p>
                  {tab.active ? <p className="mt-0.5 truncate text-xs text-[#8aa098]">{tab.description}</p>
                    : <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#a07a2a]">{!tab.can_toggle && <Lock size={11} />}{tab.set_by_user_id === sessionUser?.id ? "Switched off by you" : `Switched off by L${tab.set_by_level}`}{!tab.can_toggle ? " — locked" : ""}</p>}
                </div>
                <button type="button" role="switch" aria-checked={tab.active} aria-label={`Toggle ${tab.name}`} disabled={!tab.can_toggle || busyId === tab.id} onClick={() => toggle(tab)}
                  className={cn("relative h-6 w-11 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50", tab.active ? "border-[#0f5448] bg-[#0f5448]" : "border-[#cbdad5] bg-[#dfe9e6]")}>
                  <span className={cn("absolute top-[3px] size-4 rounded-full bg-white shadow-sm transition-all", tab.active ? "left-[22px]" : "left-[3px]")} />
                </button>
              </div>)}</div>
            </fieldset>)}
          <p className="rounded-xl bg-[#f7faf9] px-3 py-2 text-[11px] text-[#789088]">You can switch tabs for yourself and for people below your level. A tab switched off by a higher level stays locked for everyone below it. To give a new tab, change the user&apos;s role in the Roles section.</p>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
