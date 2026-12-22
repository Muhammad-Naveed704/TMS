import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function Button({ className, variant = "primary", size = "md", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "icon" }) {
  return <button className={cn(
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all outline-none focus-visible:ring-4 disabled:pointer-events-none disabled:opacity-50",
    variant === "primary" && "bg-(--fp-bg-0f5448) text-white hover:bg-(--fp-bg-0b4239) focus-visible:ring-(--fp-ln-0f5448)/15",
    variant === "secondary" && "border border-(--fp-ln-dce8e3) bg-surface text-(--fp-tx-36574e) hover:bg-(--fp-bg-f2f7f5) focus-visible:ring-(--fp-ln-0f5448)/10",
    variant === "ghost" && "text-(--fp-tx-54736b) hover:bg-(--fp-bg-f2f7f5) hover:text-(--fp-tx-153d34) focus-visible:ring-(--fp-ln-0f5448)/10",
    variant === "danger" && "bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:ring-rose-100",
    size === "sm" && "h-9 px-3 text-sm",
    size === "md" && "h-11 px-4 text-sm",
    size === "icon" && "size-10 p-0",
    className,
  )} {...props} />;
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "success" | "warning" | "danger" | "info"; className?: string }) {
  return <span className={cn(
    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold",
    tone === "neutral" && "bg-slate-100 text-slate-600",
    tone === "success" && "bg-emerald-50 text-emerald-700",
    tone === "warning" && "bg-amber-50 text-amber-700",
    tone === "danger" && "bg-rose-50 text-rose-700",
    tone === "info" && "bg-indigo-50 text-indigo-700",
    className,
  )}><span className={cn("status-dot", tone === "neutral" && "bg-slate-400", tone === "success" && "bg-emerald-500", tone === "warning" && "bg-amber-500", tone === "danger" && "bg-rose-500", tone === "info" && "bg-indigo-500")} />{children}</span>;
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <section className={cn("card", className)} {...props} />;
}

export function CardHeader({ title, subtitle, action, className }: { title: string; subtitle?: string; action?: ReactNode; className?: string }) {
  return <div className={cn("flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4", className)}>
    <div><h2 className="text-[15px] font-bold tracking-[-.01em] text-slate-900">{title}</h2>{subtitle && <p className="mt-1 text-[13px] text-slate-500">{subtitle}</p>}</div>
    {action}
  </div>;
}

export function SelectButton({ children, className }: { children: ReactNode; className?: string }) {
  return <button className={cn("inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-surface px-3 text-[13px] font-semibold text-slate-600 hover:bg-slate-50", className)}>{children}<ChevronDown size={14} /></button>;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(" ").map((part) => part[0]).slice(0, 2).join("");
  const palettes = ["bg-indigo-100 text-indigo-700", "bg-cyan-100 text-cyan-700", "bg-amber-100 text-amber-700", "bg-emerald-100 text-emerald-700"];
  const palette = palettes[name.length % palettes.length];
  return <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold", palette, className)}>{initials}</span>;
}

export function toneForStatus(status: string): "success" | "warning" | "danger" | "info" | "neutral" {
  if (["Delivered", "On time", "Available", "Completed", "Paid"].includes(status)) return "success";
  if (["Delayed", "Maintenance", "Overdue"].includes(status)) return status === "Delayed" ? "danger" : "warning";
  if (["In transit", "On route", "Driving", "Scheduled"].includes(status)) return "info";
  return "neutral";
}
