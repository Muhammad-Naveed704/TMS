"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { useT } from "@/components/i18n/language-provider";

export const PAGE_SIZES = [10, 25, 50, 100] as const;

/** Server-side paginated API payload: `{ data: { rows, total, page, pageSize } }`. */
export type Paged<T> = { rows: T[]; total: number; page: number; pageSize: number };

/** Footer for any listing grid: "Showing x–y of z", rows-per-page selector, page buttons. */
export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, className }: {
  page: number; pageSize: number; total: number;
  onPageChange: (page: number) => void; onPageSizeChange?: (size: number) => void; className?: string;
}) {
  const t = useT();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  const from = total ? (current - 1) * pageSize + 1 : 0;
  const to = Math.min(current * pageSize, total);
  const windowStart = Math.max(1, Math.min(current - 2, pages - 4));
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, i) => windowStart + i);
  const btn = "grid size-8 place-items-center rounded-lg border border-(--fp-ln-dce8e3) text-xs font-bold text-(--fp-tx-45665d) transition hover:bg-(--fp-bg-f2f7f5) disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className={cn("flex flex-col gap-3 border-t border-(--fp-ln-edf2ef) px-4 py-3 text-xs text-(--fp-tx-789088) sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="flex items-center gap-3">
        <span>{t("Showing {from}–{to} of {total}", { from: from.toLocaleString(), to: to.toLocaleString(), total: total.toLocaleString() })}</span>
        {onPageSizeChange && (
          <label className="flex items-center gap-1.5">
            {t("Rows per page")}
            <CustomSelect variant="compact" aria-label={t("Rows per page")} value={String(pageSize)} onValueChange={(v) => { onPageSizeChange(Number(v)); onPageChange(1); }} options={PAGE_SIZES.map((size) => ({ value: String(size), label: String(size) }))} containerClassName="w-auto" className="h-8 min-w-[64px] px-2 text-(--fp-tx-153d34)" />
          </label>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button aria-label={t("First page")} className={btn} disabled={current <= 1} onClick={() => onPageChange(1)}><ChevronsLeft size={14} className="rtl:rotate-180" /></button>
        <button aria-label={t("Previous page")} className={btn} disabled={current <= 1} onClick={() => onPageChange(current - 1)}><ChevronLeft size={14} className="rtl:rotate-180" /></button>
        {numbers.map((n) => (
          <button key={n} onClick={() => onPageChange(n)} className={cn(btn, "w-auto min-w-8 px-2", n === current && "border-(--fp-ln-0f5448) bg-(--fp-bg-0f5448) text-white hover:bg-(--fp-bg-0f5448)")}>{n}</button>
        ))}
        <button aria-label={t("Next page")} className={btn} disabled={current >= pages} onClick={() => onPageChange(current + 1)}><ChevronRight size={14} className="rtl:rotate-180" /></button>
        <button aria-label={t("Last page")} className={btn} disabled={current >= pages} onClick={() => onPageChange(pages)}><ChevronsRight size={14} className="rtl:rotate-180" /></button>
      </div>
    </div>
  );
}

/** Client-side slice helper for lists that are already fully loaded. */
export function paginate<T>(rows: T[], page: number, pageSize: number) {
  return rows.slice((page - 1) * pageSize, page * pageSize);
}
