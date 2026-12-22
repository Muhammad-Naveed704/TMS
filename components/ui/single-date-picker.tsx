"use client";

import { forwardRef, useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { addMonths, addYears, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, parseISO, startOfMonth, startOfWeek, subMonths, subYears } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Clock3, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/i18n/language-provider";
import type { FloatingInputProps } from "./floating-input";

const isoDay = (date: Date) => format(date, "yyyy-MM-dd");
const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime());
const noop = () => {};
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** One shared calendar for form dates, including date-and-time fields. The hidden native field keeps FormData and form validation working. */
export const SingleDatePicker = forwardRef<HTMLInputElement, FloatingInputProps>(function SingleDatePicker({
  label, type = "date", id, value, defaultValue, onChange, onInvalid, min, max, required, name, disabled,
  hint, error, className, containerClassName, labelBgClassName = "bg-surface", placeholder, leftIcon, rightSlot, ...rest
}, ref) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const { locale, t } = useLanguage();
  const [uncontrolled, setUncontrolled] = useState(String(defaultValue ?? ""));
  const selected = value === undefined ? uncontrolled : String(value ?? "");
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(validDay(String(value ?? defaultValue ?? "").slice(0, 10)) ? parseISO(String(value ?? defaultValue).slice(0, 10)) : new Date()));
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const isDateTime = type === "datetime-local";
  const minimum = min == null ? "" : String(min).slice(0, 10);
  const maximum = max == null ? "" : String(max).slice(0, 10);
  const selectedDay = selected.slice(0, 10);
  const currentTime = selected.slice(11, 16) || "12:00";
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });

  function commit(next: string) {
    if (value === undefined) setUncontrolled(next);
    // Existing form handlers read target.value; the native field below remains the submitted value.
    onChange?.({ target: { value: next }, currentTarget: { value: next } } as ChangeEvent<HTMLInputElement>);
  }

  function show() {
    if (disabled) return;
    if (open) { setOpen(false); return; }
    const anchor = triggerRef.current?.getBoundingClientRect();
    if (anchor) {
      const width = Math.min(344, window.innerWidth - 24);
      const height = isDateTime ? 438 : 382;
      setPosition({
        left: Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12)),
        top: anchor.bottom + height + 12 <= window.innerHeight ? anchor.bottom + 6 : Math.max(12, anchor.top - height - 6),
      });
    }
    setMonth(startOfMonth(validDay(selectedDay) ? parseISO(selectedDay) : new Date()));
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popupRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); triggerRef.current?.focus(); } };
    const scrolled = (event: Event) => { if (!popupRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", scrolled);
    window.addEventListener("scroll", scrolled, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); window.removeEventListener("resize", scrolled); window.removeEventListener("scroll", scrolled, true); };
  }, [open]);

  const display = validDay(selectedDay)
    ? new Intl.DateTimeFormat(locale === "ur" ? "ur-PK" : "en-PK", { day: "numeric", month: "short", year: "numeric" }).format(parseISO(selectedDay)) + (isDateTime ? ` · ${currentTime}` : "")
    : placeholder ?? t("Select date");

  return <div className={cn("w-full", containerClassName)}>
    <div className="relative">
      {/* Always controlled by `selected`; changes come only through commit(). A no-op handler (not readOnly,
          which would skip `required` validation) keeps React quiet when the field is used uncontrolled. */}
      <input {...rest} ref={ref} id={inputId} type={type} name={name} value={selected} onChange={noop}
        min={min} max={max} required={required} disabled={disabled}
        onInvalid={(event) => { event.preventDefault(); show(); onInvalid?.(event); }}
        tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute h-px w-px opacity-0" />
      <button ref={triggerRef} type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label={label} onClick={show}
        className={cn("flex h-12 w-full items-center justify-between gap-2 rounded-[10px] border-[1.5px] border-(--fp-ln-d3e2dc) bg-surface px-3.5 text-start text-sm font-semibold text-(--fp-tx-102d27) outline-none transition-all duration-200 hover:border-(--fp-ln-9ebdb2) focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10 disabled:cursor-not-allowed disabled:bg-(--fp-bg-f4f8f6)", open && "border-(--fp-ln-0f5448) ring-4 ring-(--fp-ln-0f5448)/10", error && "border-rose-400", className)}>
        <span className="flex min-w-0 items-center gap-2">{leftIcon && <span className="shrink-0 text-(--fp-tx-6f8a82)">{leftIcon}</span>}<span className={cn("truncate", !selected && "font-medium text-(--fp-tx-a9bbb5)")}>{display}</span></span>
        {rightSlot ?? (isDateTime ? <Clock3 size={17} className="shrink-0 text-(--fp-tx-6f8a82)" /> : <CalendarDays size={17} className="shrink-0 text-(--fp-tx-6f8a82)" />)}
      </button>
      <label htmlFor={inputId} className={cn("pointer-events-none absolute start-3 top-0 -translate-y-1/2 rounded px-1.5 text-[11px] font-semibold tracking-[.02em] text-(--fp-tx-4a6d64)", labelBgClassName)}>{label}{required && <span className="ms-0.5 text-(--fp-tx-ef6c3b)">*</span>}</label>
    </div>
    {(error || hint) && <p className={cn("mt-1.5 px-1 text-[11.5px] font-semibold", error ? "text-rose-600" : "text-(--fp-tx-789088)")}>{error ?? hint}</p>}
    {open && createPortal(<div ref={popupRef} role="dialog" aria-label={label} style={{ left: position.left, top: position.top, width: Math.min(344, typeof window === "undefined" ? 344 : window.innerWidth - 24) }}
      className="fixed z-[100] rounded-2xl border border-(--fp-ln-dce8e3) bg-surface p-4 shadow-[0_22px_65px_rgba(11,57,48,.23)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div><p className="text-[11px] font-bold uppercase tracking-[.1em] text-(--fp-tx-89a099)">{t("Choose date")}</p><p className="text-sm font-bold text-(--fp-tx-153d34)">{new Intl.DateTimeFormat(locale === "ur" ? "ur-PK" : "en-PK", { month: "long", year: "numeric" }).format(month)}</p></div>
        <div className="flex gap-0.5">
          {([[ChevronsLeft, () => setMonth(subYears(month, 1)), t("Previous year")], [ChevronLeft, () => setMonth(subMonths(month, 1)), t("Previous month")], [ChevronRight, () => setMonth(addMonths(month, 1)), t("Next month")], [ChevronsRight, () => setMonth(addYears(month, 1)), t("Next year")]] as const).map(([Icon, act, title]) => <button key={title} type="button" onClick={act} aria-label={title} title={title} className="grid size-8 place-items-center rounded-lg text-(--fp-tx-54736b) hover:bg-(--fp-bg-edf7f4)"><Icon size={16} /></button>)}
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">{weekdays.map((day) => <span key={day} className="py-1 text-[10px] font-bold uppercase text-(--fp-tx-89a099)">{t(day)}</span>)}
        {days.map((day) => { const iso = isoDay(day); const blocked = (minimum && iso < minimum) || (maximum && iso > maximum); const chosen = selectedDay === iso; return <button key={iso} type="button" disabled={Boolean(blocked)} aria-label={format(day, "EEEE, MMMM d, yyyy")} aria-pressed={chosen}
          onClick={() => { commit(isDateTime ? `${iso}T${currentTime}` : iso); if (!isDateTime) { setOpen(false); triggerRef.current?.focus(); } }}
          className={cn("grid size-9 place-items-center rounded-lg text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-25", !isSameMonth(day, month) && "text-(--fp-tx-9db0aa)", chosen ? "bg-(--fp-bg-0f5448) text-white" : isSameDay(day, new Date()) ? "bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)" : "text-(--fp-tx-31584f) hover:bg-(--fp-bg-edf7f4)")}>{format(day, "d")}</button>; })}</div>
      {isDateTime && <div className="mt-3 flex items-center justify-between gap-3 border-t border-(--fp-ln-edf2ef) pt-3"><label className="text-xs font-semibold text-(--fp-tx-54736b)">{t("Time")}</label><input type="time" value={currentTime} onChange={(event) => commit(`${validDay(selectedDay) ? selectedDay : isoDay(new Date())}T${event.target.value}`)} className="h-9 rounded-lg border border-(--fp-ln-dce8e3) px-2 text-xs font-semibold text-(--fp-tx-153d34)" /><button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg bg-(--fp-bg-0f5448) px-3 text-xs font-bold text-white">{t("Done")}</button></div>}
      <div className="mt-3 flex items-center justify-between border-t border-(--fp-ln-edf2ef) pt-3 text-xs font-bold">
        <button type="button" onClick={() => { commit(""); setOpen(false); }} className="rounded-lg px-2 py-1.5 text-(--fp-tx-789088) hover:bg-(--fp-bg-f4f8f6)">{t("Clear")}</button>
        <button type="button" disabled={Boolean((minimum && isoDay(new Date()) < minimum) || (maximum && isoDay(new Date()) > maximum))}
          onClick={() => { commit(isDateTime ? `${isoDay(new Date())}T${format(new Date(), "HH:mm")}` : isoDay(new Date())); setOpen(false); }}
          className="rounded-lg px-2 py-1.5 text-(--fp-tx-0f5448) hover:bg-(--fp-bg-edf7f4) disabled:opacity-40">{t("Today")}</button>
        {!isDateTime && <button type="button" onClick={() => { setOpen(false); triggerRef.current?.focus(); }} className="rounded-lg px-2 py-1.5 text-(--fp-tx-789088) hover:bg-(--fp-bg-f4f8f6)"><X size={15} /></button>}
      </div>
    </div>, document.body)}
  </div>;
});
