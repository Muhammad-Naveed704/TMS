"use client";

import { Toaster } from "sonner";
import { useLanguage } from "@/components/i18n/language-provider";
import { useTheme } from "@/components/theme/theme-provider";

/** Toasts follow the chosen language (top-right for English, top-left and right-to-left for Urdu) and theme. */
export function LanguageToaster() {
  const { dir } = useLanguage();
  const { resolved } = useTheme();
  return <Toaster theme={resolved} richColors closeButton position={dir === "rtl" ? "top-left" : "top-right"} dir={dir} />;
}
