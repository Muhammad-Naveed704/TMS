"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, KeyRound, RefreshCw, ShieldAlert, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { qrMatrix, qrSvgPath } from "@/lib/qr";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/auth/auth-provider";

// Settings stays in English.

type Status = { enabled: boolean; enabledAt: string | null; backupCodesLeft: number; companyRequiresForAdmins: boolean; requiredForMe: boolean };
type Stage =
  | { kind: "idle" }
  | { kind: "password"; purpose: "setup" | "codes" | "off" }
  | { kind: "scan"; secret: string; uri: string }
  | { kind: "codes"; codes: string[] };

const card = "overflow-hidden rounded-[16px] border border-(--fp-ln-d8e5e0) bg-surface";
const input = "h-11 w-full rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-sm text-(--fp-tx-153d34) outline-none focus:border-(--fp-ln-0f5448)";
const primary = "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white transition-colors hover:bg-(--fp-bg-0b4239) disabled:opacity-60";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-4 text-sm font-semibold text-(--fp-tx-36574e) transition-colors hover:bg-(--fp-bg-f2f7f5) disabled:opacity-60";

function QrCode({ text }: { text: string }) {
  const { path, size } = useMemo(() => qrSvgPath(qrMatrix(text)), [text]);
  return <svg viewBox={`0 0 ${size} ${size}`} className="size-48 rounded-xl border border-(--fp-ln-e3ece8) bg-surface" shapeRendering="crispEdges" role="img" aria-label="QR code for the authenticator app">
    <rect width={size} height={size} fill="#fff" /><path d={path} fill="#0b2a24" />
  </svg>;
}

/** Your own two-step login: turn on with an authenticator app, backup codes, turn off. Plus the company rule for admins. */
export function TwoStepLoginPanel({ canManageCompany }: { canManageCompany: boolean }) {
  const { refresh } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [version, setVersion] = useState(0);
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [rule, setRule] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<Status>("/api/auth/two-factor").then((data) => { if (alive) { setStatus(data); setRule(data.companyRequiresForAdmins); } }).catch(() => undefined);
    return () => { alive = false; };
  }, [version]);

  const reload = () => setVersion((v) => v + 1);
  const reset = () => { setStage({ kind: "idle" }); setPassword(""); setCode(""); };

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    if (stage.kind !== "password") return;
    setBusy(true);
    try {
      if (stage.purpose === "setup") {
        const result = await api.post<{ secret: string; uri: string }>("/api/auth/two-factor/setup", { password });
        setStage({ kind: "scan", ...result });
      } else if (stage.purpose === "codes") {
        const result = await api.post<{ backupCodes: string[] }>("/api/auth/two-factor/backup-codes", { password });
        setStage({ kind: "codes", codes: result.backupCodes }); reload();
      } else {
        await api.delete("/api/auth/two-factor", { password, code });
        toast.success("Two-step login is off"); reset(); reload(); await refresh();
      }
      setPassword(""); setCode("");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Something went wrong"); }
    finally { setBusy(false); }
  }

  async function confirmCode(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api.put<{ backupCodes: string[] }>("/api/auth/two-factor/setup", { code });
      toast.success("Two-step login is on");
      setStage({ kind: "codes", codes: result.backupCodes }); setCode(""); reload(); await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "That code is not right"); }
    finally { setBusy(false); }
  }

  async function saveRule(next: boolean) {
    setRule(next);
    try {
      await api.patch("/api/settings", { settings: { require_two_factor_admins: next } });
      toast.success(next ? "Company admins must now use two-step login" : "Two-step login is now optional for company admins");
      reload(); await refresh();
    } catch (error) { setRule(!next); toast.error(error instanceof Error ? error.message : "Could not save"); }
  }

  if (!status) return <section className={cn(card, "p-8 text-center text-sm text-(--fp-tx-789088)")}>Loading…</section>;

  return <div className="space-y-4">
    {status.requiredForMe && status.companyRequiresForAdmins && !status.enabled && <div className="flex items-start gap-3 rounded-[14px] border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <ShieldAlert size={18} className="mt-0.5 shrink-0" />
      <p><b className="font-semibold">Your company requires two-step login for company admins.</b> Turn it on below to keep using FleetPulse.</p>
    </div>}

    <section className={card}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-(--fp-ln-e8f0ed) px-5 py-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)"><Smartphone size={18} /></span>
          <div>
            <h3 className="font-semibold text-(--fp-tx-153d34)">Two-step login</h3>
            <p className="mt-1 max-w-xl text-xs text-(--fp-tx-789088)">After your password, FleetPulse asks for a 6-digit code from an app on your phone (Google Authenticator, Microsoft Authenticator or Authy). A stolen password alone is then not enough.</p>
          </div>
        </div>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", status.enabled ? "bg-(--fp-bg-e9f5f1) text-(--fp-tx-0f5448)" : "bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)")}>
          {status.enabled ? <ShieldCheck size={13} /> : <ShieldOff size={13} />}{status.enabled ? "On" : "Off"}
        </span>
      </header>

      <div className="p-5">
        {stage.kind === "idle" && (status.enabled
          ? <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-(--fp-ln-e8f0ed) p-3"><dt className="text-xs text-(--fp-tx-89a099)">Turned on</dt><dd className="mt-1 text-sm font-semibold text-(--fp-tx-153d34)">{status.enabledAt ? new Intl.DateTimeFormat("en-PK", { dateStyle: "medium" }).format(new Date(status.enabledAt)) : "—"}</dd></div>
              <div className="rounded-xl border border-(--fp-ln-e8f0ed) p-3"><dt className="text-xs text-(--fp-tx-89a099)">Backup codes left</dt><dd className={cn("mt-1 text-sm font-semibold", status.backupCodesLeft <= 3 ? "text-amber-700" : "text-(--fp-tx-153d34)")}>{status.backupCodesLeft} of 10</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} onClick={() => setStage({ kind: "password", purpose: "codes" })}><RefreshCw size={15} />New backup codes</button>
              {!(status.requiredForMe && status.companyRequiresForAdmins) && <button type="button" className={cn(secondary, "text-rose-700 hover:bg-rose-50")} onClick={() => setStage({ kind: "password", purpose: "off" })}><ShieldOff size={15} />Turn off</button>}
            </div>
          </div>
          : <button type="button" className={primary} onClick={() => setStage({ kind: "password", purpose: "setup" })}><ShieldCheck size={16} />Turn on two-step login</button>)}

        {stage.kind === "password" && <form onSubmit={submitPassword} className="max-w-sm space-y-3">
          <p className="text-sm text-(--fp-tx-36574e)">{stage.purpose === "setup" ? "Enter your password to start." : stage.purpose === "codes" ? "Enter your password. Your old backup codes will stop working." : "Enter your password and a code from your app (or a backup code)."}</p>
          <input type="password" required autoFocus autoComplete="current-password" placeholder="Your password" value={password} onChange={(event) => setPassword(event.target.value)} className={input} />
          {stage.purpose === "off" && <input required inputMode="text" autoComplete="one-time-code" placeholder="6-digit code or backup code" value={code} onChange={(event) => setCode(event.target.value)} className={cn(input, "tracking-widest")} />}
          <div className="flex gap-2">
            <button disabled={busy} className={stage.purpose === "off" ? cn(primary, "bg-rose-solid-strong hover:bg-rose-solid-deep") : primary}>{busy && <RefreshCw size={15} className="animate-spin" />}{stage.purpose === "off" ? "Turn off" : "Continue"}</button>
            <button type="button" className={secondary} onClick={reset}>Cancel</button>
          </div>
        </form>}

        {stage.kind === "scan" && <div className="grid gap-6 md:grid-cols-[auto_1fr]">
          <div className="space-y-2">
            <QrCode text={stage.uri} />
            <p className="text-center text-[11px] text-(--fp-tx-89a099)">Scan with your authenticator app</p>
          </div>
          <form onSubmit={confirmCode} className="max-w-md space-y-4">
            <ol className="list-decimal space-y-1.5 ps-5 text-sm text-(--fp-tx-36574e)">
              <li>Open the authenticator app on your phone and tap <b className="font-semibold">+</b> / <b className="font-semibold">Add account</b>.</li>
              <li>Scan the QR code. It appears as <b className="font-semibold">FleetPulse</b>.</li>
              <li>Type the 6-digit code the app shows.</li>
            </ol>
            <details className="rounded-xl border border-(--fp-ln-e8f0ed) p-3 text-xs text-(--fp-tx-5f7e75)">
              <summary className="cursor-pointer font-semibold text-(--fp-tx-36574e)">Cannot scan? Enter this key instead</summary>
              <div className="mt-2 flex items-center gap-2">
                <code className="keep-ltr break-all rounded-lg bg-(--fp-bg-f6faf8) px-2 py-1.5 font-mono text-[13px] tracking-wider text-(--fp-tx-153d34)">{stage.secret.match(/.{1,4}/g)?.join(" ")}</code>
                <button type="button" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-(--fp-bg-f2f7f5)" aria-label="Copy key" onClick={() => navigator.clipboard.writeText(stage.secret).then(() => toast.success("Key copied"))}><Copy size={14} /></button>
              </div>
              <p className="mt-2">Account: your email · Type: time based</p>
            </details>
            <input required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} className={cn(input, "max-w-[200px] text-center font-mono text-lg tracking-[.4em]")} />
            <div className="flex gap-2">
              <button disabled={busy || code.length !== 6} className={primary}>{busy ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}Turn on</button>
              <button type="button" className={secondary} onClick={reset}>Cancel</button>
            </div>
          </form>
        </div>}

        {stage.kind === "codes" && <BackupCodes codes={stage.codes} onDone={reset} />}
      </div>
    </section>

    {canManageCompany && <section className={cn(card, "flex flex-wrap items-center justify-between gap-4 px-5 py-4")}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-f2f6f4) text-(--fp-tx-5f7e75)"><KeyRound size={18} /></span>
        <div>
          <h3 className="font-semibold text-(--fp-tx-153d34)">Require for company admins</h3>
          <p className="mt-1 max-w-xl text-xs text-(--fp-tx-789088)">Company admins (Level 1) can change almost everything, so their accounts matter most. When on, an admin without two-step login is sent here to turn it on before using the app.</p>
        </div>
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-(--fp-tx-36574e)">
        <input type="checkbox" className="peer sr-only" checked={Boolean(rule)} onChange={(event) => saveRule(event.target.checked)} />
        <span className="relative h-6 w-11 rounded-full bg-(--fp-bg-cfdcd7) transition-colors after:absolute after:start-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-surface after:transition-transform peer-checked:bg-(--fp-bg-0f5448) peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5" />
        {rule ? "Required" : "Optional"}
      </label>
    </section>}
  </div>;
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = `FleetPulse backup codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join("\n")}\n`;
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url; link.download = "fleetpulse-backup-codes.txt"; link.click();
    URL.revokeObjectURL(url);
    setSaved(true);
  }
  return <div className="space-y-4">
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
      <ShieldAlert size={17} className="mt-0.5 shrink-0" />
      <p><b className="font-semibold">Save these backup codes now.</b> If you lose your phone, each code lets you sign in once. They will not be shown again.</p>
    </div>
    <ul className="keep-ltr grid max-w-md grid-cols-2 gap-2 rounded-xl border border-(--fp-ln-e8f0ed) bg-(--fp-bg-f9fbfa) p-4 font-mono text-sm text-(--fp-tx-153d34)">
      {codes.map((item) => <li key={item} className="tracking-wider">{item}</li>)}
    </ul>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondary} onClick={download}><Download size={15} />Download</button>
      <button type="button" className={secondary} onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => { setSaved(true); toast.success("Codes copied"); })}><Copy size={15} />Copy</button>
      <button type="button" className={primary} disabled={!saved} onClick={onDone} title={saved ? undefined : "Download or copy the codes first"}><Check size={15} />I saved them</button>
    </div>
  </div>;
}
