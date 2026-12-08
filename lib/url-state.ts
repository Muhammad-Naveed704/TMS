"use client";

import { useEffect } from "react";

/**
 * Keeps "which record / sub-page is open" in the address bar, so a refresh (or a shared link) reopens the same
 * view instead of dropping back to the list. Uses replaceState: no extra history entries, no reload.
 * Next.js picks up native history calls, so useSearchParams sees the change too.
 */
export function setUrlParams(patch: Record<string, string | null | undefined | false>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    const next = value ? String(value) : null;
    if (url.searchParams.get(key) === next) continue;
    if (next) url.searchParams.set(key, next); else url.searchParams.delete(key);
    changed = true;
  }
  if (changed) window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

/** Read one param on the client (null on the server). */
export function readUrlParam(key: string) {
  if (typeof window === "undefined") return null;
  return new URL(window.location.href).searchParams.get(key);
}

/** Mirror the given values into the URL whenever they change. */
export function useUrlSync(values: Record<string, string | null | undefined | false>) {
  const json = JSON.stringify(values);
  useEffect(() => { setUrlParams(JSON.parse(json)); }, [json]);
}
