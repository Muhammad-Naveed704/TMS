"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Activity, ArrowUpRight, Boxes, Check, ChevronRight, CircleAlert, Clock3,
  Fuel, MapPin, Navigation, Plus, Route, Truck, Users, X,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import { alerts, deliveryTrend, monthlyPerformance, shipments } from "@/lib/data";
import { Badge, Button, Card, CardHeader, SelectButton, toneForStatus } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const metrics = [
  { label: "Active shipments", value: "128", change: "+12.5%", note: "vs last week", icon: Boxes, tone: "indigo", spark: [8, 10, 9, 13, 12, 16, 18] },
  { label: "Fleet utilization", value: "84.6%", change: "+4.2%", note: "106 of 124 active", icon: Truck, tone: "cyan", spark: [11, 12, 10, 14, 15, 14, 17] },
  { label: "On-time delivery", value: "94.8%", change: "+2.1%", note: "Target: 92%", icon: Clock3, tone: "emerald", spark: [12, 10, 13, 12, 15, 16, 17] },
  { label: "Revenue this month", value: "$209.4K", change: "+18.4%", note: "$176.8K last month", icon: Activity, tone: "amber", spark: [7, 9, 8, 12, 11, 15, 18] },
];
const fleetMix = [
  { name: "On route", value: 84, color: "#4f46e5" },
  { name: "Available", value: 24, color: "#22c55e" },
  { name: "Maintenance", value: 10, color: "#f59e0b" },
  { name: "Offline", value: 6, color: "#cbd5e1" },
];

function MetricCard({ item }: { item: typeof metrics[number] }) {
  const Icon = item.icon;
  const colors: Record<string, string> = {
    indigo: "bg-indigo-50 text-indigo-600", cyan: "bg-cyan-50 text-cyan-600", emerald: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600",
  };
  return <Card className="relative col-span-3 overflow-hidden p-5 max-xl:col-span-6 max-md:col-span-1">
    <div className="flex items-start justify-between"><div className={cn("grid size-11 place-items-center rounded-2xl", colors[item.tone])}><Icon size={21} /></div><span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700"><ArrowUpRight size={13} />{item.change}</span></div>
    <p className="mt-5 text-[13px] font-semibold text-slate-500">{item.label}</p>
    <div className="mt-1 flex items-end justify-between gap-3"><div><strong className="text-[27px] font-extrabold tracking-[-.04em] text-slate-900">{item.value}</strong><p className="mt-1 text-[11px] text-slate-400">{item.note}</p></div><div className="flex h-9 items-end gap-1">{item.spark.map((v, i) => <span key={i} className={cn("w-1.5 rounded-full", i === item.spark.length - 1 ? "bg-indigo-500" : "bg-indigo-100")} style={{ height: v * 1.7 }} />)}</div></div>
  </Card>;
}

function ShipmentDialog() {
  return <Dialog.Root>
    <Dialog.Trigger asChild><Button><Plus size={17} />New shipment</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm" />
      <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl outline-none">
        <div className="flex items-start justify-between"><div><Dialog.Title className="text-xl font-extrabold tracking-[-.03em]">Create shipment</Dialog.Title><Dialog.Description className="mt-1 text-sm text-slate-500">Add a load to the dispatch board.</Dialog.Description></div><Dialog.Close className="grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"><X size={18} /></Dialog.Close></div>
        <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); toast.success("Shipment created", { description: "The load has been added to dispatch." }); }}>
          <label className="block text-sm font-semibold text-slate-700">Customer<input required placeholder="Customer name" className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-50" /></label>
          <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-semibold text-slate-700">Origin<input required placeholder="Karachi" className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label><label className="block text-sm font-semibold text-slate-700">Destination<input required placeholder="Lahore" className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" /></label></div>
          <label className="block text-sm font-semibold text-slate-700">Vehicle<select className="mt-2 h-11 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"><option>Auto-assign best vehicle</option><option>TRK-204 · Hino 500</option><option>VAN-033 · Toyota Hiace</option></select></label>
          <div className="flex justify-end gap-2 pt-2"><Dialog.Close asChild><Button type="button" variant="secondary">Cancel</Button></Dialog.Close><Button type="submit"><Check size={16} />Create shipment</Button></div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function LiveMap() {
  return <Card className="col-span-8 overflow-hidden max-xl:col-span-12 max-md:col-span-1">
    <CardHeader title="Live fleet map" subtitle="84 vehicles currently on route" action={<Button variant="secondary" size="sm">Open live view</Button>} />
    <div className="map-grid relative h-[340px] overflow-hidden">
      <svg className="absolute inset-0 size-full opacity-70" viewBox="0 0 900 340" preserveAspectRatio="none" aria-hidden="true">
        <path d="M-20 280 C150 220 210 310 355 235 S590 115 930 155" fill="none" stroke="#d5dde3" strokeWidth="18" />
        <path d="M-20 280 C150 220 210 310 355 235 S590 115 930 155" fill="none" stroke="#fff" strokeWidth="13" />
        <path d="M180 -20 C240 90 210 170 330 220 S540 290 620 370" fill="none" stroke="#d5dde3" strokeWidth="15" />
        <path d="M180 -20 C240 90 210 170 330 220 S540 290 620 370" fill="none" stroke="#fff" strokeWidth="10" />
        <path d="M720 -20 C650 100 690 180 580 245 S390 310 310 370" fill="none" stroke="#d5dde3" strokeWidth="12" />
        <path d="M720 -20 C650 100 690 180 580 245 S390 310 310 370" fill="none" stroke="#fff" strokeWidth="8" />
      </svg>
      {[{ x: "18%", y: "29%", id: "TRK-118", rotate: 12 }, { x: "41%", y: "60%", id: "TRK-204", rotate: -16 }, { x: "67%", y: "34%", id: "TRK-171", rotate: 20 }, { x: "76%", y: "70%", id: "VAN-033", rotate: -8 }].map((pin, i) => <div key={pin.id} className="absolute" style={{ left: pin.x, top: pin.y }}><div className={cn("pulse-ring grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl border-2 border-white shadow-lg", i === 3 ? "bg-emerald-500" : "bg-indigo-600")} style={{ transform: `translate(-50%, -50%) rotate(${pin.rotate}deg)` }}><Navigation size={16} fill="white" className="text-white" /></div><span className="absolute left-1/2 top-7 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-bold text-white shadow">{pin.id}</span></div>)}
      <div className="absolute bottom-4 left-4 flex gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur"><button className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">Map</button><button className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500">Satellite</button></div>
      <div className="absolute right-4 top-4 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-lg"><div className="flex items-center gap-2 text-xs font-semibold text-slate-600"><span className="size-2 rounded-full bg-emerald-500" />Live updates<span className="text-slate-400">· 8s</span></div></div>
    </div>
  </Card>;
}

function FleetStatus() {
  return <Card className="col-span-4 max-xl:col-span-12 max-md:col-span-1"><CardHeader title="Fleet status" subtitle="124 registered vehicles" action={<button className="text-slate-400 hover:text-slate-700"><ChevronRight size={19} /></button>} /><div className="flex flex-col items-center p-5 sm:flex-row xl:flex-col 2xl:flex-row">
    <div className="relative h-[170px] w-[190px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={fleetMix} dataKey="value" innerRadius={56} outerRadius={76} paddingAngle={3} stroke="none">{fleetMix.map((entry) => <Cell key={entry.name} fill={entry.color} />)}</Pie></PieChart></ResponsiveContainer><div className="absolute inset-0 grid place-items-center text-center"><div><strong className="text-2xl font-extrabold tracking-tight">124</strong><p className="text-[11px] font-semibold text-slate-400">VEHICLES</p></div></div></div>
    <div className="w-full flex-1 space-y-3">{fleetMix.map((item) => <div key={item.name} className="flex items-center gap-2.5 text-[13px]"><span className="size-2.5 rounded-full" style={{ background: item.color }} /><span className="flex-1 font-medium text-slate-600">{item.name}</span><strong className="text-slate-900">{item.value}</strong><span className="w-9 text-right text-xs text-slate-400">{Math.round((item.value / 124) * 100)}%</span></div>)}</div>
  </div><div className="mx-5 mb-5 flex items-center gap-3 rounded-xl bg-indigo-50 px-3.5 py-3 text-xs text-indigo-700"><Fuel size={17} /><span className="flex-1 font-semibold">Average fuel efficiency</span><strong>8.7 km/L</strong></div></Card>;
}

export function Dashboard() {
  const [chartMode, setChartMode] = useState<"revenue" | "deliveries">("revenue");
  return <div>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="text-sm text-slate-500">Friday, 27 November 2026</p><p className="mt-1 text-[13px] font-semibold text-emerald-600">All systems operational</p></div><div className="flex gap-2"><Button variant="secondary"><Route size={17} />Plan route</Button><ShipmentDialog /></div></div>
    <div className="page-grid">
      {metrics.map((item) => <MetricCard key={item.label} item={item} />)}
      <LiveMap />
      <FleetStatus />
      <Card className="col-span-8 overflow-hidden max-xl:col-span-12 max-md:col-span-1"><CardHeader title="Network performance" subtitle="Revenue, operating cost and delivery volume" action={<div className="flex rounded-lg bg-slate-100 p-1"><button onClick={() => setChartMode("revenue")} className={cn("rounded-md px-2.5 py-1.5 text-xs font-bold", chartMode === "revenue" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>Financial</button><button onClick={() => setChartMode("deliveries")} className={cn("rounded-md px-2.5 py-1.5 text-xs font-bold", chartMode === "deliveries" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>Deliveries</button></div>} />
        <div className="h-[300px] px-2 pb-4 pt-5"><ResponsiveContainer width="100%" height="100%">{chartMode === "revenue" ? <AreaChart data={monthlyPerformance} margin={{ left: 5, right: 20 }}><defs><linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4f46e5" stopOpacity={0.26} /><stop offset="95%" stopColor="#4f46e5" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9edf3" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `$${v}K`} /><Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} /><Area type="monotone" dataKey="revenue" stroke="#4f46e5" strokeWidth={2.5} fill="url(#revenue)" /><Area type="monotone" dataKey="cost" stroke="#22c55e" strokeWidth={2} fill="transparent" strokeDasharray="5 4" /></AreaChart> : <BarChart data={deliveryTrend}><CartesianGrid strokeDasharray="4 5" vertical={false} stroke="#e9edf3" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} /><Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }} /><Bar dataKey="completed" fill="#4f46e5" radius={[5, 5, 0, 0]} /><Bar dataKey="delayed" fill="#f59e0b" radius={[5, 5, 0, 0]} /></BarChart>}</ResponsiveContainer></div>
      </Card>
      <Card className="col-span-4 max-xl:col-span-12 max-md:col-span-1"><CardHeader title="Operational alerts" subtitle="3 items need attention" action={<button className="text-xs font-bold text-indigo-600">View all</button>} /><div className="divide-y divide-slate-100 px-5">{alerts.map((alert) => <div key={alert.title} className="flex gap-3 py-4"><span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", alert.tone === "danger" ? "bg-rose-50 text-rose-600" : alert.tone === "warning" ? "bg-amber-50 text-amber-600" : "bg-indigo-50 text-indigo-600")}>{alert.tone === "danger" ? <CircleAlert size={17} /> : alert.tone === "warning" ? <Clock3 size={17} /> : <WrenchIcon />}</span><div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">{alert.title}</p><p className="mt-1 truncate text-xs text-slate-500">{alert.meta}</p><p className="mt-1.5 text-[10px] font-medium text-slate-400">{alert.time}</p></div><ChevronRight size={16} className="mt-2 text-slate-300" /></div>)}</div></Card>
      <Card className="col-span-12 overflow-hidden max-md:col-span-1"><CardHeader title="Active shipments" subtitle="Latest movement across the network" action={<div className="flex gap-2"><SelectButton>All statuses</SelectButton><Button variant="secondary" size="sm">View shipments</Button></div>} /><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead><tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-[.07em] text-slate-400"><th className="px-5 py-3">Shipment</th><th className="px-4 py-3">Route</th><th className="px-4 py-3">Vehicle & driver</th><th className="px-4 py-3">Progress</th><th className="px-4 py-3">Status</th><th className="px-5 py-3">ETA</th></tr></thead><tbody className="divide-y divide-slate-100">{shipments.slice(0, 4).map((shipment) => <tr key={shipment.id} className="transition hover:bg-slate-50/60"><td className="px-5 py-4"><p className="text-[13px] font-extrabold text-slate-900">{shipment.id}</p><p className="mt-1 text-xs text-slate-500">{shipment.customer}</p></td><td className="px-4 py-4"><div className="flex items-center gap-2 text-[13px] font-semibold text-slate-700"><MapPin size={15} className="text-indigo-500" />{shipment.route}</div></td><td className="px-4 py-4"><p className="text-[13px] font-semibold text-slate-700">{shipment.vehicle}</p><p className="mt-1 text-xs text-slate-500">{shipment.driver}</p></td><td className="px-4 py-4"><div className="flex items-center gap-3"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${shipment.progress}%` }} /></div><span className="text-xs font-bold text-slate-500">{shipment.progress}%</span></div></td><td className="px-4 py-4"><Badge tone={toneForStatus(shipment.status)}>{shipment.status}</Badge></td><td className="px-5 py-4 text-[13px] font-semibold text-slate-600">{shipment.eta}</td></tr>)}</tbody></table></div></Card>
    </div>
  </div>;
}

function WrenchIcon() { return <Truck size={17} />; }
