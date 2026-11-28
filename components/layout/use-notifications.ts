"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api-client";

export type NotificationItem = { id: string; type: string; severity: "info" | "warning" | "danger"; title: string; detail: string; href: string; at: string | null };
type Snapshot = { items: NotificationItem[]; counts: Record<string, number>; loaded: boolean };

// One shared poll for the bell and the sidebar badges.
let snapshot: Snapshot = { items: [], counts: {}, loaded: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let subscribers = 0;

async function refresh() {
  try {
    const data = await api.get<{ items: NotificationItem[]; counts: Record<string, number> }>("/api/notifications");
    snapshot = { ...data, loaded: true };
    listeners.forEach((listener) => listener());
  } catch { /* keep last snapshot */ }
}

export function refreshNotifications() { return refresh(); }

export function useNotifications() {
  const data = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => snapshot,
    () => snapshot,
  );
  useEffect(() => {
    subscribers += 1;
    if (!timer) { refresh(); timer = setInterval(refresh, 60_000); }
    return () => { subscribers -= 1; if (!subscribers && timer) { clearInterval(timer); timer = null; } };
  }, []);
  return data;
}
