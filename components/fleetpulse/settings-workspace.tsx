"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  KeyRound,
  LayoutGrid,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { confirmToastEn } from "@/lib/confirm-toast";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge, Button } from "@/components/ui/primitives";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";
import { label as statusLabel } from "@/lib/labels";
import { Pagination, paginate } from "@/components/ui/pagination";
import { ProfilesPanel } from "./profiles-panel";
import { ArchivePanel, AuditLogPanel, ErrorLogPanel, LoginSessions } from "./security-center";
import { TwoStepLoginPanel } from "./two-step-panel";
import { rememberSection, SETTINGS_SECTIONS, SettingsHome, type SectionId } from "./settings-home";
import { UserTabsDialog } from "./user-tabs-dialog";
import { PublicDocumentsPanel } from "./public-documents-panel";
import { SectionLoader } from "@/components/ui/app-loader";
import { english, type Vars } from "@/lib/i18n";

type TabKey = "home" | SectionId;
type Role = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  color: string;
  is_system: boolean;
  user_count: number;
  level: number;
  /** viewer may edit / toggle / delete this role (it sits below the viewer) */
  manageable: boolean;
  permissions: Permission[];
  /** every right ever granted to the role, on or off, and the level that last set it */
  grants: { permission_id: string; active: boolean; set_by_level: number }[];
};
type Permission = {
  id: string;
  code: string;
  name: string;
  description: string;
  module: string;
  sort_order: number;
  /** viewer holds this right and can grant it */
  grantable?: boolean;
};
type WorkspaceUser = {
  id: string;
  /** Two-step login (authenticator app) is on. */
  two_factor_enabled?: boolean;
  name: string;
  email: string;
  phone: string | null;
  job_title: string | null;
  status: "active" | "invited" | "suspended";
  force_password_change: boolean;
  last_login_at: string | null;
  created_at: string;
  roles: { id: string; code: string; name: string; color: string; level?: number }[];
  level: number;
  manageable: boolean;
  is_self: boolean;
};
type OrgSettings = {
  id: string;
  name: string;
  slug: string;
  business_id: string | null;
  operations_email: string | null;
  timezone: string;
  currency: string;
  distance_unit: string;
  address?: string | null;
  phone?: string | null;
  ntn?: string | null;
  strn?: string | null;
  settings: Record<string, unknown>;
};

/** 0 = application Super Admin, 1-4 = client tiers. You manage only tiers below yours. */
const LEVELS: Record<number, string> = { 0: "Super Admin", 1: "Top management", 2: "Middle management", 3: "Lower management", 4: "Staff / workers" };
type Translate = (text: string, vars?: Vars) => string;
const levelLabel = (level: number, t: Translate) => `L${level} · ${t(LEVELS[level] ?? "No role")}`;


function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50",
        checked
          ? "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448)"
          : "border-(--fp-ln-cbdad5) bg-(--fp-bg-dfe9e6)",
      )}
    >
      <span
        className={cn(
          "absolute top-[3px] size-4 rounded-full bg-surface shadow-sm transition-all",
          checked ? "start-[22px]" : "start-[3px]",
        )}
      />
    </button>
  );
}
function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[16px] border border-(--fp-ln-d8e5e0) bg-surface">
      <header className="flex items-start justify-between gap-4 border-b border-(--fp-ln-e8f0ed) px-5 py-4">
        <div>
          <h3 className="font-semibold text-(--fp-tx-153d34)">{title}</h3>
          <p className="mt-1 text-xs text-(--fp-tx-789088)">{subtitle}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
/** Company fields shown in the form. Time zone, currency, distance unit and company ID are not used anywhere, so they are not shown. */
const COMPANY_FIELDS = [
  ["name", "Company name"],
  ["operations_email", "Office email"],
  ["phone", "Company phone (printed on bilty)"],
  ["ntn", "NTN (printed on invoice)"],
  ["strn", "Sales tax reg. no. (STRN / PRA / SRB)"],
  ["address", "Company address (printed on bilty & invoice)"],
] as const;
type CompanyField = (typeof COMPANY_FIELDS)[number][0];
const companyPlaceholders: Partial<Record<CompanyField, string>> = { phone: "e.g. +92 21 3512 4488", ntn: "e.g. 1234567-8", strn: "e.g. 3277876123456", address: "e.g. Plot 12, Sector 7-A, Korangi Industrial Area, Karachi", operations_email: "e.g. ops@company.pk" };
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

function UserDialog({
  open,
  onOpenChange,
  user,
  roles,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  user: WorkspaceUser | null;
  roles: Role[];
  onSaved: () => void;
}) {
  const t = english; // Settings stays in English
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    job_title: "",
    password: "",
    status: "active",
    role_ids: [] as string[],
  });
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const openKey = open ? `${user?.id ?? "new"}` : null;
  if (openKey !== openedFor) {
    setOpenedFor(openKey);
    if (openKey)
      setForm(
        user
          ? {
              name: user.name,
              email: user.email,
              phone: user.phone ?? "",
              job_title: user.job_title ?? "",
              password: "",
              status: user.status,
              role_ids: user.roles.map((r) => r.id),
            }
          : {
              name: "",
              email: "",
              phone: "",
              job_title: "",
              password: "",
              status: "",
              role_ids: [],
            },
      );
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        status: form.status || "active",
        ...(user?.is_self ? { role_ids: undefined, status: undefined } : {}),
        phone: form.phone || null,
        job_title: form.job_title || null,
        ...(!form.password && user ? { password: undefined } : {}),
      };
      if (user) await api.patch(`/api/users/${user.id}`, payload);
      else await api.post("/api/users", payload);
      toast.success(t(user ? "User updated" : "User created"));
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("User save failed"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-062f28)/55 backdrop-blur-sm" />
        <Dialog.Content dir="ltr" lang="en" className="leading-normal fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[18px] bg-surface shadow-2xl outline-none">
          <header className="flex items-start justify-between bg-(--fp-bg-0f5448) px-6 py-5 text-white">
            <div>
              <Dialog.Title className="text-xl font-bold tracking-tight">
                {t(user ? "Edit user" : "Create user")}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-fixed-emerald-100/70">
                {t("Name, login, status and role.")}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label={t("Close user dialog")}
              className="grid size-9 place-items-center rounded-xl bg-white/10 transition hover:bg-white/20"
            >
              <X size={18} />
            </Dialog.Close>
          </header>
          <form onSubmit={submit} className="grid gap-4 p-6 sm:grid-cols-2">
            <FloatingInput
              required
              label={t("Full name")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <FloatingInput
              required
              type="email"
              label={t("Email")}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <FloatingInput
              label={t("Phone")}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <FloatingInput
              label={t("Designation")}
              value={form.job_title}
              onChange={(e) => setForm({ ...form, job_title: e.target.value })}
            />
            <FloatingInput
              required={!user}
              minLength={10}
              type="password"
              placeholder={t("Min 10 chars with A-Z, a-z and 0-9, e.g. Fleet-Start-2027")}
              label={t(user ? "New password (optional)" : "First password")}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            {!user?.is_self && <CustomSelect
              label={t("Status")}
              placeholder={t("Select account status (Active if left empty)")}
              value={form.status}
              onValueChange={(value) => setForm({ ...form, status: value })}
              options={[
                { value: "active", label: t(statusLabel("user", "active")), dotColor: "#0f9f6e" },
                { value: "invited", label: t(statusLabel("user", "invited")), dotColor: "#e58a08" },
                { value: "suspended", label: t(statusLabel("user", "suspended")), dotColor: "#e43c4b" },
              ]}
            />}
            {!user?.is_self && <fieldset className="sm:col-span-2">
              <legend className="text-sm font-semibold text-(--fp-tx-31584f)">
                {t("Roles")}
              </legend>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {roles.map((role) => {
                  const checked = form.role_ids.includes(role.id);
                  return (
                    <label
                      key={role.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition",
                        checked
                          ? "border-(--fp-ln-77ad9f) bg-(--fp-bg-edf7f4)"
                          : "border-(--fp-ln-dfe9e6) hover:bg-(--fp-bg-f8fbfa)",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm({
                            ...form,
                            role_ids: checked
                              ? form.role_ids.filter((id) => id !== role.id)
                              : [...form.role_ids, role.id],
                          })
                        }
                        className="sr-only"
                      />
                      <span
                        className="size-3 rounded-full bg-(--fp-bg-0f5448)"
                      />
                      <span className="flex-1">
                        <span className="block text-sm font-semibold text-(--fp-tx-31584f)">
                          {t(role.name)}
                        </span>
                        <span className="block text-xs text-(--fp-tx-789088)">
                          {role.description && t(role.description)}
                        </span>
                      </span>
                      <Switch
                        label={t("Assign {name}", { name: t(role.name) })}
                        checked={checked}
                        onChange={() =>
                          setForm({
                            ...form,
                            role_ids: checked
                              ? form.role_ids.filter((id) => id !== role.id)
                              : [...form.role_ids, role.id],
                          })
                        }
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>}
            <footer className="flex justify-end gap-2 border-t border-(--fp-ln-e8f0ed) pt-5 sm:col-span-2">
              <Dialog.Close asChild>
                <Button type="button" variant="secondary">
                  {t("Cancel")}
                </Button>
              </Dialog.Close>
              <button
                disabled={saving || (!user?.is_self && !form.role_ids.length)}
                className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <Check size={16} />
                )}
                {t("Save user")}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RoleDialog({
  open,
  onOpenChange,
  role,
  onSaved,
  actorLevel,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  role: Role | null;
  onSaved: () => void;
  actorLevel: number;
}) {
  const t = english; // Settings stays in English
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    code: "",
    description: "",
    color: "#0f5448",
    level: "",
  });
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const openKey = open ? `${role?.id ?? "new"}` : null;
  if (openKey !== openedFor) {
    setOpenedFor(openKey);
    if (openKey)
      setForm(
        role
          ? {
              name: role.name,
              code: role.code,
              description: role.description ?? "",
              color: role.color,
              level: String(role.level),
            }
          : { name: "", code: "", description: "", color: "#0f5448", level: "" },
      );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (role)
        await api.patch(`/api/roles/${role.id}`, {
          name: form.name,
          description: form.description || null,
          color: "#0f5448",
          ...(role.is_system ? {} : { level: Number(form.level) }),
        });
      else await api.post("/api/roles", { ...form, level: Number(form.level), permission_ids: [] });
      toast.success(t(role ? "Role updated" : "Role created"));
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Role save failed"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-062f28)/55 backdrop-blur-sm" />
        <Dialog.Content dir="ltr" lang="en" className="leading-normal fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[18px] bg-surface shadow-2xl outline-none">
          <header className="flex justify-between bg-(--fp-bg-0f5448) px-6 py-5 text-white">
            <div>
              <Dialog.Title className="text-xl font-bold">
                {t(role ? "Edit role" : "Create role")}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-fixed-emerald-100/65">
                {t("Role name and level.")}
              </Dialog.Description>
            </div>
            <Dialog.Close className="grid size-9 place-items-center rounded-lg bg-white/10">
              <X size={18} />
            </Dialog.Close>
          </header>
          <form onSubmit={submit} className="space-y-4 p-6">
            <FloatingInput
              required
              label={t("Role name")}
              value={form.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  name: e.target.value,
                  code:
                    form.code ||
                    e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
                })
              }
            />
            <FloatingInput
              disabled={Boolean(role)}
              required
              pattern="[a-z][a-z0-9_]{2,39}"
              label={t("Short code")}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
            <FloatingInput
              label={t("Description")}
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
            <CustomSelect
              required
              label={t("Role level")}
              placeholder={t("Select level")}
              value={form.level}
              disabled={Boolean(role?.is_system)}
              onValueChange={(level) => setForm({ ...form, level })}
              options={[1, 2, 3, 4].filter((l) => l > actorLevel || String(l) === form.level).map((l) => ({ value: String(l), label: levelLabel(l, t) }))}
            />
            <p className="-mt-2 text-[11px] text-(--fp-tx-8aa098)">{t("You can only create or move roles below your own level (L{level}).", { level: actorLevel })}</p>
            <footer className="flex justify-end gap-2 pt-3">
              <Dialog.Close asChild>
                <Button type="button" variant="secondary">
                  {t("Cancel")}
                </Button>
              </Dialog.Close>
              <button
                disabled={saving}
                className="h-11 rounded-[10px] bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white"
              >
                {t(saving ? "Saving…" : role ? "Save role" : "Create role")}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function SettingsWorkspace({ initialTab, initialUserId }: { initialTab?: string | null; initialUserId?: string | null } = {}) {
  const { user: sessionUser, refresh } = useAuth();
  const t = english; // Settings stays in English
  const [chosenTab, setTab] = useState<TabKey>(
    // ?tab=… (e.g. from the profile menu) opens that tab directly.
    initialTab === "logs"
      ? "audit"
      : initialTab && SETTINGS_SECTIONS.some((section) => section.id === initialTab)
        ? (initialTab as TabKey)
        : "home",
  );
  // A Super Admin whose company requires two-step login stays on that screen until it is on.
  const tab: TabKey = sessionUser?.twoFactorRequired ? "two-factor" : chosenTab;
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [org, setOrg] = useState<OrgSettings | null>(null);
  /** last saved copy of `org`, to spot unsaved edits in the company form */
  const [savedOrg, setSavedOrg] = useState<OrgSettings | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [userPage, setUserPage] = useState(1);
  const [tabsUserId, setTabsUserId] = useState<string | null>(null);
  const closeTabs = useCallback(() => setTabsUserId(null), []);
  const [loading, setLoading] = useState(true);
  const [userDialog, setUserDialog] = useState(false);
  const [roleDialog, setRoleDialog] = useState(false);
  const [editingUser, setEditingUser] = useState<WorkspaceUser | null>(null);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  /** unsaved page switches for one role; null = nothing changed */
  const [permDraft, setPermDraft] = useState<{ roleId: string; ids: string[] } | null>(null);
  const [passwords, setPasswords] = useState({
    current_password: "",
    new_password: "",
  });
  const canUsers = sessionUser?.permissions.includes("users.manage");
  const canRoles = sessionUser?.permissions.includes("roles.manage");
  const canSettings = sessionUser?.permissions.includes("settings.manage");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const requests: Promise<unknown>[] = [];
      if (canSettings)
        requests.push(api.get<OrgSettings>("/api/settings").then((row) => { setOrg(row); setSavedOrg(row); }));
      if (canUsers)
        requests.push(api.get<WorkspaceUser[]>("/api/users").then(setUsers));
      if (canRoles) {
        requests.push(
          api.get<Role[]>("/api/roles").then((rows) => {
            setRoles(rows);
            setSelectedRoleId((id) => id || rows[0]?.id || "");
          }),
        );
        requests.push(
          api.get<Permission[]>("/api/permissions").then(setPermissions),
        );
      }
      await Promise.all(requests);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : english("Could not load settings"),
      );
    } finally {
      setLoading(false);
    }
  }, [canSettings, canUsers, canRoles]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  const selectedRole = roles.find((role) => role.id === selectedRoleId);
  const savedPermissionIds = selectedRole?.permissions.map((p) => p.id) ?? [];
  const draftPermissions = permDraft && permDraft.roleId === selectedRoleId ? permDraft.ids : savedPermissionIds;
  const setDraftPermissions = (ids: string[]) => setPermDraft({ roleId: selectedRoleId, ids });
  const accessDirty = Boolean(permDraft && permDraft.roleId === selectedRoleId && !sameIds(permDraft.ids, savedPermissionIds));
  const companyDirty = Boolean(org && savedOrg && COMPANY_FIELDS.some(([key]) => (org[key] ?? "") !== (savedOrg[key] ?? "")));
  /** Leave the current tab; asks first when the company form or the page switches have unsaved changes. */
  async function changeTab(next: TabKey) {
    if (next === tab) return;
    if ((tab === "general" && companyDirty) || (tab === "team" && accessDirty)) {
      if (!(await confirmToastEn(t("Leave without saving?"), { description: t("Your changes on this tab are not saved yet."), confirmLabel: t("Leave"), cancelLabel: t("Stay") }))) return;
      setOrg(savedOrg);
      setPermDraft(null);
    }
    if (next !== "home") rememberSection(next);
    setTab(next);
    window.scrollTo({ top: 0 });
  }
  async function selectRole(roleId: string) {
    if (roleId === selectedRoleId) return;
    if (accessDirty && !(await confirmToastEn(t("Discard changes to {name}?", { name: selectedRole ? t(selectedRole.name) : t("this role") }), { description: t("The pages you turned on or off are not saved yet."), confirmLabel: t("Discard"), cancelLabel: t("Stay") }))) return;
    setPermDraft(null);
    setSelectedRoleId(roleId);
  }
  // Can the viewer flip this right on the selected role?
  //  - a granted, currently-on right can always be switched off;
  //  - a switched-off right can be switched back on unless a higher level switched it off;
  //  - a never-granted right can only be added if the viewer holds it.
  function canToggle(permission: Permission) {
    if (!selectedRole?.manageable) return false;
    const myLevel = sessionUser?.level ?? 5;
    const grant = selectedRole.grants.find((g) => g.permission_id === permission.id);
    if (!grant) return Boolean(permission.grantable);
    if (grant.active) return true;
    return grant.set_by_level >= myLevel;
  }
  const groupedPermissions = useMemo(
    () =>
      Object.entries(
        permissions.reduce<Record<string, Permission[]>>((groups, p) => {
          (groups[p.module] ??= []).push(p);
          return groups;
        }, {}),
      ),
    [permissions],
  );
  async function saveCompany() {
    if (!org) return;
    // Send only the fields in the form; empty optional fields are saved as blank (null).
    const patch = Object.fromEntries(COMPANY_FIELDS.map(([key]) => {
      const value = String(org[key] ?? "").trim();
      return [key, key === "name" ? value : value || null];
    }));
    try {
      const updated = await api.patch<OrgSettings>("/api/settings", patch);
      setOrg(updated);
      setSavedOrg(updated);
      toast.success(t("Company details saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Save failed"));
    }
  }
  /** Switches save as soon as they are flipped. */
  async function saveSetting(key: string, value: boolean, title: string) {
    const previous = savedOrg?.settings ?? {};
    const apply = (settings: Record<string, unknown>) => {
      setOrg((current) => (current ? { ...current, settings } : current));
      setSavedOrg((current) => (current ? { ...current, settings } : current));
    };
    apply({ ...previous, [key]: value });
    try {
      const updated = await api.patch<OrgSettings>("/api/settings", { settings: { [key]: value } });
      apply(updated.settings ?? {});
      toast.success(t(value ? "{name} turned on" : "{name} turned off", { name: t(title) }));
    } catch (error) {
      apply(previous);
      toast.error(error instanceof Error ? error.message : t("Save failed"));
    }
  }
  async function savePermissions() {
    if (!selectedRole) return;
    try {
      await api.patch(`/api/roles/${selectedRole.id}`, {
        permission_ids: draftPermissions,
      });
      toast.success(t("{name} access updated", { name: t(selectedRole.name) }));
      setPermDraft(null);
      await load();
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Could not save access"),
      );
    }
  }
  async function toggleUserStatus(workspaceUser: WorkspaceUser) {
    const next = workspaceUser.status === "active" ? "suspended" : "active";
    if (next === "suspended" && !(await confirmToastEn(t("Block {name}?", { name: workspaceUser.name }), { description: t("They will be signed out and cannot log in."), confirmLabel: t("Block"), cancelLabel: t("Cancel") })))
      return;
    try {
      await api.patch(`/api/users/${workspaceUser.id}`, { status: next });
      toast.success(t(next === "active" ? "User unblocked" : "User blocked"));
      load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Status update failed"),
      );
    }
  }
  async function resetTwoStep(workspaceUser: WorkspaceUser) {
    if (!(await confirmToastEn(`Reset two-step login for ${workspaceUser.name}?`, { description: "Use this when they lost their phone. They are signed out, log in with the password only, and should set it up again.", confirmLabel: "Reset", cancelLabel: "Cancel", danger: true })))
      return;
    try {
      await api.delete(`/api/users/${workspaceUser.id}/two-factor`);
      toast.success("Two-step login reset");
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not reset two-step login");
    }
  }
  async function deleteUser(workspaceUser: WorkspaceUser) {
    if (!(await confirmToastEn(t("Delete {name}?", { name: workspaceUser.name }), { description: t("This cannot be undone.") })))
      return;
    try {
      await api.delete(`/api/users/${workspaceUser.id}`);
      toast.success(t("User deleted"));
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Delete failed"));
    }
  }
  async function deleteRole(role: Role) {
    if (role.is_system || role.user_count > 0) return;
    if (!(await confirmToastEn(t("Delete {name}?", { name: t(role.name) }), { description: t("This cannot be undone.") }))) return;
    try {
      await api.delete(`/api/roles/${role.id}`);
      toast.success(t("Role deleted"));
      setPermDraft(null);
      setSelectedRoleId("");
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Delete failed"));
    }
  }
  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post("/api/auth/password", passwords);
      toast.success(t("Password changed"));
      setPasswords({ current_password: "", new_password: "" });
      refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Password change failed"),
      );
    }
  }
  const canLogs = Boolean(sessionUser?.permissions.includes("audit.view"));
  const canArchive = Boolean(sessionUser?.permissions.includes("archive.manage"));
  const accessibleSections = SETTINGS_SECTIONS.filter((section) =>
    // The owner signs in with the platform account: its password and two-step login are managed there.
    sessionUser?.isOwner && (section.id === "security" || section.id === "two-factor")
      ? false
      : ["security", "profiles", "sessions", "two-factor"].includes(section.id)
      ? true
      : section.id === "audit" || section.id === "errors"
        ? canLogs
        : section.id === "archive"
          ? canArchive
          : section.id === "team"
          ? Boolean(canUsers || canRoles)
          : Boolean(canSettings),
  );
  const openSection = accessibleSections.find((section) => section.id === tab);
  return (
    <div dir="ltr" lang="en" className="leading-normal">
      {tab === "home" || !openSection ? (
        <>
          <header className="mb-5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">{t("Settings")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("Your account security, company details, team access and data tools.")}</p>
          </header>
          <SettingsHome sections={accessibleSections} onOpen={(id) => changeTab(id)} canLogs={canLogs} canManageUsers={Boolean(canUsers)} mustChangePassword={Boolean(sessionUser?.forcePasswordChange)} />
        </>
      ) : (
      <>
      <header className="mb-5 flex items-center gap-3">
        <button type="button" onClick={() => changeTab("home")} aria-label={t("Back to settings")} title={t("Back to settings")}
          className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-45665d) transition-colors hover:bg-(--fp-bg-f2f7f5)">
          <ArrowLeft size={17} />
        </button>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e9f5f1) text-(--fp-tx-0f5448)"><openSection.icon size={18} /></span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-(--fp-tx-789088)">{t("Settings")} · {t(openSection.group)}</p>
          <h2 className="truncate text-xl font-bold tracking-[-.02em] text-(--fp-tx-102d27)">{t(openSection.label)}</h2>
        </div>
      </header>
      <div>
        <main className="min-w-0 space-y-5">
          {loading && <SectionLoader message={t("Loading settings")} className="min-h-[50vh] rounded-[16px] border border-(--fp-ln-d8e5e0) bg-surface" />}
          {!loading && tab === "general" && org && (
            <>
              <Panel
                title={t("Company profile")}
                subtitle={t("Printed on bilty, invoice and reports")}
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveCompany();
                  }}
                  className="grid gap-4 p-5 sm:grid-cols-2"
                >
                  {COMPANY_FIELDS.map(([key, label]) => (
                    <FloatingInput
                      key={key}
                      label={t(label)}
                      required={key === "name"}
                      type={key === "operations_email" ? "email" : undefined}
                      placeholder={companyPlaceholders[key] ? t(companyPlaceholders[key] as string) : undefined}
                      containerClassName={key === "address" ? "sm:col-span-2" : undefined}
                      value={String(org[key] ?? "")}
                      onChange={(e) =>
                        setOrg({ ...org, [key]: e.target.value })
                      }
                    />
                  ))}
                  <footer className="flex justify-end border-t border-(--fp-ln-e8f0ed) pt-5 sm:col-span-2">
                    <button className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white">
                      <Save size={16} />
                      {t("Save changes")}
                    </button>
                  </footer>
                </form>
              </Panel>
              {canSettings && <PublicDocumentsPanel />}
            </>
          )}
          {!loading && tab === "notifications" && org && (
            <PreferencePanel
              title="Alerts"
              values={(org.settings ?? {}) as Record<string, unknown>}
              keys={[
                ["email_alerts", "Accident alerts"],
                ["dispatch_alerts", "Late / waiting shipment alerts"],
                ["maintenance_alerts", "Maintenance reminders"],
                ["invoice_alerts", "Overdue invoice alerts"],
              ]}
              onToggle={saveSetting}
            />
          )}
          {!loading && tab === "tracking" && org && (
            <PreferencePanel
              title="Tracking & trips"
              values={(org.settings ?? {}) as Record<string, unknown>}
              keys={[
                ["live_tracking", "Live GPS tracking"],
                ["route_optimization", "Suggest best truck"],
                ["driver_hours_alerts", "Driver hours warnings"],
              ]}
              onToggle={saveSetting}
            />
          )}
          {!loading && tab === "team" && (
            <>
              {canUsers && (
                <div className="flex justify-end">
                  <button
                    onClick={() => {
                      setEditingUser(null);
                      setUserDialog(true);
                    }}
                    disabled={!roles.some((r) => r.manageable)}
                    title={!roles.some((r) => r.manageable) ? t("There are no roles below your level to give") : undefined}
                    className="disabled:cursor-not-allowed disabled:opacity-40 inline-flex h-10 items-center gap-2 rounded-[10px] bg-(--fp-bg-0f5448) px-3 text-xs font-semibold text-white hover:bg-(--fp-bg-0b4239)"
                  >
                    <Plus size={15} />
                    {t("Create user")}
                  </button>
                </div>
              )}
              {canUsers && (
                <Panel
                  title={t("Users")}
                  subtitle={t("{count} accounts · roles and status", { count: users.length })}
                  action={<Badge tone="success">{t("Online")}</Badge>}
                >
                  <div id="users-panel" className="overflow-x-auto">
                    <table className="w-full min-w-[850px] text-start">
                      <thead>
                        <tr className="bg-(--fp-bg-f7faf9) text-[11px] font-semibold uppercase tracking-[.08em] text-(--fp-tx-89a099)">
                          <th className="px-5 py-3 text-start">{t("User")}</th>
                          <th className="px-4 py-3 text-start">{t("Role")}</th>
                          <th className="px-4 py-3 text-start">{t("Last login")}</th>
                          <th className="px-4 py-3 text-start">{t("Status")}</th>
                          <th className="px-5 py-3 text-end">{t("Actions")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-(--fp-ln-e8f0ed)">
                        {paginate(users, userPage, 10).map((u) => (
                          <tr key={u.id} className="hover:bg-(--fp-bg-f8fbfa)">
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <span className="grid size-9 place-items-center rounded-[10px] bg-(--fp-bg-e9f5f1) text-xs font-semibold text-(--fp-tx-0f5448)">
                                  {u.name
                                    .split(" ")
                                    .map((p) => p[0])
                                    .slice(0, 2)
                                    .join("")}
                                </span>
                                <div>
                                  <p className="text-sm font-semibold text-(--fp-tx-31584f)">
                                    {u.name}
                                  </p>
                                  <p className="mt-0.5 text-xs text-(--fp-tx-789088)">
                                    {u.email} · {u.job_title ?? t("Team member")}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex flex-wrap gap-1">
                                {!u.manageable && !u.is_self && <Lock size={13} className="self-center text-(--fp-tx-9aaba6)" aria-label={t("Above your level")} />}
                                {u.roles.map((r) => (
                                  <span
                                    key={r.id}
                                    className="rounded-full bg-(--fp-bg-e9f5f1) text-(--fp-tx-0f5448) px-2 py-1 text-[11px] font-semibold"
                                  >
                                    {t(r.name)}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-4 text-xs font-semibold text-(--fp-tx-698078)">
                              {u.last_login_at
                                ? new Intl.DateTimeFormat("en-PK", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(u.last_login_at))
                                : t("Never")}
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex items-center gap-2">
                                <Switch
                                  label={t("Block or unblock {name}", { name: u.name })}
                                  checked={u.status === "active"}
                                  onChange={() => toggleUserStatus(u)}
                                  disabled={!u.manageable}
                                />
                                <span className="text-xs font-bold text-(--fp-tx-54736b)">
                                  {t(statusLabel("user", u.status))}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex justify-end gap-1">
                                <button
                                  onClick={() => setTabsUserId(u.id)}
                                  disabled={!u.manageable && !u.is_self}
                                  aria-label={t("Pages for {name}", { name: u.name })}
                                  title={u.is_self ? t("Turn your pages on or off") : u.manageable ? t("Turn pages on or off for {name}", { name: u.name }) : t("Only someone above L{level} can change this user's pages", { level: u.level })}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-emerald-50 disabled:pointer-events-none disabled:opacity-30"
                                >
                                  <LayoutGrid size={14} />
                                  {t("Pages")}
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingUser(u);
                                    setUserDialog(true);
                                  }}
                                  aria-label={t("Edit {name}", { name: u.name })}
                                  disabled={!u.manageable && !u.is_self}
                                  title={u.is_self ? t("Edit your profile") : !u.manageable ? t("Only someone above L{level} can edit this user", { level: u.level }) : undefined}
                                  className="disabled:pointer-events-none disabled:opacity-30 grid size-8 place-items-center rounded-lg text-(--fp-tx-698078) hover:bg-emerald-50"
                                >
                                  <Pencil size={15} />
                                </button>
                                {u.two_factor_enabled && !u.is_self && (
                                  <button
                                    onClick={() => resetTwoStep(u)}
                                    disabled={!u.manageable}
                                    aria-label={`Reset two-step login for ${u.name}`}
                                    title="Two-step login is on · click to reset (lost phone)"
                                    className="grid size-8 place-items-center rounded-lg text-(--fp-tx-0f5448) hover:bg-emerald-50 disabled:opacity-30"
                                  >
                                    <ShieldCheck size={15} />
                                  </button>
                                )}
                                <button
                                  onClick={() => deleteUser(u)}
                                  disabled={!u.manageable}
                                  aria-label={t("Delete {name}", { name: u.name })}
                                  className="grid size-8 place-items-center rounded-lg text-(--fp-tx-9aaba6) hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <Pagination page={userPage} pageSize={10} total={users.length} onPageChange={setUserPage} />
                  </div>
                </Panel>
              )}
              {canRoles && (
                <Panel
                  title={t("Roles")}
                  subtitle={t("Each user gets the pages of their role")}
                >
                  <ul className="divide-y divide-(--fp-ln-e8f0ed) px-5">
                    {roles.map((role) => (
                      <li key={role.id} className="flex items-center gap-3 py-3">
                        <span className="size-3 shrink-0 rounded-full bg-(--fp-bg-0f5448)" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-(--fp-tx-31584f)">{t(role.name)}</p>
                          {role.description && <p className="mt-0.5 truncate text-xs text-(--fp-tx-789088)">{t(role.description)}</p>}
                        </div>
                        <span className="shrink-0 text-xs font-bold text-(--fp-tx-789088)">
                          {t(role.user_count === 1 ? "{count} user · {pages} pages" : "{count} users · {pages} pages", { count: role.user_count, pages: role.permissions.length })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              {canRoles && (
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  aria-expanded={showAdvanced}
                  aria-controls="roles-panel"
                  className="flex w-full items-center gap-3 rounded-[16px] border border-(--fp-ln-d8e5e0) bg-surface px-5 py-4 text-start hover:bg-(--fp-bg-f8fbfa)"
                >
                  <ShieldCheck size={18} className="text-(--fp-tx-0f5448)" />
                  <span className="flex-1">
                    <span className="block font-semibold text-(--fp-tx-153d34)">{t("Advanced access settings")}</span>
                    <span className="mt-0.5 block text-xs text-(--fp-tx-789088)">{t("Make or change roles, role levels, and which pages each role can open")}</span>
                  </span>
                  <ChevronDown size={18} className={cn("text-(--fp-tx-698078) transition", showAdvanced && "rotate-180")} />
                </button>
              )}
              {canRoles && showAdvanced && (
                <Panel
                  title={t("Roles & access")}
                  subtitle={t("Pick a role and turn each page on or off")}
                  action={
                    <button
                      onClick={() => {
                        setEditingRole(null);
                        setRoleDialog(true);
                      }}
                      disabled={(sessionUser?.level ?? 5) >= 4}
                      title={(sessionUser?.level ?? 5) >= 4 ? t("Staff level cannot create roles") : undefined}
                      className="disabled:cursor-not-allowed disabled:opacity-40 inline-flex h-9 shrink-0 items-center gap-2 rounded-[10px] border border-(--fp-ln-d8e5e0) bg-surface px-3 text-xs font-semibold text-(--fp-tx-31584f)"
                    >
                      <Plus size={15} />
                      {t("New role")}
                    </button>
                  }
                >
                  <div
                    id="roles-panel"
                    className="grid min-h-[520px] lg:grid-cols-[250px_minmax(0,1fr)]"
                  >
                    <aside className="border-e border-(--fp-ln-e8f0ed) p-3">
                      {roles.map((role) => (
                        <button
                          key={role.id}
                          onClick={() => selectRole(role.id)}
                          className={cn(
                            "mb-1 flex w-full items-center gap-3 rounded-[10px] p-3 text-start",
                            selectedRoleId === role.id
                              ? "bg-(--fp-bg-edf7f4)"
                              : "hover:bg-(--fp-bg-f7faf9)",
                          )}
                        >
                          <span
                            className="size-3 rounded-full bg-(--fp-bg-0f5448)"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-(--fp-tx-31584f)">
                              {t(role.name)}
                              {!role.manageable && <Lock size={12} className="text-(--fp-tx-9aaba6)" aria-label={t("Read only for you")} />}
                            </span>
                            <span className="block text-xs text-(--fp-tx-8aa098)">
                              {levelLabel(role.level, t)} · {t("{count} users · {pages} pages", { count: role.user_count, pages: role.permissions.length })}
                            </span>
                          </span>
                        </button>
                      ))}
                    </aside>
                    <div className="p-5">
                      <div className="mb-5 flex items-center justify-between">
                        <div>
                          <h4 className="font-semibold text-(--fp-tx-153d34)">
                            {selectedRole && t(selectedRole.name)}
                          </h4>
                          <p className="mt-1 text-xs text-(--fp-tx-789088)">
                            {selectedRole?.description && t(selectedRole.description)}
                          </p>
                          {selectedRole && <p className="mt-2 inline-flex rounded-full bg-(--fp-bg-f2f7f5) px-2.5 py-1 text-[11px] font-semibold text-(--fp-tx-0f5448)">{levelLabel(selectedRole.level, t)}</p>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => {
                              if (!selectedRole) return;
                              setEditingRole(selectedRole);
                              setRoleDialog(true);
                            }}
                            disabled={!selectedRole?.manageable}
                            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-(--fp-ln-d8e5e0) px-3 text-xs font-semibold text-(--fp-tx-31584f) disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Pencil size={14} />
                            {t("Edit")}
                          </button>
                          <button
                            onClick={() => selectedRole && deleteRole(selectedRole)}
                            disabled={!selectedRole?.manageable || selectedRole.is_system || selectedRole.user_count > 0}
                            title={t(!selectedRole?.manageable ? "This role is at or above your level" : selectedRole?.is_system ? "Built-in roles cannot be deleted" : selectedRole?.user_count ? "Remove users from this role first" : "Delete role")}
                            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-rose-200 px-3 text-xs font-semibold text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={14} />
                            {t("Delete")}
                          </button>
                          <button
                            onClick={savePermissions}
                            disabled={!selectedRole?.manageable || !accessDirty}
                            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-(--fp-bg-0f5448) px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Save size={15} />
                            {t("Save access")}
                          </button>
                        </div>
                      </div>
                      {selectedRole && !selectedRole.manageable && (
                        <p className="mb-4 flex items-start gap-2 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800"><Lock size={14} className="mt-0.5 shrink-0" />{t("Read only. This is a {level} role and you are {myLevel}. Only a higher level can change its access.", { level: levelLabel(selectedRole.level, t), myLevel: levelLabel(sessionUser?.level ?? 5, t) })}{sessionUser?.roles.some((r) => r.id === selectedRole.id) && (() => { const [before, after] = t("To turn pages on or off for yourself, use the {pages} button next to your name in the Users list above.").split("{pages}"); return <> {before}<b>{t("Pages")}</b>{after}</>; })()}</p>
                      )}
                      {selectedRole?.manageable && (
                        <p className="mb-4 text-xs text-(--fp-tx-789088)">{t("You can turn any page given to this role on or off. You can only add a page that you have yourself. Pages turned off by a higher level stay locked.")}</p>
                      )}
                      <div className="space-y-5">
                        {groupedPermissions.map(([module, items]) => (
                          <fieldset key={module}>
                            <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[.12em] text-(--fp-tx-5f7e75)">
                              {t(module)}
                            </legend>
                            <div className="grid gap-2 xl:grid-cols-2">
                              {items.map((permission) => {
                                const checked = draftPermissions.includes(
                                  permission.id,
                                );
                                return (
                                  <div
                                    key={permission.id}
                                    className={cn(
                                      "flex items-center gap-3 rounded-[10px] border p-3",
                                      checked
                                        ? "border-(--fp-ln-b8d6ce) bg-(--fp-bg-f1f8f6)"
                                        : "border-(--fp-ln-e1eae7)",
                                    )}
                                  >
                                    <div className="flex-1">
                                      <p className="text-sm font-semibold text-(--fp-tx-31584f)">
                                        {t(permission.name)}
                                      </p>
                                      <p className="mt-0.5 text-xs text-(--fp-tx-8aa098)">
                                        {permission.description && t(permission.description)}
                                      </p>
                                    </div>
                                    {(() => { const g = selectedRole?.grants.find((x) => x.permission_id === permission.id); return g && !permission.grantable ? <span className="shrink-0 rounded-full bg-(--fp-bg-f2f7f5) px-2 py-0.5 text-[10px] font-semibold text-(--fp-tx-54736b)">{t(g.active ? "Given by L{level}" : "Off by L{level}", { level: g.set_by_level })}</span> : null; })()}
                                    <Switch
                                      label={t(permission.name)}
                                      checked={checked}
                                      disabled={!canToggle(permission)}
                                      onChange={() =>
                                        setDraftPermissions(
                                          checked
                                            ? draftPermissions.filter(
                                                (id) => id !== permission.id,
                                              )
                                            : [
                                                ...draftPermissions,
                                                permission.id,
                                              ],
                                        )
                                      }
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </fieldset>
                        ))}
                      </div>
                    </div>
                  </div>
                </Panel>
              )}
            </>
          )}
          {tab === "profiles" && <ProfilesPanel initialUserId={initialUserId} />}
          {!loading && tab === "security" && (
            <>
              <Panel
                title={t("Change password")}
                subtitle={t("Use at least 10 characters with uppercase, lowercase and a number")}
              >
                <form
                  onSubmit={changePassword}
                  className="grid gap-4 p-5 sm:grid-cols-2"
                >
                  <FloatingInput
                    required
                    type="password"
                    label={t("Current password")}
                    value={passwords.current_password}
                    onChange={(e) =>
                      setPasswords({
                        ...passwords,
                        current_password: e.target.value,
                      })
                    }
                  />
                  <FloatingInput
                    required
                    minLength={10}
                    type="password"
                    label={t("New password")}
                    value={passwords.new_password}
                    onChange={(e) =>
                      setPasswords({
                        ...passwords,
                        new_password: e.target.value,
                      })
                    }
                  />
                  <footer className="flex justify-end sm:col-span-2">
                    <button className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-(--fp-bg-0f5448) px-4 text-xs font-semibold text-white">
                      <KeyRound size={15} />
                      {t("Update password")}
                    </button>
                  </footer>
                </form>
              </Panel>
            </>
          )}
          {tab === "sessions" && <LoginSessions canManage={Boolean(canUsers)} />}
          {tab === "audit" && canLogs && <AuditLogPanel />}
          {tab === "errors" && canLogs && <ErrorLogPanel />}
          {tab === "archive" && canArchive && <ArchivePanel />}
          {tab === "two-factor" && <TwoStepLoginPanel canManageCompany={Boolean(canSettings)} />}
        </main>
      </div>
      </>
      )}
      {tabsUserId && <UserTabsDialog userId={tabsUserId} onClose={closeTabs} />}
      <UserDialog
        open={userDialog}
        onOpenChange={setUserDialog}
        user={editingUser}
        roles={roles.filter((r) => r.manageable)}
        onSaved={load}
      />
      <RoleDialog
        open={roleDialog}
        onOpenChange={(value) => {
          setRoleDialog(value);
          if (!value) setEditingRole(null);
        }}
        role={editingRole}
        actorLevel={sessionUser?.level ?? 5}
        onSaved={load}
      />
    </div>
  );
}

const preferenceHelp: Record<string, string> = {
  email_alerts: "Show open serious accidents and problems in the alerts bell.",
  dispatch_alerts: "Alert when shipments run late or are waiting for a truck.",
  maintenance_alerts: "Alert for services due and expiring licences, insurance and fitness.",
  invoice_alerts: "Alert when invoices pass their due date.",
  live_tracking: "Update the Live tracking map every 30 seconds.",
  route_optimization: "Suggest the best truck (the smallest one that can carry the weight) when making a load.",
  driver_hours_alerts: "Alert when a driver reaches 7+ driving hours today.",
};

function PreferencePanel({
  title,
  values,
  keys,
  onToggle,
}: {
  title: string;
  values: Record<string, unknown>;
  keys: [string, string][];
  onToggle: (key: string, value: boolean, label: string) => void;
}) {
  const t = english; // Settings stays in English
  return (
    <Panel title={t(title)} subtitle={t("Turn these on or off. Changes save right away.")}>
      <div className="divide-y divide-(--fp-ln-e8f0ed) px-5">
        {keys.map(([key, label]) => (
          <div key={key} className="flex items-center gap-4 py-4">
            <div className="flex-1">
              <p className="text-sm font-semibold text-(--fp-tx-31584f)">{t(label)}</p>
              <p className="mt-1 text-xs text-(--fp-tx-8aa098)">
                {t(preferenceHelp[key] ?? "Applies to everyone in your company.")}
              </p>
            </div>
            <Switch
              label={t(label)}
              checked={values[key] !== false}
              onChange={(value) => onToggle(key, value, label)}
            />
          </div>
        ))}
      </div>
    </Panel>
  );
}
