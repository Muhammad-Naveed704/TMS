"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import {
  BellRing,
  Check,
  ChevronRight,
  CircleUserRound,
  KeyRound,
  LayoutGrid,
  Lock,
  LockKeyhole,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirm-toast";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge, Button } from "@/components/ui/primitives";
import { FloatingInput } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";
import { Pagination, paginate } from "@/components/ui/pagination";
import { ProfilesPanel } from "./profiles-panel";
import { UserTabsDialog } from "./user-tabs-dialog";

type TabKey = "general" | "notifications" | "tracking" | "team" | "profiles" | "security";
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
type AuditRow = {
  id: string;
  action: string;
  entity_type: string;
  actor_name: string | null;
  actor_email: string | null;
  created_at: string;
  metadata: Record<string, unknown>;
};

/** 0 = application Super Admin, 1-4 = client tiers. You manage only tiers below yours. */
const LEVELS: Record<number, string> = { 0: "Super Admin", 1: "Top management", 2: "Middle management", 3: "Lower management", 4: "Staff / workers" };
const levelLabel = (level: number) => `L${level} · ${LEVELS[level] ?? "No role"}`;

const panels = [
  { id: "general" as const, label: "General", icon: Settings2 },
  { id: "notifications" as const, label: "Notifications", icon: BellRing },
  { id: "tracking" as const, label: "Tracking & dispatch", icon: Navigation },
  { id: "team" as const, label: "Team & roles", icon: Users },
  { id: "profiles" as const, label: "Profiles", icon: CircleUserRound },
  { id: "security" as const, label: "Security & audit", icon: ShieldCheck },
];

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
          ? "border-[#0f5448] bg-[#0f5448]"
          : "border-[#cbdad5] bg-[#dfe9e6]",
      )}
    >
      <span
        className={cn(
          "absolute top-[3px] size-4 rounded-full bg-white shadow-sm transition-all",
          checked ? "left-[22px]" : "left-[3px]",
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
    <section className="overflow-hidden rounded-[16px] border border-[#d8e5e0] bg-white shadow-[0_5px_20px_rgba(15,84,72,.04)]">
      <header className="flex items-start justify-between gap-4 border-b border-[#e8f0ed] px-5 py-4">
        <div>
          <h3 className="font-black text-[#153d34]">{title}</h3>
          <p className="mt-1 text-xs text-[#789088]">{subtitle}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
const inputClass =
  "mt-2 h-11 w-full rounded-[10px] border border-[#d8e5e0] bg-[#f7faf9] px-3 text-sm font-semibold text-[#31584f] outline-none focus:border-[#0f766e] focus:bg-white focus:ring-4 focus:ring-emerald-50";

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
  useEffect(() => {
    if (open)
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
  }, [open, user, roles]);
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
      toast.success(user ? "User updated" : "User created");
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "User save failed");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#062f28]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[18px] bg-white shadow-2xl outline-none">
          <header className="flex items-start justify-between bg-gradient-to-r from-[#0b473d] to-[#126153] px-6 py-5 text-white">
            <div>
              <Dialog.Title className="text-xl font-black tracking-tight">
                {user ? "Edit user" : "Create user"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-emerald-100/70">
                Account details, workspace status and role assignment.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Close user dialog"
              className="grid size-9 place-items-center rounded-xl bg-white/10 transition hover:bg-white/20"
            >
              <X size={18} />
            </Dialog.Close>
          </header>
          <form onSubmit={submit} className="grid gap-4 p-6 sm:grid-cols-2">
            <FloatingInput
              required
              label="Full name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <FloatingInput
              required
              type="email"
              label="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <FloatingInput
              label="Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <FloatingInput
              label="Job title"
              value={form.job_title}
              onChange={(e) => setForm({ ...form, job_title: e.target.value })}
            />
            <FloatingInput
              required={!user}
              minLength={10}
              type="password"
              placeholder="Min 10 chars with A-Z, a-z and 0-9, e.g. Fleet-Start-2027"
              label={user ? "New password (optional)" : "Temporary password"}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            {!user?.is_self && <CustomSelect
              label="Status"
              placeholder="Select account status (Active if left empty)"
              value={form.status}
              onValueChange={(value) => setForm({ ...form, status: value })}
              options={[
                { value: "active", label: "Active", dotColor: "#0f9f6e" },
                { value: "invited", label: "Invited", dotColor: "#e58a08" },
                { value: "suspended", label: "Suspended", dotColor: "#e43c4b" },
              ]}
            />}
            {!user?.is_self && <fieldset className="sm:col-span-2">
              <legend className="text-sm font-black text-[#31584f]">
                Assigned roles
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
                          ? "border-[#77ad9f] bg-[#edf7f4]"
                          : "border-[#dfe9e6] hover:bg-[#f8fbfa]",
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
                        className="size-3 rounded-full"
                        style={{ backgroundColor: role.color }}
                      />
                      <span className="flex-1">
                        <span className="block text-sm font-black text-[#31584f]">
                          {role.name}
                        </span>
                        <span className="block text-xs text-[#789088]">
                          {role.description}
                        </span>
                      </span>
                      <Switch
                        label={`Assign ${role.name}`}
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
            <footer className="flex justify-end gap-2 border-t border-[#e8f0ed] pt-5 sm:col-span-2">
              <Dialog.Close asChild>
                <Button type="button" variant="secondary">
                  Cancel
                </Button>
              </Dialog.Close>
              <button
                disabled={saving || (!user?.is_self && !form.role_ids.length)}
                className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-[#0f5448] px-5 text-sm font-black text-white disabled:opacity-50"
              >
                {saving ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <Check size={16} />
                )}
                Save user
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
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    code: "",
    description: "",
    color: "#0f5448",
    level: "",
  });
  useEffect(() => {
    if (open)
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
  }, [open, role]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (role)
        await api.patch(`/api/roles/${role.id}`, {
          name: form.name,
          description: form.description || null,
          color: form.color,
          ...(role.is_system ? {} : { level: Number(form.level) }),
        });
      else await api.post("/api/roles", { ...form, level: Number(form.level), permission_ids: [] });
      toast.success(role ? "Role updated" : "Role created");
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Role save failed");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#062f28]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[18px] bg-white shadow-2xl outline-none">
          <header className="flex justify-between bg-[#0f5448] px-6 py-5 text-white">
            <div>
              <Dialog.Title className="text-xl font-black">
                {role ? "Edit role" : "Create role"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-emerald-100/65">
                Role identity and access profile.
              </Dialog.Description>
            </div>
            <Dialog.Close className="grid size-9 place-items-center rounded-lg bg-white/10">
              <X size={18} />
            </Dialog.Close>
          </header>
          <form onSubmit={submit} className="space-y-4 p-6">
            <FloatingInput
              required
              label="Role name"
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
              label="Role code"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
            <FloatingInput
              label="Description"
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
            <CustomSelect
              required
              label="Role level"
              placeholder="Select where this role sits in the hierarchy"
              value={form.level}
              disabled={Boolean(role?.is_system)}
              onValueChange={(level) => setForm({ ...form, level })}
              options={[1, 2, 3, 4].filter((l) => l > actorLevel || String(l) === form.level).map((l) => ({ value: String(l), label: levelLabel(l) }))}
            />
            <p className="-mt-2 text-[11px] text-[#8aa098]">You can only create or move roles below your own level (L{actorLevel}).</p>
            <FloatingInput
              type="color"
              label="Role color"
              value={form.color}
              onChange={(e) => setForm({ ...form, color: e.target.value })}
            />
            <footer className="flex justify-end gap-2 pt-3">
              <Dialog.Close asChild>
                <Button type="button" variant="secondary">
                  Cancel
                </Button>
              </Dialog.Close>
              <button
                disabled={saving}
                className="h-11 rounded-[10px] bg-[#0f5448] px-5 text-sm font-black text-white"
              >
                {saving ? "Saving…" : role ? "Save role" : "Create role"}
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
  const [tab, setTab] = useState<TabKey>(
    // ?tab=… (e.g. from the profile menu) opens that tab directly.
    initialTab && ["general", "notifications", "tracking", "team", "profiles", "security"].includes(initialTab)
      ? (initialTab as TabKey)
      : sessionUser?.forcePasswordChange
      ? "security"
      : sessionUser?.permissions.includes("users.manage")
        ? "team"
        : sessionUser?.permissions.includes("settings.manage")
          ? "general"
          : "security",
  );
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [org, setOrg] = useState<OrgSettings | null>(null);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [userPage, setUserPage] = useState(1);
  const [tabsUserId, setTabsUserId] = useState<string | null>(null);
  const closeTabs = useCallback(() => setTabsUserId(null), []);
  const [auditPage, setAuditPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [userDialog, setUserDialog] = useState(false);
  const [roleDialog, setRoleDialog] = useState(false);
  const [editingUser, setEditingUser] = useState<WorkspaceUser | null>(null);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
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
        requests.push(api.get<OrgSettings>("/api/settings").then(setOrg));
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
      if (sessionUser?.permissions.includes("audit.view"))
        requests.push(api.get<AuditRow[]>("/api/audit").then(setAuditRows));
      await Promise.all(requests);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not load settings",
      );
    } finally {
      setLoading(false);
    }
  }, [canSettings, canUsers, canRoles, sessionUser?.permissions]);
  useEffect(() => {
    load();
  }, [load]);
  const selectedRole = roles.find((role) => role.id === selectedRoleId);
  useEffect(() => {
    setDraftPermissions(selectedRole?.permissions.map((p) => p.id) ?? []);
  }, [selectedRole]);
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
  async function saveOrg(
    patch: Partial<OrgSettings> | { settings: Record<string, unknown> },
  ) {
    try {
      const updated = await api.patch<OrgSettings>("/api/settings", patch);
      setOrg(updated);
      toast.success("Workspace settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  }
  async function savePermissions() {
    if (!selectedRole) return;
    try {
      await api.patch(`/api/roles/${selectedRole.id}`, {
        permission_ids: draftPermissions,
      });
      toast.success(`${selectedRole.name} permissions updated`);
      await load();
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Permission update failed",
      );
    }
  }
  async function toggleUserStatus(workspaceUser: WorkspaceUser) {
    const next = workspaceUser.status === "active" ? "suspended" : "active";
    try {
      await api.patch(`/api/users/${workspaceUser.id}`, { status: next });
      toast.success(`User ${next}`);
      load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Status update failed",
      );
    }
  }
  async function deleteUser(workspaceUser: WorkspaceUser) {
    if (!(await confirmToast(`Delete ${workspaceUser.name}?`, { description: "This cannot be undone." })))
      return;
    try {
      await api.delete(`/api/users/${workspaceUser.id}`);
      toast.success("User deleted");
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    }
  }
  async function deleteRole(role: Role) {
    if (role.is_system || role.user_count > 0) return;
    if (!(await confirmToast(`Delete ${role.name}?`, { description: "This cannot be undone." }))) return;
    try {
      await api.delete(`/api/roles/${role.id}`);
      toast.success("Role deleted");
      setSelectedRoleId("");
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    }
  }
  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post("/api/auth/password", passwords);
      toast.success("Password changed");
      setPasswords({ current_password: "", new_password: "" });
      refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Password change failed",
      );
    }
  }
  const accessiblePanels = panels.filter((panel) =>
    panel.id === "security" || panel.id === "profiles"
      ? true
      : panel.id === "team"
        ? canUsers ||
          canRoles ||
          sessionUser?.permissions.includes("audit.view")
        : canSettings,
  );
  return (
    <div>
      <header className="mb-5">
        <p className="text-[11px] font-black uppercase tracking-[.14em] text-[#ef6c3b]">
          Workspace administration
        </p>
        <h2 className="mt-1 text-2xl font-black tracking-[-.04em] text-[#102d27]">
          Settings & Access Control
        </h2>
        <p className="mt-1 text-sm text-[#789088]">
          Organization preferences, users, roles, permissions and security.
        </p>
      </header>
      <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="h-fit rounded-[16px] border border-[#d8e5e0] bg-white p-2 shadow-[0_5px_20px_rgba(15,84,72,.04)]">
          <nav aria-label="Settings sections" className="space-y-1">
            {accessiblePanels.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={tab === id ? "page" : undefined}
                className={cn(
                  "flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-sm font-bold transition",
                  tab === id
                    ? "bg-[#e9f5f1] text-[#0f5448]"
                    : "text-[#698078] hover:bg-[#f6f9f8] hover:text-[#31584f]",
                )}
              >
                <Icon size={17} />
                <span className="flex-1 text-left">{label}</span>
                <ChevronRight size={15} />
              </button>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 space-y-5">
          {loading && (
            <div className="grid h-56 place-items-center rounded-[16px] border border-[#d8e5e0] bg-white">
              <RefreshCw className="animate-spin text-[#0f5448]" />
            </div>
          )}
          {!loading && tab === "general" && org && (
            <>
              <Panel
                title="Company profile"
                subtitle="Details used across documents and reports"
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveOrg(org);
                  }}
                  className="grid gap-4 p-5 sm:grid-cols-2"
                >
                  {[
                    ["name", "Company name"],
                    ["business_id", "Business ID"],
                    ["operations_email", "Operations email"],
                    ["timezone", "Default timezone"],
                    ["currency", "Base currency"],
                    ["distance_unit", "Distance unit"],
                    ["phone", "Company phone (printed on bilty)"],
                    ["ntn", "NTN (printed on invoice)"],
                    ["strn", "Sales tax reg. no. (STRN / PRA / SRB)"],
                    ["address", "Company address (printed on bilty & invoice)"],
                  ].map(([key, label]) => (
                    <FloatingInput
                      key={key}
                      label={label}
                      placeholder={({ phone: "e.g. +92 21 3512 4488", ntn: "e.g. 1234567-8", strn: "e.g. 3277876123456", address: "e.g. Plot 12, Sector 7-A, Korangi Industrial Area, Karachi", business_id: "e.g. PK-TMS-927401", operations_email: "e.g. ops@company.pk" } as Record<string, string>)[key]}
                      containerClassName={key === "address" ? "sm:col-span-2" : undefined}
                      value={String(org[key as keyof OrgSettings] ?? "")}
                      onChange={(e) =>
                        setOrg({ ...org, [key]: e.target.value })
                      }
                    />
                  ))}
                  <footer className="flex justify-end border-t border-[#e8f0ed] pt-5 sm:col-span-2">
                    <button className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-[#0f5448] px-5 text-sm font-black text-white">
                      <Save size={16} />
                      Save changes
                    </button>
                  </footer>
                </form>
              </Panel>
              <PreferencePanel
                title="Operational preferences"
                values={(org.settings ?? {}) as Record<string, unknown>}
                onSave={(settings) => saveOrg({ settings })}
              />
            </>
          )}
          {!loading && tab === "notifications" && org && (
            <PreferencePanel
              title="Notification channels"
              values={(org.settings ?? {}) as Record<string, unknown>}
              keys={[
                ["email_alerts", "Exception email alerts"],
                ["dispatch_alerts", "Dispatch updates"],
                ["maintenance_alerts", "Maintenance reminders"],
                ["invoice_alerts", "Overdue invoice alerts"],
              ]}
              onSave={(settings) => saveOrg({ settings })}
            />
          )}
          {!loading && tab === "tracking" && org && (
            <PreferencePanel
              title="Tracking & dispatch"
              values={(org.settings ?? {}) as Record<string, unknown>}
              keys={[
                ["live_tracking", "Live GPS tracking"],
                ["route_optimization", "Automatic route optimization"],
                ["driver_hours_alerts", "Driver hours warnings"],
              ]}
              onSave={(settings) => saveOrg({ settings })}
            />
          )}
          {!loading && tab === "team" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex rounded-[10px] border border-[#d8e5e0] bg-white p-1">
                  {canUsers && (
                    <button
                      onClick={() =>
                        document
                          .getElementById("users-panel")
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className="rounded-lg bg-[#0f5448] px-3 py-2 text-xs font-black text-white"
                    >
                      Users
                    </button>
                  )}
                  {canRoles && (
                    <button
                      onClick={() =>
                        document
                          .getElementById("roles-panel")
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className="rounded-lg px-3 py-2 text-xs font-black text-[#54736b]"
                    >
                      Roles & permissions
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  {canRoles && (
                    <button
                      onClick={() => {
                        setEditingRole(null);
                        setRoleDialog(true);
                      }}
                      disabled={(sessionUser?.level ?? 5) >= 4}
                      title={(sessionUser?.level ?? 5) >= 4 ? "Staff level cannot create roles" : undefined}
                      className="disabled:cursor-not-allowed disabled:opacity-40 inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#d8e5e0] bg-white px-3 text-xs font-black text-[#31584f]"
                    >
                      <Plus size={15} />
                      New role
                    </button>
                  )}
                  {canUsers && (
                    <button
                      onClick={() => {
                        setEditingUser(null);
                        setUserDialog(true);
                      }}
                      disabled={!roles.some((r) => r.manageable)}
                      title={!roles.some((r) => r.manageable) ? "There are no roles below your level to assign" : undefined}
                      className="disabled:cursor-not-allowed disabled:opacity-40 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#ef6c3b] px-3 text-xs font-black text-white"
                    >
                      <Plus size={15} />
                      Create user
                    </button>
                  )}
                </div>
              </div>
              {canUsers && (
                <Panel
                  title="Workspace users"
                  subtitle={`${users.length} accounts · role assignments and access status`}
                  action={<Badge tone="success">Database live</Badge>}
                >
                  <div id="users-panel" className="overflow-x-auto">
                    <table className="w-full min-w-[850px] text-left">
                      <thead>
                        <tr className="bg-[#f7faf9] text-[11px] font-black uppercase tracking-[.08em] text-[#89a099]">
                          <th className="px-5 py-3">User</th>
                          <th className="px-4 py-3">Role</th>
                          <th className="px-4 py-3">Last login</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e8f0ed]">
                        {paginate(users, userPage, 10).map((u) => (
                          <tr key={u.id} className="hover:bg-[#f8fbfa]">
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <span className="grid size-9 place-items-center rounded-[10px] bg-[#e9f5f1] text-xs font-black text-[#0f5448]">
                                  {u.name
                                    .split(" ")
                                    .map((p) => p[0])
                                    .slice(0, 2)
                                    .join("")}
                                </span>
                                <div>
                                  <p className="text-sm font-black text-[#31584f]">
                                    {u.name}
                                  </p>
                                  <p className="mt-0.5 text-xs text-[#789088]">
                                    {u.email} · {u.job_title ?? "Team member"}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex flex-wrap gap-1">
                                <span className="rounded-full border border-[#d8e5e0] px-2 py-1 text-[11px] font-black text-[#31584f]" title={LEVELS[u.level]}>L{u.level > 4 ? "-" : u.level}</span>
                                {!u.manageable && !u.is_self && <Lock size={13} className="self-center text-[#9aaba6]" aria-label="Above your level" />}
                                {u.roles.map((r) => (
                                  <span
                                    key={r.id}
                                    className="rounded-full px-2 py-1 text-[11px] font-black text-white"
                                    style={{ backgroundColor: r.color }}
                                  >
                                    {r.name}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-4 text-xs font-semibold text-[#698078]">
                              {u.last_login_at
                                ? new Intl.DateTimeFormat("en-PK", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(u.last_login_at))
                                : "Never"}
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex items-center gap-2">
                                <Switch
                                  label={`Toggle ${u.name} status`}
                                  checked={u.status === "active"}
                                  onChange={() => toggleUserStatus(u)}
                                  disabled={!u.manageable}
                                />
                                <span className="text-xs font-bold capitalize text-[#54736b]">
                                  {u.status}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex justify-end gap-1">
                                <button
                                  onClick={() => setTabsUserId(u.id)}
                                  disabled={!u.manageable && !u.is_self}
                                  aria-label={`Tabs for ${u.name}`}
                                  title={u.is_self ? "Switch your tabs on or off" : u.manageable ? `Switch tabs on or off for ${u.name}` : `Only someone above L${u.level} can change this user's tabs`}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-bold text-[#0f5448] hover:bg-emerald-50 disabled:pointer-events-none disabled:opacity-30"
                                >
                                  <LayoutGrid size={14} />
                                  Tabs
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingUser(u);
                                    setUserDialog(true);
                                  }}
                                  aria-label={`Edit ${u.name}`}
                                  disabled={!u.manageable && !u.is_self}
                                  title={u.is_self ? "Edit your profile" : !u.manageable ? `Only someone above L${u.level} can edit this user` : undefined}
                                  className="disabled:pointer-events-none disabled:opacity-30 grid size-8 place-items-center rounded-lg text-[#698078] hover:bg-emerald-50"
                                >
                                  <Pencil size={15} />
                                </button>
                                <button
                                  onClick={() => deleteUser(u)}
                                  disabled={!u.manageable}
                                  aria-label={`Delete ${u.name}`}
                                  className="grid size-8 place-items-center rounded-lg text-[#9aaba6] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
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
                  title="Roles & permission matrix"
                  subtitle="Select a role and switch individual module access"
                >
                  <div
                    id="roles-panel"
                    className="grid min-h-[520px] lg:grid-cols-[250px_minmax(0,1fr)]"
                  >
                    <aside className="border-r border-[#e8f0ed] p-3">
                      {roles.map((role) => (
                        <button
                          key={role.id}
                          onClick={() => setSelectedRoleId(role.id)}
                          className={cn(
                            "mb-1 flex w-full items-center gap-3 rounded-[10px] p-3 text-left",
                            selectedRoleId === role.id
                              ? "bg-[#edf7f4]"
                              : "hover:bg-[#f7faf9]",
                          )}
                        >
                          <span
                            className="size-3 rounded-full"
                            style={{ backgroundColor: role.color }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 truncate text-sm font-black text-[#31584f]">
                              {role.name}
                              {!role.manageable && <Lock size={12} className="text-[#9aaba6]" aria-label="Read only for you" />}
                            </span>
                            <span className="block text-xs text-[#8aa098]">
                              {levelLabel(role.level)} · {role.user_count} users ·{" "}
                              {role.permissions.length} permissions
                            </span>
                          </span>
                        </button>
                      ))}
                    </aside>
                    <div className="p-5">
                      <div className="mb-5 flex items-center justify-between">
                        <div>
                          <h4 className="font-black text-[#153d34]">
                            {selectedRole?.name}
                          </h4>
                          <p className="mt-1 text-xs text-[#789088]">
                            {selectedRole?.description}
                          </p>
                          {selectedRole && <p className="mt-2 inline-flex rounded-full bg-[#f2f7f5] px-2.5 py-1 text-[11px] font-black text-[#0f5448]">{levelLabel(selectedRole.level)}</p>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => {
                              if (!selectedRole) return;
                              setEditingRole(selectedRole);
                              setRoleDialog(true);
                            }}
                            disabled={!selectedRole?.manageable}
                            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#d8e5e0] px-3 text-xs font-black text-[#31584f] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Pencil size={14} />
                            Edit
                          </button>
                          <button
                            onClick={() => selectedRole && deleteRole(selectedRole)}
                            disabled={!selectedRole?.manageable || selectedRole.is_system || selectedRole.user_count > 0}
                            title={!selectedRole?.manageable ? "This role is at or above your level" : selectedRole?.is_system ? "System roles cannot be deleted" : selectedRole?.user_count ? "Remove users from this role first" : "Delete role"}
                            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-rose-200 px-3 text-xs font-black text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={14} />
                            Delete
                          </button>
                          <button
                            onClick={savePermissions}
                            disabled={!selectedRole?.manageable}
                            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#0f5448] px-4 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Save size={15} />
                            Save permissions
                          </button>
                        </div>
                      </div>
                      {selectedRole && !selectedRole.manageable && (
                        <p className="mb-4 flex items-start gap-2 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800"><Lock size={14} className="mt-0.5 shrink-0" />Read only. This is a {levelLabel(selectedRole.level)} role and you are {levelLabel(sessionUser?.level ?? 5)}. Only a higher level can change its rights.{sessionUser?.roles.some((r) => r.id === selectedRole.id) && <> To switch tabs on or off for yourself, use the <b>Tabs</b> button next to your name in the Users list above.</>}</p>
                      )}
                      {selectedRole?.manageable && (
                        <p className="mb-4 text-xs text-[#789088]">You can switch any right given to this role on or off. New rights can only be added if you hold them yourself, and rights switched off by a higher level stay locked.</p>
                      )}
                      <div className="space-y-5">
                        {groupedPermissions.map(([module, items]) => (
                          <fieldset key={module}>
                            <legend className="mb-2 text-[11px] font-black uppercase tracking-[.12em] text-[#ef6c3b]">
                              {module}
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
                                        ? "border-[#b8d6ce] bg-[#f1f8f6]"
                                        : "border-[#e1eae7]",
                                    )}
                                  >
                                    <div className="flex-1">
                                      <p className="text-sm font-black text-[#31584f]">
                                        {permission.name}
                                      </p>
                                      <p className="mt-0.5 text-xs text-[#8aa098]">
                                        {permission.description}
                                      </p>
                                    </div>
                                    {(() => { const g = selectedRole?.grants.find((x) => x.permission_id === permission.id); return g && !permission.grantable ? <span className="shrink-0 rounded-full bg-[#f2f7f5] px-2 py-0.5 text-[10px] font-black text-[#54736b]">{g.active ? `Given by L${g.set_by_level}` : `Off by L${g.set_by_level}`}</span> : null; })()}
                                    <Switch
                                      label={permission.name}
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
                title="Change password"
                subtitle="Use at least 10 characters with uppercase, lowercase and a number"
              >
                <form
                  onSubmit={changePassword}
                  className="grid gap-4 p-5 sm:grid-cols-2"
                >
                  <FloatingInput
                    required
                    type="password"
                    label="Current password"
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
                    label="New password"
                    value={passwords.new_password}
                    onChange={(e) =>
                      setPasswords({
                        ...passwords,
                        new_password: e.target.value,
                      })
                    }
                  />
                  <footer className="flex justify-end sm:col-span-2">
                    <button className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#0f5448] px-4 text-xs font-black text-white">
                      <KeyRound size={15} />
                      Update password
                    </button>
                  </footer>
                </form>
              </Panel>
              {sessionUser?.permissions.includes("audit.view") && (
                <Panel
                  title="Security audit log"
                  subtitle="Recent administrative and access-control changes"
                >
                  <div className="divide-y divide-[#e8f0ed]">
                    {auditRows.length ? (
                      paginate(auditRows, auditPage, 10).map((row) => (
                        <div
                          key={row.id}
                          className="flex items-center gap-3 px-5 py-3"
                        >
                          <span className="grid size-9 place-items-center rounded-[10px] bg-[#edf7f4] text-[#0f5448]">
                            <LockKeyhole size={16} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-black text-[#31584f]">
                              {row.action.replaceAll(".", " ")}
                            </p>
                            <p className="mt-0.5 text-xs text-[#789088]">
                              {row.actor_name ?? "System"} · {row.entity_type}
                            </p>
                          </div>
                          <time className="text-xs font-semibold text-[#8aa098]">
                            {new Intl.DateTimeFormat("en-PK", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(row.created_at))}
                          </time>
                        </div>
                      ))
                    ) : (
                      <p className="p-8 text-center text-sm text-[#789088]">
                        No audit events yet.
                      </p>
                    )}
                  </div>
                  {auditRows.length > 10 && <Pagination page={auditPage} pageSize={10} total={auditRows.length} onPageChange={setAuditPage} />}
                </Panel>
              )}
            </>
          )}
        </main>
      </div>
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
  email_alerts: "Show open high/critical safety incidents in the notification bell.",
  dispatch_alerts: "Alert when shipments run late or are waiting for a truck.",
  maintenance_alerts: "Alert for services due and expiring licences, insurance and fitness.",
  invoice_alerts: "Alert when invoices pass their due date.",
  live_tracking: "Auto-refresh the Live tracking map every 30 seconds.",
  route_optimization: "Suggest the best-fit truck (smallest that carries the load) when creating a load.",
  driver_hours_alerts: "Alert when a driver reaches 7+ driving hours today.",
};

function PreferencePanel({
  title,
  values,
  keys,
  onSave,
}: {
  title: string;
  values: Record<string, unknown>;
  keys?: [string, string][];
  onSave: (settings: Record<string, unknown>) => void;
}) {
  const items = keys ?? [
    ["live_tracking", "Live GPS tracking"],
    ["email_alerts", "Exception email alerts"],
    ["route_optimization", "Automatic route optimization"],
  ];
  const [draft, setDraft] = useState<Record<string, unknown>>(values);
  useEffect(() => setDraft(values), [values]);
  return (
    <Panel
      title={title}
      subtitle="Switch workspace automation and operational behavior"
      action={
        <button
          onClick={() => onSave(draft)}
          className="inline-flex h-9 items-center gap-2 rounded-[9px] bg-[#0f5448] px-3 text-xs font-black text-white"
        >
          <Save size={14} />
          Save
        </button>
      }
    >
      <div className="divide-y divide-[#e8f0ed] px-5">
        {items.map(([key, label]) => (
          <div key={key} className="flex items-center gap-4 py-4">
            <div className="flex-1">
              <p className="text-sm font-black text-[#31584f]">{label}</p>
              <p className="mt-1 text-xs text-[#8aa098]">
                {preferenceHelp[key] ?? "Apply this preference across the organization."}
              </p>
            </div>
            <Switch
              label={label}
              checked={draft[key] !== false}
              onChange={(value) => setDraft({ ...draft, [key]: value })}
            />
          </div>
        ))}
      </div>
    </Panel>
  );
}
