"use client";

import { Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";

/** Branded logo with a spinning gradient ring. */
function LoaderMark({ size = "lg", dark = false }: { size?: "sm" | "lg"; dark?: boolean }) {
  const outer = size === "lg" ? "size-20" : "size-12";
  const inner = size === "lg" ? "inset-[5px] rounded-[20px]" : "inset-[4px] rounded-[13px]";
  return <div className={cn("fp-loader-float relative", outer)}>
    <div className={cn("fp-loader-ring absolute inset-0", size === "lg" ? "rounded-[24px]" : "rounded-2xl")} />
    <div className={cn("absolute grid place-items-center bg-[#ef6c3b] text-white shadow-[0_10px_30px_rgba(239,108,59,.35)]", inner, dark && "ring-2 ring-[#093f36]")}>
      <Truck size={size === "lg" ? 30 : 20} strokeWidth={2.4} />
    </div>
  </div>;
}

/** Indeterminate progress bar. */
function LoaderBar({ dark = false }: { dark?: boolean }) {
  return <div className={cn("relative h-1 w-44 overflow-hidden rounded-full", dark ? "bg-white/10" : "bg-[#dce8e3]")}>
    <div className="fp-loader-bar absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-[#0f5448] via-[#ef6c3b] to-[#0f5448]" />
  </div>;
}

/** Full-screen loader used while the app checks the session or boots a workspace. */
export function AppLoader({ message = "Loading", dark = false }: { message?: string; dark?: boolean }) {
  const t = useT();
  return <div role="status" aria-live="polite" className={cn("grid min-h-screen place-items-center px-6", dark ? "bg-[radial-gradient(circle_at_50%_30%,#0f5448_0,#093f36_55%,#062c26_100%)]" : "bg-[radial-gradient(circle_at_50%_30%,#ffffff_0,#edf4f1_55%,#e3eeea_100%)]")}>
    <div className="flex flex-col items-center text-center">
      <LoaderMark dark={dark} />
      <p className={cn("mt-6 text-xl font-black tracking-[-.03em]", dark ? "text-white" : "text-[#102d27]")}>FleetPulse</p>
      <p className={cn("text-[10px] font-black uppercase tracking-[.2em]", dark ? "text-orange-200" : "text-[#ef6c3b]")}>{t("Transport & customer system")}</p>
      <div className="mt-6"><LoaderBar dark={dark} /></div>
      <p className={cn("mt-3 text-xs font-semibold", dark ? "text-emerald-100/70" : "text-[#789088]")}>{t(message)}…</p>
    </div>
  </div>;
}

/** Inline loader for panels, dialogs and page sections. */
export function SectionLoader({ message = "Loading", className }: { message?: string; className?: string }) {
  const t = useT();
  return <div role="status" aria-live="polite" className={cn("grid place-items-center py-14", className)}>
    <div className="flex flex-col items-center">
      <LoaderMark size="sm" />
      <div className="mt-4"><LoaderBar /></div>
      <p className="mt-2.5 text-xs font-semibold text-[#789088]">{t(message)}…</p>
    </div>
  </div>;
}

/** Loader that fills a tab's content area until its first data fetch finishes. */
export function PageLoader({ message = "Loading" }: { message?: string }) {
  return <SectionLoader message={message} className="min-h-[calc(100vh-190px)]" />;
}
