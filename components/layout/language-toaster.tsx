"use client";

import { Toaster } from "sonner";
import { useLanguage } from "@/components/i18n/language-provider";

/** Toasts follow the chosen language: top-right for English, top-left and right-to-left for Urdu. */
export function LanguageToaster() {
  const { dir } = useLanguage();
  return <Toaster richColors closeButton position={dir === "rtl" ? "top-left" : "top-right"} dir={dir} />;
}
