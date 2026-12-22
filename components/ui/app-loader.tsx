"use client";

import { Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";

/** Calm brand mark: flat teal box, no glow, no motion. */
function CalmMark({ size = "lg" }: { size?: "sm" | "lg" }) {
  return <div className={cn("grid place-items-center bg-(--fp-bg-0f5448) text-white", size === "lg" ? "size-14 rounded-2xl" : "size-10 rounded-xl")}>
    <Truck size={size === "lg" ? 26 : 18} strokeWidth={2.2} />
  </div>;
}

/** Plain teal progress line. */
function CalmBar() {
  return <div className="relative h-[3px] w-40 overflow-hidden rounded-full bg-(--fp-bg-dce8e3)">
    <div className="fp-loader-bar absolute inset-y-0 left-0 w-1/3 rounded-full bg-(--fp-bg-0f5448)" />
  </div>;
}

/** Full-screen loader used while the app checks the session or boots a workspace. */
export function AppLoader({ message = "Loading", dark = false }: { message?: string; dark?: boolean }) {
  const t = useT();
  return <div role="status" aria-live="polite" className={cn("grid min-h-screen place-items-center px-6", dark ? "bg-(--fp-bg-0b463c)" : "bg-(--fp-bg-f4f8f6)")}>
    <div className="flex flex-col items-center text-center">
      <CalmMark />
      <p className={cn("mt-5 text-lg font-bold tracking-[-.02em]", dark ? "text-white" : "text-(--fp-tx-102d27)")}>FleetPulse</p>
      <p className={cn("mt-0.5 text-xs font-medium", dark ? "text-fixed-emerald-100/60" : "text-(--fp-tx-89a099)")}>{t("Transport & customer system")}</p>
      <div className="mt-6"><CalmBar /></div>
      <p className={cn("mt-3 text-xs font-medium", dark ? "text-fixed-emerald-100/70" : "text-(--fp-tx-789088)")}>{t(message)}…</p>
    </div>
  </div>;
}

/** Inline loader for panels, dialogs and page sections. */
export function SectionLoader({ message = "Loading", className }: { message?: string; className?: string }) {
  const t = useT();
  return <div role="status" aria-live="polite" className={cn("grid place-items-center py-14", className)}>
    <div className="flex flex-col items-center">
      <CalmMark size="sm" />
      <div className="mt-4"><CalmBar /></div>
      <p className="mt-2.5 text-xs font-medium text-(--fp-tx-789088)">{t(message)}…</p>
    </div>
  </div>;
}

/** Loader that fills a tab's content area until its first data fetch finishes (pages normally use PageSkeleton). */
export function PageLoader({ message = "Loading" }: { message?: string }) {
  return <SectionLoader message={message} className="min-h-[calc(100vh-190px)]" />;
}

const statCols: Record<number, string> = { 3: "xl:grid-cols-3", 4: "xl:grid-cols-4", 5: "xl:grid-cols-5", 6: "xl:grid-cols-6" };

/** Grey outline of a page (title, stat cards, then a table, board, map or charts) shown while its first data loads. */
export function PageSkeleton({ message = "Loading", kind = "list", stats = 4, rows = 8 }: {
  message?: string; kind?: "list" | "board" | "map" | "dashboard"; stats?: number; rows?: number;
}) {
  const t = useT();
  const bar = (className: string) => <div className={cn("fp-skeleton rounded-lg", className)} />;
  const panel = "overflow-hidden rounded-[22px] border border-(--fp-ln-e3ece8) bg-surface";
  const table = (count: number) => <div className={panel}>
    <div className="flex flex-wrap gap-2 border-b border-(--fp-ln-edf2ef) p-4">{bar("h-11 min-w-0 flex-1 rounded-xl")}{bar("h-11 w-40 rounded-xl")}{bar("h-11 w-11 rounded-xl")}</div>
    <div className="border-b border-(--fp-ln-edf2ef) bg-(--fp-bg-f9fbfa) px-5 py-3.5">{bar("h-3 w-1/2")}</div>
    <div className="divide-y divide-(--fp-ln-f0f4f2)">
      {Array.from({ length: count }, (_, index) => <div key={index} className="flex items-center gap-4 px-5 py-4">
        <div className="w-[16%] space-y-2">{bar("h-3.5 w-4/5")}{bar("h-3 w-1/2")}</div>
        <div className="w-[22%] space-y-2">{bar("h-3.5 w-3/4")}{bar("h-3 w-2/3")}</div>
        <div className="hidden w-[18%] space-y-2 md:block">{bar("h-3.5 w-2/3")}{bar("h-3 w-1/2")}</div>
        <div className="hidden w-[12%] md:block">{bar("h-1.5 w-full rounded-full")}</div>
        <div className="w-[12%]">{bar("h-3.5 w-3/4")}</div>
        <div className="ms-auto">{bar("h-6 w-20 rounded-full")}</div>
      </div>)}
    </div>
  </div>;
  return <div role="status" aria-live="polite" aria-label={t(message)} className="space-y-6">
    <span className="sr-only">{t(message)}…</span>
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">{bar("h-7 w-44")}{bar("h-4 w-64 max-w-[50vw]")}</div>
      {bar("h-11 w-36 rounded-xl")}
    </div>
    {stats > 0 && <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", statCols[stats] ?? "xl:grid-cols-4")}>
      {Array.from({ length: stats }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-[18px] border border-(--fp-ln-e3ece8) bg-surface p-3 sm:p-4">
        {bar("size-10 shrink-0 rounded-xl")}
        <div className="min-w-0 flex-1 space-y-2">{bar("h-3 w-20")}{bar("h-6 w-24")}</div>
      </div>)}
    </div>}
    {kind === "list" && table(rows)}
    {kind === "dashboard" && <>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className={cn(panel, "space-y-4 p-5 xl:col-span-2")}>{bar("h-4 w-40")}{bar("h-64 w-full rounded-xl")}</div>
        <div className={cn(panel, "space-y-3 p-5")}>{bar("h-4 w-32")}{Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center gap-3">{bar("size-8 rounded-lg")}<div className="flex-1 space-y-1.5">{bar("h-3 w-3/4")}{bar("h-2.5 w-1/2")}</div></div>)}</div>
      </div>
      {table(Math.min(rows, 5))}
    </>}
    {kind === "board" && <>
      <div className={cn(panel, "flex flex-wrap gap-2 p-3")}>{bar("h-10 min-w-0 flex-1 rounded-xl")}{bar("h-10 w-40 rounded-xl")}</div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, column) => <div key={column} className="space-y-3 rounded-[22px] bg-(--fp-bg-f3f7f5) p-3">
          <div className="flex items-center justify-between px-1">{bar("h-4 w-28")}{bar("h-5 w-8 rounded-full")}</div>
          {Array.from({ length: column === 3 ? 2 : 3 }, (_, card) => <div key={card} className="space-y-2.5 rounded-2xl border border-(--fp-ln-e3ece8) bg-surface p-4">
            {bar("h-3.5 w-1/2")}{bar("h-3 w-4/5")}{bar("h-1.5 w-full rounded-full")}<div className="flex gap-2 pt-1">{bar("h-8 w-16 rounded-xl")}{bar("ms-auto h-8 w-24 rounded-xl")}</div>
          </div>)}
        </div>)}
      </div>
    </>}
    {kind === "map" && <div className="flex gap-4">
      <div className={cn(panel, "hidden w-[270px] shrink-0 space-y-3 p-4 lg:block")}>{bar("h-10 w-full rounded-xl")}{Array.from({ length: 7 }, (_, index) => <div key={index} className="flex items-center gap-3">{bar("size-9 rounded-xl")}<div className="flex-1 space-y-1.5">{bar("h-3 w-3/4")}{bar("h-2.5 w-1/2")}</div></div>)}</div>
      {bar("h-[calc(100vh-260px)] min-h-80 flex-1 rounded-[22px]")}
    </div>}
  </div>;
}
