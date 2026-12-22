"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, LockKeyhole, Mail, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api-client";
import { FloatingInput } from "@/components/ui/floating-input";
import { hasErrors, isEmail, toastError, toastFieldErrors, type FieldErrors } from "@/lib/validation";

/** Sign-in for the application owner team (separate from company users). Same look as the company login. */
export default function PlatformLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  function validate() {
    const next: FieldErrors = {
      email: !email.trim() ? "Email is required" : !isEmail(email) ? "Enter a valid email address" : undefined,
      password: !password ? "Password is required" : undefined,
    };
    setErrors(next);
    return next;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validate();
    if (hasErrors(found)) return toastFieldErrors(found);
    setBusy(true);
    try { await api.post("/api/platform/auth/login", { email: email.trim(), password }); router.replace("/platform"); }
    catch (error) { toastError(error, "Sign-in failed"); }
    finally { setBusy(false); }
  }

  return <main className="relative grid min-h-screen overflow-hidden bg-(--fp-bg-eaf2ef) lg:grid-cols-[1.05fr_.95fr]">
    <section className="relative hidden overflow-hidden bg-(--fp-bg-093f36) p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="absolute -left-24 top-1/3 size-96 rounded-full bg-emerald-400/10 blur-3xl" />
      <div className="absolute -right-20 -top-16 size-80 rounded-full bg-orange-400/15 blur-3xl" />
      <div className="relative flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-(--fp-bg-ef6c3b) shadow-2xl shadow-orange-950/30"><Building2 size={22} /></span><div><p className="text-xl font-black">FleetPulse</p><p className="text-[11px] font-black uppercase tracking-[.16em] text-fixed-orange-200">Platform console</p></div></div>
      <div className="relative max-w-xl">
        <p className="text-[11px] font-black uppercase tracking-[.18em] text-(--fp-tx-ff8b62)">Application owner</p>
        <h1 className="mt-4 text-5xl font-black leading-[1.08] tracking-[-.055em]">Every company on FleetPulse, in one place.</h1>
        <p className="mt-5 max-w-lg text-lg leading-8 text-fixed-emerald-100/65">Create company accounts, set up their admins, block or unblock accounts and keep a history of every action.</p>
      </div>
      <p className="relative flex items-center gap-2 text-sm text-fixed-emerald-100/60"><ShieldCheck size={16} />Company users never sign in here — they use their own company login.</p>
    </section>
    <section className="grid place-items-center p-4 sm:p-8">
      <form onSubmit={submit} noValidate className="w-full max-w-md rounded-[28px] border border-surface bg-surface/90 p-8 shadow-[0_24px_80px_rgba(9,63,54,.12)] backdrop-blur">
        <p className="text-[11px] font-black uppercase tracking-[.16em] text-(--fp-tx-ef6c3b)">Platform sign in</p>
        <h2 className="mt-2 text-3xl font-black tracking-[-.04em] text-(--fp-tx-102d27)">Owner console</h2>
        <p className="mt-2 text-sm text-(--fp-tx-789088)">Sign in with your platform team account.</p>
        <div className="mt-7 space-y-4">
          <FloatingInput type="email" label="Email" placeholder="e.g. owner@fleetpulse.local" autoComplete="username" leftIcon={<Mail size={17} />} value={email} error={errors.email}
            onChange={(e) => { setEmail(e.target.value); if (errors.email) setErrors({ ...errors, email: undefined }); }} />
          <FloatingInput type="password" label="Password" placeholder="Your platform password" autoComplete="current-password" leftIcon={<LockKeyhole size={17} />} value={password} error={errors.password}
            onChange={(e) => { setPassword(e.target.value); if (errors.password) setErrors({ ...errors, password: undefined }); }} />
        </div>
        <button disabled={busy} className="mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-black text-white shadow-lg shadow-emerald-950/15 transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{busy ? <RefreshCw size={16} className="animate-spin" /> : <LockKeyhole size={16} />}{busy ? "Signing in…" : "Sign in to platform"}</button>
      </form>
    </section>
  </main>;
}
