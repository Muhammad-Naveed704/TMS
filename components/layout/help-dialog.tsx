"use client";

import { useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, ArrowRight, BarChart3, Boxes, Building2, Check, CircleDollarSign, ExternalLink, FileText, Map, MousePointerClick, Route as RouteIcon, Settings, ShieldCheck, Truck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/i18n/language-provider";

type Step = { icon: typeof Truck; title: string; why: string; where: string; href?: string; actions: string[]; tip?: string };

/** Guided, slide-by-slide walkthrough of the everyday flow. Each slide says where to go and exactly what to click. */
const steps: Step[] = [
  { icon: Building2, title: "Add your customers", why: "Every booking and invoice belongs to a customer.", where: "Sidebar → Records → Customer CRM", href: "/clients",
    actions: ["Click “Add client” (orange button, top right).", "Fill Client code (e.g. CL-017) and Company name.", "Add contact person, phone, credit limit and credit days.", "Click “Save client”."], tip: "Credit days decide each invoice’s due date. Have a long list? Use Sidebar → Excel upload to add customers, trucks and drivers from an Excel file." },
  { icon: Truck, title: "Add trucks and drivers", why: "A trip needs a free truck and a free driver.", where: "Sidebar → Records → Vehicles, then Drivers", href: "/fleet",
    actions: ["Vehicles → “Add vehicle”: vehicle no., brand, model, type and capacity (tons).", "Fill next service, insurance and fitness dates — reminders use them.", "Drivers → “Add driver”: name, phone, licence no. and licence expiry.", "Keep Status = Available for anyone ready to work."], tip: "Capacity is checked when you put shipments on a truck." },
  { icon: Boxes, title: "Book a shipment", why: "A shipment is the customer’s order: what goods, from which city to which city, for how much.", where: "Sidebar → Daily work → Shipments", href: "/shipments",
    actions: ["Click “New booking”.", "Select the customer, then type the From and To city and address.", "Enter goods, weight (tons) and agreed transport charges (PKR).", "Click “Save & make bilty” — it shows as Waiting for truck."], tip: "You can also book from the Dashboard’s “New booking” button." },
  { icon: RouteIcon, title: "Plan a trip (put shipments on a truck)", why: "A load is one truck + one driver trip that can carry several shipments.", where: "Sidebar → Daily work → Trip planning", href: "/routes",
    actions: ["Click “Create load”.", "Select a truck and a driver (only free ones are shown).", "Tick the waiting shipments going together — watch the weight bar.", "If shown, click “Use this truck” for the suggested truck, then “Create load”."], tip: "From a shipment card you can also use “Add to trip…” to add it to a planned load." },
  { icon: Map, title: "Run and track the trip", why: "Status shows everyone the latest and frees the truck by itself.", where: "Trip planning, Live tracking", href: "/tracking",
    actions: ["When the truck leaves, click “Start trip” on the planned load.", "Watch it on Live tracking — click a truck to see driver, route and progress.", "On delivery, click “Complete” for each shipment (Shipments page) or “Complete load” on Trip planning.", "After the last drop the truck and driver become Available again."], tip: "Zoom into a city on the map to see same-city deliveries and areas." },
  { icon: CircleDollarSign, title: "Enter trip costs", why: "Costs linked to a trip show the real profit of each trip.", where: "Sidebar → Records → Fuel & expenses", href: "/expenses",
    actions: ["Click “Add expense”.", "Select the type (fuel, toll, driver…) and enter the amount.", "Vendor is optional; for fuel add litres under “More”.", "Select the trip it belongs to (truck fills in by itself), then save."] },
  { icon: FileText, title: "Bill the customer", why: "Make invoices for delivered shipments and track payment.", where: "Sidebar → Records → Invoices & payments", href: "/invoices",
    actions: ["Click “Add invoice” and select the customer.", "Tick the delivered bilties to bill (one or many) — amount, tax and due date fill in by themselves.", "Save, then click “Mark sent” when you send it.", "Click “Mark paid” when money comes. Late invoices become Overdue by themselves."] },
  { icon: BarChart3, title: "Check your business", why: "See income, costs, profit and on-time delivery for any period.", where: "Dashboard and Sidebar → Reports → Reports", href: "/analytics",
    actions: ["Pick a period (quick buttons or From/To dates) and what to compare with (period before, last month, last year).", "Filter by city, route, truck type, customer or driver.", "Click “Make report”, choose a report and CSV or Print / PDF.", "Use “Export” on any table to download it."] },
  { icon: ShieldCheck, title: "Keep papers up to date", why: "Avoid fines and trucks standing idle because of expired papers and open problems.", where: "Sidebar → Reports → Safety & documents", href: "/compliance",
    actions: ["Check the Expired / Expiring buttons and renew those papers in Vehicles or Drivers.", "Click “Report a problem” for accidents, breakdowns, challans or goods damaged.", "Move each problem to Checking, then mark it Closed when done."] },
  { icon: Settings, title: "Control who sees what", why: "Give each person only the pages they need.", where: "Sidebar → Settings → Team & roles", href: "/settings",
    actions: ["Every role has a level: L0 Super Admin (application owner), L1 top management, L2 middle management, L3 lower management, L4 staff / workers.", "You can add, edit, turn access on/off and delete only roles and users BELOW your level — higher or equal levels are locked (🔒) for you.", "New role → pick a level below yours, then tick its pages. You can only give access you have yourself.", "Users → “Create user”: name, email, password and a role below your level. Unticked pages disappear from that user’s menu."], tip: "Your own details: click your name at the top right → My profile. Settings → Profiles lists everyone. Press Ctrl + K anywhere to search." },
];

export function HelpDialog({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { t, dir } = useLanguage();
  // In Urdu (right-to-left) "next" is to the left, so arrow keys and the slide animation flip.
  const flip = dir === "rtl" ? -1 : 1;
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const step = steps[index];
  const last = index === steps.length - 1;
  const go = (next: number) => { setDirection(next > index ? 1 : -1); setIndex(Math.max(0, Math.min(steps.length - 1, next))); };
  const Icon = step.icon;

  return <Dialog.Root open={open} onOpenChange={(value) => { setOpen(value); if (value) setIndex(0); }}>
    <Dialog.Trigger asChild>{children}</Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/55 backdrop-blur-sm" />
      <Dialog.Content
        onKeyDown={(e) => { if (e.key === "ArrowRight") go(index + flip); if (e.key === "ArrowLeft") go(index - flip); }}
        className="fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[24px] bg-surface shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between bg-(--fp-bg-0f5448) px-6 py-5 text-white">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-fixed-emerald-100/70">{t("Getting started · step {step} of {total}", { step: index + 1, total: steps.length })}</p>
            <Dialog.Title className="mt-1 text-xl font-bold">{t("How FleetPulse works")}</Dialog.Title>
            <Dialog.Description className="sr-only">{t("A step-by-step guide from booking to billing.")}</Dialog.Description>
          </div>
          <Dialog.Close aria-label={t("Close help")} className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close>
        </div>
        <div className="h-1 bg-(--fp-bg-e3ece8)"><div className="h-full bg-(--fp-bg-0f5448) transition-all duration-300" style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>

        <div className="relative min-h-[360px] flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section key={index} custom={direction} initial={{ opacity: 0, x: direction * flip * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * flip * -40 }} transition={{ duration: 0.22 }} className="p-6">
              <div className="flex items-start gap-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)"><Icon size={26} /></span>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold tracking-tight text-(--fp-tx-153d34)">{t(step.title)}</h3>
                  <p className="mt-1 text-sm text-(--fp-tx-5d7a72)">{t(step.why)}</p>
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-(--fp-bg-f2f7f5) px-2.5 py-1 text-xs font-bold text-(--fp-tx-0f5448)"><MousePointerClick size={13} className="shrink-0" />{t(step.where)}</p>
                </div>
              </div>
              <ol className="mt-5 space-y-2.5">
                {step.actions.map((action, i) => <li key={action} className="flex gap-3 rounded-xl border border-(--fp-ln-e3ece8) bg-(--fp-bg-f9fbfa) p-3 text-[13px] leading-6 text-(--fp-tx-3f5f57)"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-(--fp-bg-0f5448) text-[11px] font-semibold text-white">{i + 1}</span><span>{t(action)}</span></li>)}
              </ol>
              {step.tip && <p className="mt-4 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-(--fp-tx-9a4a26)"><b>{t("Tip:")}</b> {t(step.tip)}</p>}
            </motion.section>
          </AnimatePresence>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--fp-ln-edf2ef) px-6 py-4">
          <div className="flex items-center gap-1.5" role="tablist" aria-label={t("Help steps")}>
            {steps.map((s, i) => <button key={s.title} role="tab" aria-selected={i === index} aria-label={t("Step {step}: {title}", { step: i + 1, title: t(s.title) })} onClick={() => go(i)} className={cn("h-2 rounded-full transition-all", i === index ? "w-6 bg-(--fp-bg-0f5448)" : "w-2 bg-(--fp-bg-cfdcd7) hover:bg-(--fp-bg-9ebdb2)")} />)}
          </div>
          <div className="flex items-center gap-2">
            {step.href && <button onClick={() => { setOpen(false); router.push(step.href as Route); }} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-f2f7f5)"><ExternalLink size={14} />{t("Open this page")}</button>}
            <button disabled={index === 0} onClick={() => go(index - 1)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-(--fp-ln-dce8e3) px-3 text-xs font-bold text-(--fp-tx-45665d) disabled:opacity-40"><ArrowLeft size={14} className="rtl:rotate-180" />{t("Back")}</button>
            {last
              ? <Dialog.Close className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-4 text-xs font-semibold text-white hover:bg-(--fp-bg-0b4239)"><Check size={14} />{t("Finish")}</Dialog.Close>
              : <button onClick={() => go(index + 1)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-(--fp-bg-0f5448) px-4 text-xs font-semibold text-white">{t("Next")}<ArrowRight size={14} className="rtl:rotate-180" /></button>}
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
