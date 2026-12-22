"use client";

import { useRouter } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, KeyRound, LogOut, Settings, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth, type SessionUser } from "@/components/auth/auth-provider";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";

const LEVELS: Record<number, string> = { 0: "Super Admin", 1: "Top management", 2: "Middle management", 3: "Lower management", 4: "Staff / workers" };
const initials = (name: string) => name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();
const levelText = (level: number, t: (text: string, vars?: Record<string, string | number>) => string) => (level > 4 ? t("No role assigned") : t("Level {level} · {name}", { level, name: t(LEVELS[level]) }));
const item = "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-(--fp-tx-31584f) outline-none data-[highlighted]:bg-(--fp-bg-f2f7f5)";

/** Avatar button in the topbar: identity, level, profile page, password, settings and sign out. */
export function ProfileMenu({ user }: { user: SessionUser }) {
  const router = useRouter();
  const { logout } = useAuth();
  const t = useT();

  async function signOut() {
    await logout();
    toast.success(tr("Signed out"));
    router.replace("/login");
  }

  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger asChild>
      <button aria-label={t("Open profile menu")} className="flex items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-1.5 transition hover:bg-(--fp-bg-f7faf9) lg:pe-3">
        <span className="grid size-8 place-items-center rounded-lg bg-(--fp-bg-0f5448) text-[11px] font-semibold text-white">{initials(user.name)}</span>
        <span className="hidden text-start lg:block"><span className="block max-w-32 truncate text-xs font-semibold text-(--fp-tx-153d34)">{user.name}</span><span className="block max-w-32 truncate text-[10px] text-(--fp-tx-789088)">{user.roles[0]?.name ? t(user.roles[0].name) : user.jobTitle ?? t("Team member")}</span></span>
        <ChevronDown size={14} className="hidden text-(--fp-tx-789088) lg:block" />
      </button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content align="end" sideOffset={10} collisionPadding={16} className="z-50 w-[290px] overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-1.5 shadow-2xl outline-none">
        <div className="flex items-center gap-3 rounded-xl bg-(--fp-bg-f7faf9) p-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--fp-bg-0f5448) text-sm font-semibold text-white">{initials(user.name)}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-(--fp-tx-153d34)">{user.name}</p>
            <p className="truncate text-xs text-(--fp-tx-789088)">{user.email}</p>
          </div>
        </div>
        <div className="space-y-1.5 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-(--fp-tx-0f5448)"><ShieldCheck size={14} />{levelText(user.level, t)}</p>
          {user.roles.length > 0 && <div className="flex flex-wrap gap-1">{user.roles.map((r) => <span key={r.id} className="rounded-full bg-(--fp-bg-e9f5f1) text-(--fp-tx-0f5448) px-2 py-0.5 text-[10px] font-semibold">{t(r.name)}</span>)}</div>}
        </div>
        <DropdownMenu.Separator className="my-1 h-px bg-(--fp-bg-edf2ef)" />
        <DropdownMenu.Item className={item} onSelect={() => router.push(`/settings?tab=profiles&user=${user.id}`)}><UserRound size={16} />{t("My profile")}</DropdownMenu.Item>
        <DropdownMenu.Item className={item} onSelect={() => router.push("/settings?tab=security")}><KeyRound size={16} />{t("Change password")}</DropdownMenu.Item>
        <DropdownMenu.Item className={item} onSelect={() => router.push("/settings")}><Settings size={16} />{t("Settings")}</DropdownMenu.Item>
        <DropdownMenu.Separator className="my-1 h-px bg-(--fp-bg-edf2ef)" />
        <DropdownMenu.Item className={`${item} text-rose-600 data-[highlighted]:bg-rose-50`} onSelect={signOut}><LogOut size={16} />{t("Sign out")}</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
