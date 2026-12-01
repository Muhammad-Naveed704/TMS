"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { LOCALE_STORAGE_KEY, setCurrentLocale, translate, type Locale, type Vars } from "@/lib/i18n";

type LanguageContextValue = {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (locale: Locale) => void;
  /** Translate English UI text into the chosen language. */
  t: (text: string, vars?: Vars) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);
const listeners = new Set<() => void>();

function readLocale(): Locale {
  try { return window.localStorage.getItem(LOCALE_STORAGE_KEY) === "ur" ? "ur" : "en"; } catch { return "en"; }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (event.key === LOCALE_STORAGE_KEY) listener(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

/** Keeps the chosen language (English / Urdu) per device and switches the page direction to right-to-left for Urdu. */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(subscribe, readLocale, () => "en" as Locale);
  const dir = locale === "ur" ? "rtl" : "ltr";
  setCurrentLocale(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  const setLocale = useCallback((next: Locale) => {
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, next); } catch { /* private mode: still switch for this tab */ }
    setCurrentLocale(next);
    listeners.forEach((listener) => listener());
  }, []);

  const t = useCallback((text: string, vars?: Vars) => translate(locale, text, vars), [locale]);
  const value = useMemo(() => ({ locale, dir: dir as "ltr" | "rtl", setLocale, t }), [locale, dir, setLocale, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}

/** Shortcut: `const t = useT();` then `t("New booking")`. */
export const useT = () => useLanguage().t;
