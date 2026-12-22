"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";

export type DateRange = { from: string; to: string };

export type DateRangePreset = {
  key: string;
  label: string;
  description?: string;
  getRange: () => DateRange;
};

type DateRangePickerProps = {
  value: DateRange;
  onApply: (range: DateRange, presetKey: string | null) => void;
  presets: DateRangePreset[];
  buttonLabel?: string;
  title?: string;
  description?: string;
  maxDate?: string;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const toIso = (date: Date) => format(date, "yyyy-MM-dd");
const sameRange = (left: DateRange, right: DateRange) =>
  left.from === right.from && left.to === right.to;

export function DateRangePicker({
  value,
  onApply,
  presets,
  buttonLabel,
  title,
  description,
  maxDate = toIso(new Date()),
}: DateRangePickerProps) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [draftPreset, setDraftPreset] = useState<string | null>(null);
  const [displayMonth, setDisplayMonth] = useState(() =>
    startOfMonth(parseISO(value.to || value.from)),
  );
  const monthStart = startOfMonth(displayMonth);
  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(monthStart, { weekStartsOn: 1 }),
        end: endOfWeek(endOfMonth(monthStart), { weekStartsOn: 1 }),
      }),
    [monthStart],
  );
  const selectedPreset = presets.find((preset) =>
    sameRange(preset.getRange(), value),
  )?.key;
  const canApply = Boolean(draft.from && draft.to && draft.from <= draft.to);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function showPicker() {
    if (open) {
      setOpen(false);
      return;
    }
    setDraft(value);
    setDraftPreset(selectedPreset ?? null);
    setDisplayMonth(startOfMonth(parseISO(value.to || value.from)));
    setOpen(true);
  }

  function selectPreset(preset: DateRangePreset) {
    const range = preset.getRange();
    setDraft(range);
    setDraftPreset(preset.key);
    setDisplayMonth(startOfMonth(parseISO(range.to)));
  }

  function selectDay(day: Date) {
    const selected = toIso(day);
    setDraft((current) => {
      if (!current.from || current.to || selected < current.from) {
        return { from: selected, to: "" };
      }
      return { ...current, to: selected };
    });
    setDraftPreset(null);
    setDisplayMonth(startOfMonth(day));
  }

  function formatRange(range: DateRange) {
    if (!range.from) return t("Select dates");
    const from = format(parseISO(range.from), "MMM d, yyyy");
    if (!range.to) return from;
    return `${from} – ${format(parseISO(range.to), "MMM d, yyyy")}`;
  }

  const nextMonth = startOfMonth(addMonths(displayMonth, 1));
  const maxMonth = startOfMonth(parseISO(maxDate));

  return (
    <div className="relative inline-block" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={showPicker}
        className="inline-flex h-9 max-w-full items-center gap-2 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-start text-xs font-bold text-(--fp-tx-31584f) transition hover:bg-(--fp-bg-f7faf9)"
      >
        <CalendarDays size={14} className="shrink-0" />
        <span className="shrink-0">{t(buttonLabel ?? "Date range")}</span>
        <span className="truncate font-medium text-(--fp-tx-789088)">{formatRange(value)}</span>
        <ChevronDown size={14} className={cn("shrink-0 transition", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t(title ?? "Date range")}
          className="absolute start-0 top-full z-50 mt-2 w-[min(640px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-(--fp-ln-dce8e3) bg-surface shadow-[0_20px_60px_rgba(17,70,59,.18)]"
        >
          <div className="flex items-start justify-between border-b border-(--fp-ln-edf2ef) px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-(--fp-tx-153d34)">{t(title ?? "Date range")}</h3>
              <p className="mt-1 text-[11px] text-(--fp-tx-789088)">
                {t(description ?? "Choose dates to include in this period.")}
              </p>
            </div>
            <button
              type="button"
              aria-label={t("Close")}
              onClick={() => setOpen(false)}
              className="grid size-8 place-items-center rounded-lg text-(--fp-tx-789088) hover:bg-(--fp-bg-f2f7f5)"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex max-h-[min(65vh,440px)] flex-col sm:flex-row">
            <aside className="grid shrink-0 grid-cols-2 gap-1 overflow-y-auto border-b border-(--fp-ln-edf2ef) bg-(--fp-bg-f7faf9) p-3 sm:block sm:w-44 sm:border-b-0 sm:border-e">
              {presets.map((preset) => (
                <button
                  type="button"
                  key={preset.key}
                  onClick={() => selectPreset(preset)}
                  className={cn(
                    "w-full rounded-lg px-3 py-2 text-start transition",
                    draftPreset === preset.key
                      ? "bg-(--fp-bg-e6f3ef) text-(--fp-tx-0f5448)"
                      : "text-(--fp-tx-45665d) hover:bg-surface",
                  )}
                >
                  <span className="block text-xs font-semibold">{t(preset.label)}</span>
                  {preset.description && (
                    <span className="mt-0.5 block text-[10px] text-(--fp-tx-789088)">
                      {t(preset.description)}
                    </span>
                  )}
                </button>
              ))}
            </aside>

            <div className="min-w-0 flex-1 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-(--fp-tx-153d34)">
                  {format(displayMonth, "MMMM yyyy")}
                </h4>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label={t("Previous month")}
                    onClick={() => setDisplayMonth((month) => subMonths(month, 1))}
                    className="grid size-8 place-items-center rounded-lg border border-(--fp-ln-e4ece8) text-(--fp-tx-45665d) hover:bg-(--fp-bg-f7faf9)"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={t("Next month")}
                    disabled={nextMonth > maxMonth}
                    onClick={() => setDisplayMonth((month) => addMonths(month, 1))}
                    className="grid size-8 place-items-center rounded-lg border border-(--fp-ln-e4ece8) text-(--fp-tx-45665d) hover:bg-(--fp-bg-f7faf9) disabled:opacity-40"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-7 text-center">
                {WEEKDAYS.map((day) => (
                  <span key={day} className="py-2 text-[10px] font-bold text-(--fp-tx-789088)">
                    {t(day)}
                  </span>
                ))}
                {days.map((day) => {
                  const date = toIso(day);
                  const isStart = date === draft.from;
                  const isEnd = Boolean(draft.to) && date === draft.to;
                  const inRange = Boolean(draft.from && draft.to) && date > draft.from && date < draft.to;
                  const isDisabled = date > maxDate;

                  return (
                    <button
                      type="button"
                      key={date}
                      aria-label={format(day, "MMMM d, yyyy")}
                      aria-pressed={isStart || isEnd}
                      disabled={isDisabled}
                      onClick={() => selectDay(day)}
                      className={cn(
                        "my-0.5 aspect-square min-h-8 rounded-lg text-xs transition",
                        !isSameMonth(day, monthStart) && "text-(--fp-tx-b5c3be)",
                        isSameMonth(day, monthStart) && "text-(--fp-tx-45665d)",
                        inRange && "bg-(--fp-bg-e6f3ef)",
                        (isStart || isEnd) && "bg-(--fp-bg-0f5448) font-semibold text-white hover:bg-(--fp-bg-0f5448)",
                        isDisabled && "cursor-not-allowed opacity-35",
                        !isDisabled && !isStart && !isEnd && "hover:bg-(--fp-bg-f2f7f5)",
                      )}
                    >
                      {format(day, "d")}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 rounded-xl bg-(--fp-bg-f7faf9) px-3 py-2 text-xs font-semibold text-(--fp-tx-54736b)">
                {formatRange(draft)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--fp-ln-edf2ef) px-4 py-3">
            <span className="text-xs font-semibold text-(--fp-tx-789088)">
              {t("Selected range")}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(value);
                  setOpen(false);
                }}
                className="h-9 rounded-xl border border-(--fp-ln-dce8e3) px-4 text-xs font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f7faf9)"
              >
                {t("Cancel")}
              </button>
              <button
                type="button"
                disabled={!canApply}
                onClick={() => {
                  onApply(draft, draftPreset);
                  setOpen(false);
                }}
                className="h-9 rounded-xl bg-(--fp-bg-0f5448) px-4 text-xs font-semibold text-white hover:bg-(--fp-bg-0b463c) disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t("Apply range")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
