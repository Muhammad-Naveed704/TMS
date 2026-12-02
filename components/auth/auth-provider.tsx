"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";

export type SessionUser = {
  id: string; organizationId: string; name: string; email: string; phone: string | null;
  jobTitle: string | null; status: string; forcePasswordChange: boolean;
  twoFactorEnabled: boolean; twoFactorRequired: boolean; isOwner: boolean;
  roles: { id: string; code: string; name: string; color: string; level: number }[]; permissions: string[];
  /** 0 = Super Admin, 1 = top management … 4 = staff (5 = no role). Can only manage roles / users with a higher number. */
  level: number;
};
type AuthContextValue = { user: SessionUser | null; loading: boolean; refresh: () => Promise<SessionUser | null>; logout: () => Promise<void>; can: (permission: string) => boolean };
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null); const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => { setLoading(true); try { const current = await api.get<SessionUser>("/api/auth/me"); setUser(current); return current; } catch { setUser(null); return null; } finally { setLoading(false); } }, []);
  useEffect(() => {
    let alive = true;
    api.get<SessionUser>("/api/auth/me")
      .then((current) => { if (alive) setUser(current); })
      .catch(() => { if (alive) setUser(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const logout = useCallback(async () => { await fetch("/api/auth/logout", { method: "POST" }); setUser(null); }, []);
  const value = useMemo(() => ({ user, loading, refresh, logout, can: (permission: string) => Boolean(user?.permissions.includes(permission)) }), [user, loading, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() { const context = useContext(AuthContext); if (!context) throw new Error("useAuth must be used within AuthProvider"); return context; }
