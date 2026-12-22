"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock3, Lock, Mail, Phone, RefreshCw, Search, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/auth/auth-provider";
import { FloatingInput } from "@/components/ui/floating-input";
import { Badge } from "@/components/ui/primitives";
import { Pagination, paginate } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { label as statusLabel } from "@/lib/labels";
import { english, type Vars } from "@/lib/i18n";

type Profile = {
  id: string; name: string; email: string; phone: string | null; job_title: string | null; status: "active" | "invited" | "suspended";
  last_login_at: string | null; created_at: string; roles: { id: string; name: string; color: string; level: number }[]; level: number;
  is_self: boolean; manageable: boolean; editable: boolean;
};
type ProfileDetail = Profile & { level_name: string; activity: { id: string; action: string; entity_type: string; created_at: string }[] | null };

const LEVELS: Record<number, string> = { 0: "Super Admin", 1: "Top management", 2: "Middle management", 3: "Lower management", 4: "Staff / workers" };
type Translate = (text: string, vars?: Vars) => string;
const levelLabel = (level: number, t: Translate) => (level > 4 ? t("No role") : `L${level} · ${t(LEVELS[level])}`);
const initials = (name: string) => name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
const when = (value: string | null, never = "Never") => (value ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : never);
const actionText = (action: string) => action.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/**
 * Settings → Profiles. Everyone can see the directory; editing follows the hierarchy:
 * your own profile always, and profiles below your level when you can manage users.
 */
export function ProfilesPanel({ initialUserId }: { initialUserId?: string | null }) {
  const { user: sessionUser, refresh } = useAuth();
  const t = english; // Settings stays in English
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(initialUserId ?? sessionUser?.id ?? null);
  const [detail, setDetail] = useState<ProfileDetail | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", job_title: "" });
  const [saving, setSaving] = useState(false);
  // Follow ?user= changes (e.g. clicking "My profile" while this tab is open) without remounting.
  const [prevInitial, setPrevInitial] = useState(initialUserId);
  if (initialUserId !== prevInitial) {
    setPrevInitial(initialUserId);
    if (initialUserId && initialUserId !== selectedId) setSelectedId(initialUserId);
  }

  const loadList = useCallback(async () => {
    try { setProfiles(await api.get<Profile[]>("/api/profiles")); } catch (error) { toast.error(error instanceof Error ? error.message : english("Could not load profiles")); }
  }, []);
  const loadDetail = useCallback(async (id: string) => {
    try {
      const data = await api.get<ProfileDetail>(`/api/profiles/${id}`);
      setDetail(data);
      setForm({ name: data.name, email: data.email, phone: data.phone ?? "", job_title: data.job_title ?? "" });
    } catch (error) { toast.error(error instanceof Error ? error.message : english("Could not load profile")); }
  }, []);
  useEffect(() => { const t = setTimeout(loadList, 0); return () => clearTimeout(t); }, [loadList]);
  useEffect(() => { if (!selectedId) return; const t = setTimeout(() => loadDetail(selectedId), 0); return () => clearTimeout(t); }, [selectedId, loadDetail]);

  function select(id: string) {
    setSelectedId(id);
    // keep the URL shareable without remounting Settings
    try { window.history.replaceState(null, "", `/settings?tab=profiles&user=${id}`); } catch { /* ignore */ }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles.filter((p) => !q || [p.name, p.email, p.job_title, ...p.roles.map((r) => r.name)].some((v) => v?.toLowerCase().includes(q)));
  }, [profiles, query]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      const payload: Record<string, string | null> = { name: form.name, phone: form.phone || null, job_title: form.job_title || null };
      if (detail.manageable) payload.email = form.email;
      await api.patch(`/api/profiles/${detail.id}`, payload);
      toast.success(detail.is_self ? t("Your profile was updated") : t("{name}'s profile was updated", { name: form.name }));
      await Promise.all([loadDetail(detail.id), loadList()]);
      if (detail.is_self) refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not save profile")); }
    finally { setSaving(false); }
  }

  return <div dir="ltr" lang="en" className="leading-normal overflow-hidden rounded-[18px] border border-(--fp-ln-dce8e3) bg-surface">
    <div className="border-b border-(--fp-ln-e8f0ed) px-5 py-4">
      <h3 className="font-semibold text-(--fp-tx-153d34)">{t("User profiles")}</h3>
      <p className="mt-1 text-xs text-(--fp-tx-789088)">{t("Everyone in your company. You can edit your own profile, and profiles below your level ({level}).", { level: levelLabel(sessionUser?.level ?? 5, t) })}</p>
    </div>
    <div className="grid min-h-[560px] lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="flex flex-col border-b border-(--fp-ln-e8f0ed) lg:border-b-0 lg:border-e">
        <div className="p-3"><label className="relative block"><Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-(--fp-tx-8ba099)" /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={t("Search name, email, role…")} className="h-10 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f7faf9) ps-9 pe-3 text-sm outline-none placeholder:text-(--fp-tx-a9bbb5) focus:border-(--fp-ln-66a595)" /></label></div>
        <div className="flex-1 px-2">
          {paginate(filtered, page, 10).map((p) => <button key={p.id} onClick={() => select(p.id)} className={cn("mb-1 flex w-full items-center gap-3 rounded-[10px] p-2.5 text-start transition", selectedId === p.id ? "bg-(--fp-bg-edf7f4)" : "hover:bg-(--fp-bg-f7faf9)")}>
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-(--fp-bg-e9f5f1) text-xs font-semibold text-(--fp-tx-0f5448)">{initials(p.name)}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5"><span className="truncate text-sm font-semibold text-(--fp-tx-31584f)">{p.name}</span>{p.is_self && <span className="rounded bg-(--fp-bg-0f5448) px-1 text-[9px] font-semibold text-white">{t("YOU")}</span>}{!p.editable && <Lock size={11} className="shrink-0 text-(--fp-tx-9aaba6)" />}</span>
              <span className="block truncate text-[11px] text-(--fp-tx-8aa098)">{levelLabel(p.level, t)} · {p.roles[0] ? t(p.roles[0].name) : t("No role")}</span>
            </span>
          </button>)}
          {!filtered.length && <p className="p-6 text-center text-xs text-(--fp-tx-789088)">{t("No users match.")}</p>}
        </div>
        {filtered.length > 10 && <Pagination page={page} pageSize={10} total={filtered.length} onPageChange={setPage} />}
      </aside>

      <section className="p-5">
        {!detail ? <div className="grid h-full place-items-center text-sm text-(--fp-tx-789088)"><span className="flex items-center gap-2"><RefreshCw size={16} className="animate-spin" />{t("Loading profile…")}</span></div> : <div className="space-y-5">
          <div className="flex flex-wrap items-start gap-4 rounded-2xl bg-gradient-to-r from-(--fp-bg-f1f8f6) to-surface p-5">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-(--fp-bg-0f5448) text-xl font-bold text-white">{initials(detail.name)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><h4 className="text-xl font-bold tracking-tight text-(--fp-tx-153d34)">{detail.name}</h4>{detail.is_self && <Badge tone="info">{t("You")}</Badge>}<Badge tone={detail.status === "active" ? "success" : detail.status === "suspended" ? "danger" : "warning"}>{t(statusLabel("user", detail.status))}</Badge></div>
              <p className="mt-0.5 text-sm text-(--fp-tx-5d7a72)">{detail.job_title ?? t("Team member")}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold text-(--fp-tx-0f5448) shadow-sm"><ShieldCheck size={12} />{levelLabel(detail.level, t)}</span>{detail.roles.map((r) => <span key={r.id} className="rounded-full bg-(--fp-bg-e9f5f1) text-(--fp-tx-0f5448) px-2.5 py-1 text-[11px] font-semibold">{t(r.name)}</span>)}</div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[{ icon: Mail, label: "Email", value: detail.email }, { icon: Phone, label: "Phone", value: detail.phone ?? "—" }, { icon: UserRound, label: "Member since", value: when(detail.created_at, t("Never")) }, { icon: Clock3, label: "Last login", value: when(detail.last_login_at, t("Never")) }].map(({ icon: Icon, label, value }) =>
              <div key={label} className="rounded-xl border border-(--fp-ln-e3ece8) p-3"><p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-(--fp-tx-8ba099)"><Icon size={11} />{t(label)}</p><p className="mt-1 truncate text-sm font-bold text-(--fp-tx-31584f)" title={value}>{value}</p></div>)}
          </div>

          {detail.editable ? <form onSubmit={save} className="rounded-2xl border border-(--fp-ln-e3ece8) p-4">
            <p className="mb-4 text-sm font-semibold text-(--fp-tx-153d34)">{t(detail.is_self ? "Edit your profile" : "Edit profile")}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FloatingInput required label={t("Full name")} placeholder={t("e.g. Muhammad Naveed")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              {detail.manageable
                ? <FloatingInput required type="email" label={t("Email")} placeholder={t("e.g. name@company.pk")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                : <FloatingInput label={t("Email")} value={form.email} disabled hint={t("Only someone above your level can change your email")} />}
              <FloatingInput label={t("Phone")} placeholder={t("e.g. +92 300 1234567")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <FloatingInput label={t("Designation")} placeholder={t("e.g. Operations Manager")} value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-(--fp-tx-8aa098)">{t(detail.is_self ? "Roles, level and status are set by someone above you." : "Roles and status are changed in Team & roles.")}</p>
              <button disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}{t("Save profile")}</button>
            </div>
          </form> : <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800"><Lock size={14} className="mt-0.5 shrink-0" />{t("View only. This profile is {level} and you are {myLevel}. Only a higher level with permission to manage users can change it.", { level: levelLabel(detail.level, t), myLevel: levelLabel(sessionUser?.level ?? 5, t) })}</p>}

          {detail.activity && <div className="rounded-2xl border border-(--fp-ln-e3ece8)">
            <p className="border-b border-(--fp-ln-edf2ef) px-4 py-3 text-sm font-semibold text-(--fp-tx-153d34)">{t("Recent activity")}</p>
            {detail.activity.length ? <ul className="divide-y divide-(--fp-ln-edf2ef)">{detail.activity.map((a) => <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"><span className="font-bold text-(--fp-tx-31584f)">{actionText(a.action)}</span><span className="text-(--fp-tx-8ba099)">{when(a.created_at, t("Never"))}</span></li>)}</ul> : <p className="px-4 py-6 text-center text-xs text-(--fp-tx-789088)">{t("No activity recorded yet.")}</p>}
          </div>}
        </div>}
      </section>
    </div>
  </div>;
}
