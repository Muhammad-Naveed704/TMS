"use client";

import { useRef } from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { useT } from "@/components/i18n/language-provider";
import { useTheme } from "@/components/theme/theme-provider";
import { cn } from "@/lib/utils";

/**
 * Light ⇄ dark switch in the top bar: one click flips the theme.
 * The new theme spreads out in a circle from the switch (View Transitions API); browsers without it,
 * or users who turned animations off in Windows, get an instant switch.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setChoice } = useTheme();
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  const dark = resolved === "dark";

  function toggle() {
    const next = dark ? "light" : "dark";
    const apply = () => {
      flushSync(() => setChoice(next));
      document.documentElement.classList.toggle("dark", next === "dark");
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduced || !button.current) { apply(); return; }

    const box = button.current.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const root = document.documentElement;
    root.classList.add("theme-switching");
    const transition = document.startViewTransition(apply);
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 550, easing: "cubic-bezier(.4, 0, .2, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => { /* skipped: the theme is still applied */ });
    transition.finished.finally(() => root.classList.remove("theme-switching"));
  }

  return (
    <button
      ref={button}
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={t("Dark mode")}
      title={dark ? t("Switch to light mode") : t("Switch to dark mode")}
      onClick={toggle}
      className={cn(
        "relative inline-flex h-10 w-[74px] shrink-0 items-center rounded-xl border border-slate-200 bg-slate-100 p-1 transition-colors duration-300 hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--fp-ln-0f5448)",
        className,
      )}
    >
      {/* Sliding knob (physical left/right on purpose: sun stays left, moon right, also in Urdu). */}
      <span
        aria-hidden
        className={cn(
          "absolute top-1 left-1 size-8 rounded-lg shadow-sm transition-[translate,background-color] duration-500 ease-[cubic-bezier(.34,1.4,.64,1)] motion-reduce:transition-none",
          dark ? "translate-x-[32px] bg-(--fp-bg-0f5448)" : "translate-x-0 bg-surface",
        )}
      />
      <span aria-hidden className={cn("relative z-10 grid size-8 place-items-center transition-[color,rotate,scale] duration-500 motion-reduce:transition-none", dark ? "-rotate-90 scale-75 text-slate-400" : "rotate-0 scale-100 text-amber-500")}><Sun size={16} /></span>
      <span aria-hidden className={cn("relative z-10 grid size-8 place-items-center transition-[color,rotate,scale] duration-500 motion-reduce:transition-none", dark ? "rotate-0 scale-100 text-white" : "rotate-90 scale-75 text-slate-400")}><Moon size={15} /></span>
    </button>
  );
}
