"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

export type ThemeChoice = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "fleetpulse.theme";

/** Printed documents and public QR pages always stay light. */
const LIGHT_ONLY = /^\/(print|d)(\/|$)/;

/**
 * Runs in <head> before the first paint, so a dark page never flashes white on load.
 * Keep it in step with readChoice / resolve below.
 */
export const themeScript = `(function(){try{var c=localStorage.getItem("${THEME_STORAGE_KEY}");var d=c==="dark"||(c==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);if(d&&!${LIGHT_ONLY}.test(location.pathname))document.documentElement.classList.add("dark")}catch(e){}})()`;

type ThemeContextValue = {
  /** What the user picked. */
  choice: ThemeChoice;
  /** What is on screen now. */
  resolved: "light" | "dark";
  setChoice: (choice: ThemeChoice) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
const listeners = new Set<() => void>();
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function readChoice(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "dark" || value === "system" ? value : "light";
  } catch { return "light"; }
}
function subscribeChoice(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (event.key === THEME_STORAGE_KEY) listener(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
function subscribeSystem(listener: () => void) {
  const query = media();
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Light / dark / follow Windows. The choice is kept per device, like the language. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const choice = useSyncExternalStore(subscribeChoice, readChoice, () => "light" as ThemeChoice);
  const systemDark = useSyncExternalStore(subscribeSystem, () => media().matches, () => false);
  const resolved = choice === "dark" || (choice === "system" && systemDark) ? "dark" : "light";
  const pathname = usePathname();
  const applied = resolved === "dark" && !LIGHT_ONLY.test(pathname ?? "");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", applied);
  }, [applied]);

  const setChoice = useCallback((next: ThemeChoice) => {
    try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* private mode: still switch for this tab */ }
    listeners.forEach((listener) => listener());
  }, []);

  const value = useMemo(() => ({ choice, resolved: resolved as "light" | "dark", setChoice }), [choice, resolved, setChoice]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}
