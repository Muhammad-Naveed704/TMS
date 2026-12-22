"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Building2, KeyRound, LockKeyhole, Mail, RefreshCw, ShieldCheck, Smartphone, Truck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/auth/auth-provider";
import { FloatingInput } from "@/components/ui/floating-input";
import { useT } from "@/components/i18n/language-provider";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { RouteWallpaper } from "@/components/auth/route-wallpaper";

export default function LoginPage() {
  const router = useRouter(); const { refresh } = useAuth(); const t = useT();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false); const [error, setError] = useState("");
  // Two-step login: after the password, the 6-digit code from the authenticator app (or a backup code).
  const [step, setStep] = useState<"password" | "code" | "company">("password");
  // Application owner: signed in with the platform account, now picks which company to open.
  const [companies, setCompanies] = useState<{ id: string; name: string; slug: string; status: string }[]>([]);
  const [opening, setOpening] = useState<string | null>(null); const [code, setCode] = useState(""); const [useBackup, setUseBackup] = useState(false);
  async function finish() { await refresh(); router.replace("/"); }
  async function submit(event: React.FormEvent) { event.preventDefault(); setLoading(true); setError(""); try { const result = await api.post<{ authenticated: boolean; twoFactor?: boolean; owner?: boolean; companies?: typeof companies }>("/api/auth/login", { email, password }); if (result.owner) { setCompanies(result.companies ?? []); setStep("company"); setPassword(""); return; } if (result.twoFactor) { setStep("code"); setCode(""); setPassword(""); return; } await finish(); } catch (err) { setError(err instanceof Error ? err.message : t("Sign in failed")); } finally { setLoading(false); } }
  async function submitCode(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const result = await api.post<{ usedBackupCode: boolean; backupCodesLeft: number }>("/api/auth/login/verify", { code });
      if (result.usedBackupCode) toast.warning(t("Backup code used. {count} left.", { count: result.backupCodesLeft }), { description: t("Make new backup codes in Settings → Two-step login.") });
      await finish();
    } catch (err) {
      const status = (err as { status?: number }).status;
      setError(err instanceof Error ? err.message : t("Sign in failed"));
      if (status === 401) { setStep("password"); setCode(""); }
    } finally { setLoading(false); }
  }
  async function openCompany(id: string) {
    setOpening(id); setError("");
    try { await api.post(`/api/platform/companies/${id}/open`, {}); await finish(); }
    catch (err) { setError(err instanceof Error ? err.message : t("Sign in failed")); }
    finally { setOpening(null); }
  }
  const companyPicker = <div className="mt-7 space-y-3">
    <p className="text-sm text-(--fp-tx-36574e)">{t("You signed in as the FleetPulse owner. Choose the company to open.")}</p>
    <ul className="max-h-80 space-y-2 overflow-y-auto">{companies.map((company) => <li key={company.id}><button type="button" disabled={company.status !== "active" || opening !== null} onClick={() => openCompany(company.id)} className="flex w-full items-center gap-3 rounded-xl border border-(--fp-ln-dce8e3) px-4 py-3 text-start transition hover:border-(--fp-ln-0f5448) hover:bg-(--fp-bg-f6faf8) disabled:opacity-50"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)"><Building2 size={17} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-(--fp-tx-153d34)">{company.name}</span><span className="block truncate text-xs text-(--fp-tx-789088)">{company.status === "active" ? company.slug : t("Blocked")}</span></span>{opening === company.id && <RefreshCw size={16} className="animate-spin text-(--fp-tx-0f5448)" />}</button></li>)}</ul>
    {!companies.length && <p className="rounded-xl bg-(--fp-bg-f6faf8) p-4 text-center text-sm text-(--fp-tx-789088)">{t("No companies yet. Create one in the owner console.")}</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-700">{error}</p>}
    <div className="flex items-center justify-between text-xs font-semibold"><button type="button" onClick={backToPassword} className="text-(--fp-tx-5f7e75) hover:underline">{t("Back")}</button><Link href="/platform" className="text-(--fp-tx-0f5448) hover:underline">{t("Open owner console")}</Link></div>
  </div>;
  function backToPassword() { setStep("password"); setCode(""); setError(""); setUseBackup(false); }
  const codeForm = <form onSubmit={submitCode} className="mt-7 space-y-5">
    <div className="flex items-start gap-3 rounded-xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f6faf8) p-3.5"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-(--fp-tx-0f5448)"><Smartphone size={18} /></span><p className="text-sm text-(--fp-tx-36574e)">{useBackup ? t("Enter one of your backup codes (like abcd-efgh). Each code works once.") : t("Open your authenticator app and enter the 6-digit code for FleetPulse.")}</p></div>
    <FloatingInput required autoFocus label={useBackup ? t("Backup code") : t("6-digit code")} placeholder={useBackup ? "abcd-efgh" : "123456"} inputMode={useBackup ? "text" : "numeric"} autoComplete="one-time-code" maxLength={useBackup ? 9 : 6} leftIcon={<KeyRound size={17} />} value={code} onChange={(event) => setCode(useBackup ? event.target.value : event.target.value.replace(/\D/g, ""))} className="keep-ltr tracking-[.3em]" />
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-700">{error}</p>}
    <button disabled={loading || code.length < 6} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{loading ? <RefreshCw size={17} className="animate-spin" /> : <ShieldCheck size={17} />}{t("Verify and sign in")}</button>
    <div className="flex items-center justify-between text-xs font-semibold"><button type="button" onClick={backToPassword} className="text-(--fp-tx-5f7e75) hover:underline">{t("Back")}</button><button type="button" onClick={() => { setUseBackup((value) => !value); setCode(""); setError(""); }} className="text-(--fp-tx-0f5448) hover:underline">{useBackup ? t("Use the app code instead") : t("Lost your phone? Use a backup code")}</button></div>
  </form>;
  return <main className="relative grid min-h-screen overflow-hidden bg-(--fp-bg-eaf2ef) lg:grid-cols-[1.05fr_.95fr]"><LanguageToggle className="absolute end-4 top-4 z-20 sm:end-6 sm:top-6" /><section className="relative hidden overflow-hidden bg-(--fp-bg-0f5448) p-12 text-white lg:flex lg:flex-col lg:justify-between"><RouteWallpaper /><div className="relative flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-(--fp-bg-ef6c3b)"><Truck size={25} /></span><div><h1 className="text-xl font-bold">FleetPulse</h1><p className="text-[11px] font-semibold uppercase tracking-[.16em] text-fixed-emerald-100/60">{t("Transport & customer system")}</p></div></div><motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative max-w-xl"><p className="text-[11px] font-semibold uppercase tracking-[.18em] text-(--fp-tx-8fd8c3)">{t("Safe login for your office")}</p><h2 className="mt-4 text-5xl font-bold leading-[1.08] tracking-[-.04em]">{t("Run your transport business easily.")}</h2><p className="mt-5 max-w-lg text-lg leading-8 text-fixed-emerald-100/65">{t("Bookings, trip planning, trucks, drivers, money and reports—each user sees only their own pages.")}</p><div className="mt-9 grid grid-cols-3 gap-3">{["Set who sees what","Safe login","Every change recorded"].map((item) => <div key={item} className="rounded-2xl border border-white/10 bg-(--fp-bg-0f5448) p-4"><ShieldCheck size={19} className="text-(--fp-tx-8fd8c3)" /><p className="mt-3 text-sm font-semibold">{t(item)}</p></div>)}</div></motion.div><p className="relative text-xs text-fixed-emerald-100/45">{t("FleetPulse Security")} · 2026</p></section><section className="flex items-center justify-center p-6 sm:p-10"><motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .4 }} className="w-full max-w-md"><div className="mb-8 flex items-center gap-3 lg:hidden"><span className="grid size-11 place-items-center rounded-2xl bg-(--fp-bg-ef6c3b) text-white"><Truck size={22} /></span><div><h1 className="font-black text-(--fp-tx-153d34)">FleetPulse</h1><p className="text-[10px] font-bold uppercase tracking-widest text-(--fp-tx-ef6c3b)">{t("Transport & customer system")}</p></div></div><div className="rounded-[24px] border border-(--fp-ln-d6e4df) bg-surface p-7 shadow-[0_24px_70px_rgba(15,84,72,.12)] sm:p-9"><div><p className="text-[11px] font-black uppercase tracking-[.14em] text-(--fp-tx-ef6c3b)">{t("Welcome back")}</p><h2 className="mt-2 text-3xl font-black tracking-[-.045em] text-(--fp-tx-153d34)">{t("Sign in to FleetPulse")}</h2><p className="mt-2 text-sm text-(--fp-tx-789088)">{step === "code" ? t("Step 2 of 2 · Two-step login") : step === "company" ? t("Owner sign-in") : t("Sign in with your company email.")}</p></div>{step === "company" ? companyPicker : step === "code" ? codeForm : <form onSubmit={submit} className="mt-7 space-y-5"><FloatingInput required type="email" label={t("Email address")} placeholder={t("e.g. you@company.com")} autoComplete="username" leftIcon={<Mail size={17} />} value={email} onChange={(event) => setEmail(event.target.value)} /><FloatingInput required type="password" label={t("Password")} placeholder={t("Your password")} autoComplete="current-password" leftIcon={<LockKeyhole size={17} />} value={password} onChange={(event) => setPassword(event.target.value)} /><div className="-mt-2 text-end"><Link href="/forgot-password" className="text-xs font-bold text-(--fp-tx-0f5448) hover:underline">{t("Forgot password?")}</Link></div>{error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-bold text-rose-700">{error}</p>}<button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-black text-white shadow-[0_10px_26px_rgba(15,84,72,.2)] transition hover:bg-(--fp-bg-0b4138) disabled:opacity-60">{loading ? <RefreshCw size={17} className="animate-spin" /> : <ShieldCheck size={17} />}{t("Sign in")}</button></form>}{process.env.NODE_ENV !== "production" && <div className="mt-6 rounded-xl border border-orange-100 bg-orange-50/70 p-3 text-xs text-(--fp-tx-8b5a41)"><strong>{t("Local development only:")}</strong> <span className="keep-ltr inline-block">admin@fleetpulse.local · Admin@123</span><br /><span className="text-(--fp-tx-a8775f)">{t("This hint is hidden in production. Change the password after first login.")}</span></div>}</div></motion.div></section></main>;
}
