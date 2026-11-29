"use client";

import { useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, ArrowRight, BarChart3, Boxes, Building2, Check, CircleDollarSign, ExternalLink, FileText, Map, MousePointerClick, Route as RouteIcon, Settings, ShieldCheck, Truck, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Step = { icon: typeof Truck; title: string; why: string; where: string; href?: string; actions: string[]; tip?: string };

/** Guided, slide-by-slide walkthrough of the everyday flow. Each slide says where to go and exactly what to click. */
const steps: Step[] = [
  { icon: Building2, title: "Add your customers", why: "Every booking and invoice belongs to a customer.", where: "Sidebar → Management → Customer CRM", href: "/clients",
    actions: ["Click “Add client” (orange button, top right).", "Fill Client code (e.g. CL-017) and Company name.", "Add contact person, phone, credit limit and payment terms (days).", "Click “Save client”."], tip: "Payment terms decide each invoice’s due date. Have many records? Use Sidebar → Data import to upload clients, trucks and drivers from an Excel template." },
  { icon: Truck, title: "Add trucks and drivers", why: "Loads need a free truck and a free driver.", where: "Sidebar → Management → Vehicles, then Drivers", href: "/fleet",
    actions: ["Vehicles → “Add vehicle”: registration no., make, model, type and capacity (tons).", "Fill next service, insurance and fitness dates — reminders use them.", "Drivers → “Add driver”: name, phone, licence no. and licence expiry.", "Keep Status = Available for anyone ready to work."], tip: "Capacity is checked when you put shipments on a truck." },
  { icon: Boxes, title: "Book a shipment", why: "A shipment is the customer’s order: what moves, from where to where, for how much.", where: "Sidebar → Operations → Shipments", href: "/shipments",
    actions: ["Click “New booking”.", "Select the customer, then type origin and destination city and address.", "Enter cargo description, weight (tons) and agreed freight (PKR).", "Click “Confirm & issue bilty” — it appears as Pending."], tip: "You can also book from the Dashboard’s “New booking” button." },
  { icon: RouteIcon, title: "Plan a load (put shipments on a truck)", why: "A load is one truck + one driver trip that can carry several shipments.", where: "Sidebar → Operations → Routes & dispatch", href: "/routes",
    actions: ["Click “Create load”.", "Select a truck and a driver (only free ones are listed).", "Tick the pending shipments travelling together — watch the weight bar.", "If shown, click “Use this truck” for the best-fit suggestion, then “Create load”."], tip: "From a shipment card you can also use “Add to load…” to join an existing planned load." },
  { icon: Map, title: "Run and track the trip", why: "Statuses keep everyone in sync and free the truck automatically.", where: "Routes & dispatch board, Live tracking", href: "/tracking",
    actions: ["When the truck leaves, click “Start trip” on the planned load.", "Watch it on Live tracking — click a truck for driver, route and progress.", "On delivery, click “Complete” per shipment (Shipments page) or “Complete load” on the board.", "After the last drop the truck and driver become Available again."], tip: "Zoom into a city on the map to see local (same-city) deliveries and areas." },
  { icon: CircleDollarSign, title: "Record trip costs", why: "Costs linked to a trip give true profit per load.", where: "Sidebar → Management → Fuel & expenses", href: "/expenses",
    actions: ["Click “Record expense”.", "Select the category (fuel, toll, driver…) and payment status.", "Enter vendor and amount; for fuel add litres.", "Select the Load / trip it belongs to (vehicle fills in), then save."] },
  { icon: FileText, title: "Bill the customer", why: "Turn delivered shipments into invoices and track payment.", where: "Sidebar → Management → Accounts & billing", href: "/invoices",
    actions: ["Click “Add invoice”.", "Select the delivered shipment — client, amount, 16% tax and due date fill in.", "Save as Draft, then edit the status to Sent when you send it.", "Mark it Paid when money arrives; overdue ones raise a notification."] },
  { icon: BarChart3, title: "Review performance", why: "See revenue, cost, margin and on-time delivery for any period.", where: "Dashboard and Sidebar → Intelligence → Analytics", href: "/analytics",
    actions: ["Pick a period (presets or From/To dates) and a comparison (previous period, last month, last year).", "Narrow with filters: hub, corridor, truck type, client, driver.", "Click “Build report”, choose a report and CSV or Print / PDF.", "Use “Export” on any table to download it."] },
  { icon: ShieldCheck, title: "Stay compliant", why: "Avoid fines and downtime from expired documents and open incidents.", where: "Sidebar → Intelligence → Safety & compliance", href: "/compliance",
    actions: ["Check the Expired / Expiring chips and renew those documents in Vehicles or Drivers.", "Click “Report incident” for accidents, breakdowns, challans or cargo damage.", "Move incidents to Investigating, then Resolve when closed."] },
  { icon: Settings, title: "Control who sees what", why: "Give each person only the modules they need.", where: "Sidebar → Settings → Team & roles", href: "/settings",
    actions: ["Every role has a level: L0 Super Admin (application owner), L1 top management, L2 middle management, L3 lower management, L4 staff / workers.", "You can create, edit, switch rights on/off and delete only roles and users BELOW your level — higher or equal levels are locked (🔒) for you.", "New role → pick a level below yours, then tick rights. You can only give rights you have yourself.", "Users → “Create user”: name, email, password and a role below your level. Unticked modules disappear from that user’s menu and their APIs are blocked."], tip: "Your own details: click your avatar (top right) → My profile. Settings → Profiles lists everyone. Press Ctrl + K anywhere to search." },
];

export function HelpDialog({ children }: { children: React.ReactNode }) {
  const router = useRouter();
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
      <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
      <Dialog.Content
        onKeyDown={(e) => { if (e.key === "ArrowRight") go(index + 1); if (e.key === "ArrowLeft") go(index - 1); }}
        className="fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between bg-gradient-to-r from-[#0d4d42] to-[#17675a] px-6 py-5 text-white">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.14em] text-emerald-100/70">Getting started · step {index + 1} of {steps.length}</p>
            <Dialog.Title className="mt-1 text-xl font-black">How FleetPulse works</Dialog.Title>
            <Dialog.Description className="sr-only">A step-by-step guide from booking to billing.</Dialog.Description>
          </div>
          <Dialog.Close aria-label="Close help" className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20"><X size={18} /></Dialog.Close>
        </div>
        <div className="h-1 bg-[#e3ece8]"><div className="h-full bg-[#ef6c3b] transition-all duration-300" style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>

        <div className="relative min-h-[360px] flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section key={index} custom={direction} initial={{ opacity: 0, x: direction * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * -40 }} transition={{ duration: 0.22 }} className="p-6">
              <div className="flex items-start gap-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#edf7f4] text-[#0f5448]"><Icon size={26} /></span>
                <div className="min-w-0">
                  <h3 className="text-lg font-black tracking-tight text-[#153d34]">{step.title}</h3>
                  <p className="mt-1 text-sm text-[#5d7a72]">{step.why}</p>
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#f2f7f5] px-2.5 py-1 text-xs font-bold text-[#0f5448]"><MousePointerClick size={13} />{step.where}</p>
                </div>
              </div>
              <ol className="mt-5 space-y-2.5">
                {step.actions.map((action, i) => <li key={action} className="flex gap-3 rounded-xl border border-[#e3ece8] bg-[#f9fbfa] p-3 text-[13px] leading-6 text-[#3f5f57]"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#0f5448] text-[11px] font-black text-white">{i + 1}</span><span>{action}</span></li>)}
              </ol>
              {step.tip && <p className="mt-4 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-[#9a4a26]"><b>Tip:</b> {step.tip}</p>}
            </motion.section>
          </AnimatePresence>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf2ef] px-6 py-4">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Help steps">
            {steps.map((s, i) => <button key={s.title} role="tab" aria-selected={i === index} aria-label={`Step ${i + 1}: ${s.title}`} onClick={() => go(i)} className={cn("h-2 rounded-full transition-all", i === index ? "w-6 bg-[#0f5448]" : "w-2 bg-[#cfdcd7] hover:bg-[#9ebdb2]")} />)}
          </div>
          <div className="flex items-center gap-2">
            {step.href && <button onClick={() => { setOpen(false); router.push(step.href as Route); }} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#0f5448] hover:bg-[#f2f7f5]"><ExternalLink size={14} />Open this page</button>}
            <button disabled={index === 0} onClick={() => go(index - 1)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dce8e3] px-3 text-xs font-bold text-[#45665d] disabled:opacity-40"><ArrowLeft size={14} />Back</button>
            {last
              ? <Dialog.Close className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#ef6c3b] px-4 text-xs font-black text-white"><Check size={14} />Finish</Dialog.Close>
              : <button onClick={() => go(index + 1)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0f5448] px-4 text-xs font-black text-white">Next<ArrowRight size={14} /></button>}
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
