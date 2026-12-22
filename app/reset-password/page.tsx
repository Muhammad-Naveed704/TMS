"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Check, KeyRound, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { AuthFrame } from "@/components/auth/auth-frame";
import { FloatingInput } from "@/components/ui/floating-input";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import { hasErrors, PASSWORD_RULES, passwordProblems, toastError, toastFieldErrors, type FieldErrors } from "@/lib/validation";

function ResetForm() {
  const router = useRouter();
  const t = useT();
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!token) { setState("invalid"); return; }
      try { const r = await api.get<{ email: string }>(`/api/auth/reset-password?token=${encodeURIComponent(token)}`); setMaskedEmail(r.email); setState("ready"); }
      catch { setState("invalid"); }
    }, 0);
    return () => clearTimeout(timer);
  }, [token]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems = passwordProblems(form.password);
    const found: FieldErrors = {
      password: !form.password ? t("New password is required") : problems.length ? t("Password needs: {rules}", { rules: problems.map((rule) => t(rule)).join(", ").toLowerCase() }) : undefined,
      confirm: form.confirm !== form.password ? t("Passwords do not match") : undefined,
    };
    setErrors(found);
    if (hasErrors(found)) return toastFieldErrors(found);
    setBusy(true);
    try {
      await api.post("/api/auth/reset-password", { token, new_password: form.password });
      toast.success(t("Password changed"), { description: t("Sign in with your new password.") });
      router.replace("/login");
    } catch (err) { toastError(err, t("Could not reset the password")); }
    finally { setBusy(false); }
  }

  if (state === "checking") return <p className="flex items-center gap-2 text-sm text-(--fp-tx-789088)"><RefreshCw size={16} className="animate-spin" />{t("Checking your link…")}</p>;
  if (state === "invalid") return <div className="space-y-5">
    <div className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle size={20} className="shrink-0" /><p>{t("This reset link is invalid, already used or expired (links last 30 minutes).")}</p></div>
    <Link href="/forgot-password" className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-black text-white">{t("Request a new link")}</Link>
  </div>;
  return <form onSubmit={submit} noValidate className="space-y-4">
    <p className="rounded-xl bg-(--fp-bg-f2f7f5) px-3 py-2 text-xs font-bold text-(--fp-tx-0f5448)">{t("Account:")} <span className="keep-ltr inline-block">{maskedEmail}</span></p>
    <FloatingInput type="password" label={t("New password")} placeholder={t("e.g. Fleet-Secure-2027")} autoComplete="new-password" leftIcon={<KeyRound size={17} />} value={form.password} error={errors.password} onChange={(e) => { setForm({ ...form, password: e.target.value }); setErrors({ ...errors, password: undefined }); }} />
    <ul className="grid gap-1 text-xs sm:grid-cols-2">{PASSWORD_RULES.map((rule) => { const ok = rule.test(form.password); return <li key={rule.label} className={cn("flex items-center gap-1.5", ok ? "text-emerald-700" : "text-(--fp-tx-8ba099)")}><Check size={13} className={ok ? "" : "opacity-30"} />{t(rule.label)}</li>; })}</ul>
    <FloatingInput type="password" label={t("Confirm new password")} placeholder={t("Type it again")} autoComplete="new-password" leftIcon={<KeyRound size={17} />} value={form.confirm} error={errors.confirm} onChange={(e) => { setForm({ ...form, confirm: e.target.value }); setErrors({ ...errors, confirm: undefined }); }} />
    <button disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) text-sm font-black text-white shadow-[0_10px_26px_rgba(15,84,72,.2)] transition hover:bg-(--fp-bg-0b4138) disabled:opacity-60">{busy ? <RefreshCw size={17} className="animate-spin" /> : <Check size={17} />}{t("Set new password")}</button>
    <Link href="/login" className="inline-flex items-center gap-1.5 text-sm font-bold text-(--fp-tx-0f5448) hover:underline"><ArrowLeft size={15} className="rtl:rotate-180" />{t("Back to sign in")}</Link>
  </form>;
}

export default function ResetPasswordPage() {
  return <AuthFrame eyebrow="Reset password" title="Choose a new password" subtitle="Your new password signs you out of every other device.">
    <Suspense fallback={null}><ResetForm /></Suspense>
  </AuthFrame>;
}
