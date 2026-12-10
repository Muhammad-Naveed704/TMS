"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { createPortal } from "react-dom";
import { Phone, RotateCw, ShieldCheck, Truck } from "lucide-react";
import { useT } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

export type DriverCardData = {
  employee_code: string; name: string; phone: string; cnic?: string | null;
  license_number: string; license_type?: string | null; license_expires_on?: string | null;
  company_name: string; company_address?: string | null; company_phone?: string | null; company_email?: string | null;
  issued_on?: string | null;
  /** Photo URL (or a local preview / data URL). Empty shows the initials. */
  photo_url?: string | null;
};

/** Card size: ISO CR80 (85.6 × 54 mm) at 96 dpi, so print is true to size. */
const W = 324; const H = 204;
const fmt = (iso?: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(String(iso).slice(0, 10) + "T00:00:00")) : "—");
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";

/**
 * Plain text inside the QR: any phone camera / scanner app shows these details directly,
 * with no internet and no login needed. Kept short so the code stays easy to scan at card size.
 */
export function driverQrText(d: DriverCardData) {
  return [
    `${d.company_name} - Driver ID`,
    d.name,
    `Code: ${d.employee_code}`,
    `Ph: ${d.phone}`,
    d.cnic && `CNIC: ${d.cnic}`,
    `Lic: ${d.license_number}${d.license_type ? ` ${d.license_type}` : ""}`,
    d.license_expires_on && `Valid: ${fmt(d.license_expires_on)}`,
  ].filter(Boolean).join(String.fromCharCode(10));
}

/** Real, scannable QR code drawn as crisp SVG (prints sharp at any size). */
function Qr({ text, size }: { text: string; size: number }) {
  const path = useMemo(() => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "L" });
    const n = modules.size; let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { d, n };
  }, [text]);
  return <div className="rounded-[5px] bg-white p-[4px] shadow-[0_1px_3px_rgba(16,45,39,.25)]" style={{ width: size, height: size }}>
    <svg viewBox={`0 0 ${path.n} ${path.n}`} className="size-full" shapeRendering="crispEdges" role="img" aria-label="QR code"><path d={path.d} fill="#0b2a24" /></svg>
  </div>;
}

function Front({ d }: { d: DriverCardData }) {
  const t = useT();
  return <div className="relative size-full overflow-hidden rounded-[14px] bg-[#f6faf8] text-[#102d27]">
    {/* header band */}
    <div className="absolute inset-x-0 top-0 h-[58px] bg-gradient-to-r from-[#0b3d34] via-[#0f5448] to-[#147a66]">
      <svg className="absolute inset-0 size-full opacity-[.18]" viewBox="0 0 324 58" preserveAspectRatio="none"><path d="M0 40 C80 10 140 70 220 30 S300 10 324 22 V0 H0Z" fill="#fff" /></svg>
      <div className="relative flex h-full items-center gap-2.5 px-4">
        <span className="grid size-8 place-items-center rounded-lg bg-white/15 text-white ring-1 ring-white/25"><Truck size={16} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-black uppercase leading-tight tracking-[.04em] text-white">{d.company_name}</p>
          <p className="text-[7.5px] font-semibold uppercase tracking-[.22em] text-white/70">{t("Driver identity card")}</p>
        </div>
        <span className="rounded-md bg-[#ef6c3b] px-1.5 py-0.5 text-[7px] font-black uppercase tracking-[.14em] text-white">{t("Driver")}</span>
      </div>
    </div>
    {/* guilloche background */}
    <svg className="absolute bottom-0 end-0 h-[150px] w-[200px] text-[#0f5448] opacity-[.07]" viewBox="0 0 200 150">{Array.from({ length: 9 }, (_, i) => <circle key={i} cx="170" cy="130" r={20 + i * 14} fill="none" stroke="currentColor" strokeWidth="1" />)}</svg>
    {/* photo */}
    <div className="absolute start-4 top-[68px] grid h-[80px] w-[64px] place-items-center overflow-hidden rounded-lg bg-gradient-to-br from-[#d9ece6] to-[#b9d8ce] text-[24px] font-black text-[#0f5448] shadow-[0_2px_6px_rgba(16,45,39,.18)] ring-2 ring-white">
      {d.photo_url
        // eslint-disable-next-line @next/next/no-img-element -- private, auth-protected image (or a local blob preview)
        ? <img src={d.photo_url} alt={d.name} draggable={false} className="size-full object-cover" />
        : initials(d.name)}
    </div>
    {/* chip */}
    <div className="absolute bottom-[14px] start-4 h-[22px] w-[30px] rounded-[5px] bg-gradient-to-br from-[#f3d98b] via-[#d9b25a] to-[#b98f34] shadow-inner">
      <div className="absolute inset-[4px] rounded-[2px] border border-[#8f6a20]/40" /><div className="absolute inset-y-[4px] left-1/2 w-px bg-[#8f6a20]/40" />
    </div>
    {/* details */}
    <div className="absolute end-4 start-[92px] top-[66px]">
      <p className="truncate pe-1 text-[15px] font-black leading-tight tracking-[-.01em]">{d.name}</p>
      <p className="mt-0.5 font-mono text-[10px] font-bold tracking-[.12em] text-[#ef6c3b]">{d.employee_code}</p>
    </div>
    {/* licence details: a column of its own, clear of the QR */}
    <div className="absolute end-[84px] start-[92px] top-[103px] grid grid-cols-2 gap-x-2.5 gap-y-1">
      {[[t("Licence no."), d.license_number, ""], [t("Class"), d.license_type || "—", ""], [t("Valid till"), fmt(d.license_expires_on), "col-span-2"], [t("CNIC"), d.cnic || "—", "col-span-2"]].map(([k, v, span]) => <div key={k} className={cn("min-w-0", span)}>
        <p className="text-[6px] font-bold uppercase tracking-[.12em] text-[#7d978f]">{k}</p>
        <p className="truncate text-[8.5px] font-bold uppercase tracking-[-.01em]" title={v}>{v}</p>
      </div>)}
    </div>
    {/* QR with its caption underneath */}
    <div className="absolute end-3 top-[94px] flex flex-col items-center">
      <Qr text={driverQrText(d)} size={66} />
      <p className="mt-1 text-[5.5px] font-bold uppercase tracking-[.12em] text-[#7d978f]">{t("Scan for details")}</p>
    </div>
    {/* holographic seal */}
    <div className="absolute bottom-[14px] start-[54px] grid size-[22px] place-items-center rounded-full bg-[conic-gradient(from_0deg,#7dd3fc,#c4b5fd,#f9a8d4,#fde68a,#86efac,#7dd3fc)] opacity-80 shadow-sm"><ShieldCheck size={13} className="text-white drop-shadow" /></div>
  </div>;
}

function Back({ d }: { d: DriverCardData }) {
  const t = useT();
  return <div className="relative size-full overflow-hidden rounded-[14px] bg-gradient-to-br from-[#0b3d34] via-[#0f5448] to-[#0a352e] text-white">
    <div className="absolute inset-x-0 top-[18px] h-[30px] bg-[#071f1a]" />
    <svg className="absolute -start-10 bottom-0 h-[160px] w-[220px] opacity-[.08]" viewBox="0 0 220 160">{Array.from({ length: 10 }, (_, i) => <circle key={i} cx="20" cy="150" r={18 + i * 14} fill="none" stroke="#fff" strokeWidth="1" />)}</svg>
    <div className="absolute end-[108px] start-4 top-[58px] space-y-1.5 text-[8px] leading-snug text-white/85">
      <p className="font-bold uppercase tracking-[.16em] text-white">{t("Card holder rules")}</p>
      <p>{t("This card is the property of {company}. Carry it on every trip and show it on request.", { company: d.company_name })}</p>
      <p>{t("If found, please return to the address below.")}</p>
    </div>
    <div className="absolute end-[108px] start-4 top-[118px]">
      <div className="min-w-0 text-[7.5px] leading-snug text-white/80">
        <p className="truncate text-[9px] font-black uppercase tracking-[.06em] text-white">{d.company_name}</p>
        {d.company_address && <p className="line-clamp-2">{d.company_address}</p>}
        {(d.company_phone || d.company_email) && <p className="mt-0.5 flex items-center gap-1 truncate"><Phone size={8} />{[d.company_phone, d.company_email].filter(Boolean).join(" · ")}</p>}
      </div>
    </div>
    <div className="absolute end-4 top-[56px] flex flex-col items-center">
      <Qr text={driverQrText(d)} size={84} />
      <p className="mt-1 font-mono text-[6.5px] font-bold tracking-[.18em] text-white/80">{d.employee_code}</p>
    </div>
    <div className="absolute inset-x-4 bottom-3 flex items-end justify-between text-[7px] text-white/70">
      <div><div className="mb-0.5 h-px w-24 bg-white/50" />{t("Authorised signature")}</div>
      <div className="text-end">{t("Issued")}: <span className="font-bold text-white">{fmt(d.issued_on ?? new Date().toISOString())}</span><br />{t("Driver phone")}: <span className="font-bold text-white">{d.phone}</span></div>
    </div>
  </div>;
}

/** 3D driver ID card: tilts with the mouse, click to flip, prints both sides at real card size. */
export function DriverIdCard({ data, scale: maxScale = 1.25 }: { data: DriverCardData; scale?: number }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  useEffect(() => {
    const box = boxRef.current; if (!box) return;
    const observer = new ResizeObserver(([entry]) => setFit(entry.contentRect.width / W));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const scale = Math.max(0.6, Math.min(maxScale, fit ?? maxScale));
  const [tilt, setTilt] = useState({ x: 0, y: 0, gx: 50, gy: 50 });
  const [flipped, setFlipped] = useState(false);

  function move(event: React.PointerEvent) {
    const box = ref.current?.getBoundingClientRect(); if (!box) return;
    const px = (event.clientX - box.left) / box.width; const py = (event.clientY - box.top) / box.height;
    setTilt({ x: (0.5 - py) * 18, y: (px - 0.5) * 22, gx: px * 100, gy: py * 100 });
  }
  const face = "absolute inset-0 [backface-visibility:hidden] [-webkit-backface-visibility:hidden]";

  return <div ref={boxRef} className="flex w-full flex-col items-center">
    <div ref={ref} onPointerMove={move} onPointerLeave={() => setTilt({ x: 0, y: 0, gx: 50, gy: 50 })} onClick={() => setFlipped((f) => !f)}
      role="button" tabIndex={0} aria-label={t("Flip card")} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFlipped((f) => !f); } }}
      className="cursor-pointer select-none [perspective:1100px]" style={{ width: W * scale, height: H * scale }}>
      <div className="relative size-full transition-transform duration-200 ease-out [transform-style:preserve-3d]" style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}>
        <div className="absolute inset-0 rounded-[18px] [transform-style:preserve-3d]" style={{ transition: "transform .7s cubic-bezier(.2,.8,.2,1)", transform: `rotateY(${flipped ? 180 : 0}deg)` }}>
          <div className={cn(face, "rounded-[18px] shadow-[0_25px_50px_-12px_rgba(16,45,39,.45),0_8px_16px_-8px_rgba(16,45,39,.3)]")}>
            <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "top left" }}><Front d={data} /></div>
            <div className="pointer-events-none absolute inset-0 rounded-[18px] mix-blend-soft-light" style={{ background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,.75), transparent 55%)` }} />
          </div>
          <div className={cn(face, "rounded-[18px] shadow-[0_25px_50px_-12px_rgba(16,45,39,.45)] [transform:rotateY(180deg)]")}>
            <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "top left" }}><Back d={data} /></div>
            <div className="pointer-events-none absolute inset-0 rounded-[18px] mix-blend-overlay" style={{ background: `radial-gradient(circle at ${100 - tilt.gx}% ${tilt.gy}%, rgba(255,255,255,.45), transparent 55%)` }} />
          </div>
        </div>
      </div>
    </div>
    <p className="mt-4 flex items-center gap-1.5 text-[11px] font-semibold text-[#8aa098]"><RotateCw size={12} />{t("Move the mouse to tilt · click to flip")}</p>
  </div>;
}

/** Print-only sheet: front and back at true size (85.6 × 54 mm) with cut lines; everything else is hidden while printing. */
export function DriverCardPrintSheet({ data }: { data: DriverCardData }) {
  if (typeof document === "undefined") return null;
  return createPortal(<div className="driver-card-print">
    <style>{`
      .driver-card-print { display: none; }
      @media print {
        @page { size: A4; margin: 12mm; }
        body > *:not(.driver-card-print) { display: none !important; }
        .driver-card-print { display: flex !important; gap: 8mm; flex-wrap: wrap; align-items: flex-start; }
        .driver-card-print * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .driver-card-print .cut { outline: 0.2mm dashed #9ab; outline-offset: 1.5mm; border-radius: 14px; }
      }
    `}</style>
    <div className="cut" style={{ width: W, height: H }}><Front d={data} /></div>
    <div className="cut" style={{ width: W, height: H }}><Back d={data} /></div>
  </div>, document.body);
}
