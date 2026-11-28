"use client";

import { ShieldCheck, Truck } from "lucide-react";

/** Shared layout for the public auth pages (forgot / reset password), matching the sign-in page. */
export function AuthFrame({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle: string; children: React.ReactNode }) {
  return <main className="relative grid min-h-screen overflow-hidden bg-[#eaf2ef] lg:grid-cols-[1.05fr_.95fr]">
    <section className="relative hidden overflow-hidden bg-[#093f36] p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="absolute -left-24 top-1/3 size-96 rounded-full bg-emerald-400/10 blur-3xl" />
      <div className="absolute -right-20 -top-16 size-80 rounded-full bg-orange-400/15 blur-3xl" />
      <div className="relative flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-[#ef6c3b] shadow-2xl shadow-orange-950/30"><Truck size={25} /></span><div><p className="text-xl font-black">FleetPulse</p><p className="text-[11px] font-black uppercase tracking-[.16em] text-orange-200">Enterprise TMS + CRM</p></div></div>
      <div className="relative max-w-xl"><p className="text-[11px] font-black uppercase tracking-[.18em] text-[#ff8b62]">Account security</p><h2 className="mt-4 text-5xl font-black leading-[1.08] tracking-[-.055em]">Get back to work safely.</h2><p className="mt-5 max-w-lg text-lg leading-8 text-emerald-100/65">Reset links are single-use, expire in 30 minutes and sign you out of every other device.</p></div>
      <p className="relative flex items-center gap-2 text-xs text-emerald-100/45"><ShieldCheck size={14} />FleetPulse Security</p>
    </section>
    <section className="flex items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-md rounded-[24px] border border-[#d6e4df] bg-white p-7 shadow-[0_24px_70px_rgba(15,84,72,.12)] sm:p-9">
        <p className="text-[11px] font-black uppercase tracking-[.14em] text-[#ef6c3b]">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-black tracking-[-.045em] text-[#153d34]">{title}</h1>
        <p className="mt-2 text-sm text-[#789088]">{subtitle}</p>
        <div className="mt-7">{children}</div>
      </div>
    </section>
  </main>;
}
