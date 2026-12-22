"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, MailCheck, RefreshCw, Send } from "lucide-react";
import { api } from "@/lib/api-client";
import { AuthFrame } from "@/components/auth/auth-frame";
import { FloatingInput } from "@/components/ui/floating-input";
import { isEmail, toastError } from "@/lib/validation";
import { useT } from "@/components/i18n/language-provider";

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = !email.trim() ? t("Email is required") : !isEmail(email) ? t("Enter a valid email address") : undefined;
    setError(problem);
    if (problem) return;
    setBusy(true);
    try { const result = await api.post<{ message: string }>("/api/auth/forgot-password", { email: email.trim() }); setSent(result.message); }
    catch (err) { toastError(err, t("Could not send the reset link")); }
    finally { setBusy(false); }
  }

  return <AuthFrame eyebrow="Forgot password" title="Reset your password" subtitle="Enter the email you sign in with and we will send you a link to choose a new password.">
    {sent ? <div className="space-y-5">
      <div className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><MailCheck size={20} className="shrink-0" /><p>{sent}</p></div>
      <p className="text-xs text-(--fp-tx-789088)">{t("Didn't get it? Check spam, or try again in a few minutes.")}</p>
      <Link href="/login" className="inline-flex items-center gap-1.5 text-sm font-bold text-(--fp-tx-0f5448) hover:underline"><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back to sign in")}</Link>
    </div> : <form onSubmit={submit} noValidate className="space-y-5">
      <FloatingInput type="email" label={t("Email address")} placeholder={t("e.g. you@company.com")} autoComplete="username" leftIcon={<Mail size={17} />} value={email} error={error} onChange={(e) => { setEmail(e.target.value); setError(undefined); }} />
      <button disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-black text-white shadow-[0_10px_26px_rgba(15,84,72,.2)] transition hover:bg-(--fp-bg-0b4138) disabled:opacity-60">{busy ? <RefreshCw size={17} className="animate-spin" /> : <Send size={16} />}{t("Send reset link")}</button>
      <Link href="/login" className="inline-flex items-center gap-1.5 text-sm font-bold text-(--fp-tx-0f5448) hover:underline"><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back to sign in")}</Link>
    </form>}
  </AuthFrame>;
}
