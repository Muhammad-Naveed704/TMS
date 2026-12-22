"use client";

import { Languages } from "lucide-react";
import { useLanguage } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

/** English ⇄ اردو switch. The button shows the language in use now ("ENG" or "اردو"); clicking switches to the other. */
export function LanguageToggle({ className }: { className?: string }) {
  const { locale, setLocale, t } = useLanguage();
  const next = locale === "ur" ? "en" : "ur";
  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      aria-label={t("Change language")}
      title={t("Change language")}
      className={cn(
        "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-bold text-(--fp-tx-0f5448) transition hover:border-(--fp-ln-b6cdc5) hover:bg-(--fp-bg-f2f7f5)",
        className,
      )}
    >
      <Languages size={16} className="shrink-0" />
      {locale === "ur" ? (
        <span lang="ur" dir="rtl" className="font-[family-name:'FP_Urdu',var(--font-urdu)] text-[13px] leading-6">
          اردو
        </span>
      ) : (
        <span lang="en" dir="ltr" className="font-[family-name:var(--font-sans)] tracking-wide">
          ENG
        </span>
      )}
    </button>
  );
}
