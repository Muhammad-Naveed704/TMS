"use client";

import { ShieldCheck, Truck } from "lucide-react";
import { useT } from "@/components/i18n/language-provider";
import { LanguageToggle } from "@/components/layout/language-toggle";

/** Shared layout for the public auth pages (forgot / reset password), matching the sign-in page. Pass English text; it is translated here. */
export function AuthFrame({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle: string; children: React.ReactNode }) {
  const t = useT();
  return <main className="relative grid min-h-screen overflow-hidden bg-(--fp-bg-eaf2ef) lg:grid-cols-[1.05fr_.95fr]">
    <LanguageToggle className="absolute end-4 top-4 z-20 sm:end-6 sm:top-6" />
    <section className="relative hidden overflow-hidden bg-(--fp-bg-093f36) p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="absolute -start-24 top-1/3 size-96 rounded-full bg-emerald-400/10 blur-3xl" />
      <div className="absolute -end-20 -top-16 size-80 rounded-full bg-orange-400/15 blur-3xl" />
      <div className="relative flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-(--fp-bg-ef6c3b) shadow-2xl shadow-orange-950/30"><Truck size={25} /></span><div><p className="text-xl font-black">FleetPulse</p><p className="text-[11px] font-black uppercase tracking-[.16em] text-fixed-orange-200">{t("Transport & customer system")}</p></div></div>
      <div className="relative max-w-xl"><p className="text-[11px] font-black uppercase tracking-[.18em] text-(--fp-tx-ff8b62)">{t("Password help")}</p><h2 className="mt-4 text-5xl font-black leading-[1.08] tracking-[-.055em]">{t("Get back to work safely.")}</h2><p className="mt-5 max-w-lg text-lg leading-8 text-fixed-emerald-100/65">{t("Reset links work once and last 30 minutes. Using one signs you out on every other device.")}</p></div>
      <p className="relative flex items-center gap-2 text-xs text-fixed-emerald-100/45"><ShieldCheck size={14} />{t("FleetPulse Security")}</p>
    </section>
    <section className="flex items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-md rounded-[24px] border border-(--fp-ln-d6e4df) bg-surface p-7 shadow-[0_24px_70px_rgba(15,84,72,.12)] sm:p-9">
        <p className="text-[11px] font-black uppercase tracking-[.14em] text-(--fp-tx-ef6c3b)">{t(eyebrow)}</p>
        <h1 className="mt-2 text-3xl font-black tracking-[-.045em] text-(--fp-tx-153d34)">{t(title)}</h1>
        <p className="mt-2 text-sm text-(--fp-tx-789088)">{t(subtitle)}</p>
        <div className="mt-7">{children}</div>
      </div>
    </section>
  </main>;
}
