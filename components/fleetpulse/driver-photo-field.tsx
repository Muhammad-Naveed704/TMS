"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Camera, Check, Crop, ImagePlus, Minus, Plus, RefreshCw, RotateCcw, RotateCw, Trash2, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/components/i18n/language-provider";
import { cn } from "@/lib/utils";

/** What the form should do with the photo when it is saved. */
export type PhotoChange = { blob: Blob } | "remove" | null;

const MAX_INPUT = 15 * 1024 * 1024;
/** Card photo is 4:5 (64 × 80 on the card); stored at up to 480 × 600 so it prints sharp. */
const OUT_W = 480; const OUT_H = 600;
/** Crop window on screen (also 4:5). */
const VW = 280; const VH = 350;
const MAX_ZOOM = 5;
/** Big photos are scaled down to this long side before cropping (fast, low memory). */
const WORK_MAX = 2000;

export const driverPhotoUrl = (id: string, version?: unknown) => (version ? `/api/crm/drivers/${id}/photo?v=${encodeURIComponent(String(version))}` : null);

/** Checks a picked / dropped file; returns an English error message or null. */
export function photoProblem(file: File) {
  if (!file.type.startsWith("image/")) return "Drop an image file (JPG, PNG or WebP).";
  if (file.size > MAX_INPUT) return "The photo is too large. Use one under 15 MB.";
  return null;
}

/** Reads the image (honouring phone EXIF rotation) into a canvas no larger than WORK_MAX. */
async function loadSource(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new Error("This image could not be read. Use a JPG or PNG photo.");
  const scale = Math.min(1, WORK_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare the photo.");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Turns the source by 90° steps. */
function rotated(source: HTMLCanvasElement, quarter: number) {
  const q = ((quarter % 4) + 4) % 4;
  if (!q) return source;
  const canvas = document.createElement("canvas");
  canvas.width = q % 2 ? source.height : source.width; canvas.height = q % 2 ? source.width : source.height;
  const context = canvas.getContext("2d")!;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((q * Math.PI) / 2);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

type View = { zoom: number; x: number; y: number };
const coverScale = (image: HTMLCanvasElement) => Math.max(VW / image.width, VH / image.height);
/** Keeps the image covering the whole crop window (no empty edges). */
function clamp(image: HTMLCanvasElement, view: View): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const s = coverScale(image) * zoom;
  const maxX = Math.max(0, (image.width * s - VW) / 2); const maxY = Math.max(0, (image.height * s - VH) / 2);
  return { zoom, x: Math.min(maxX, Math.max(-maxX, view.x)), y: Math.min(maxY, Math.max(-maxY, view.y)) };
}
function draw(canvas: HTMLCanvasElement | null, image: HTMLCanvasElement, view: View, width: number, height: number) {
  if (!canvas) return;
  const ratio = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
  const context = canvas.getContext("2d"); if (!context) return;
  const k = width / VW; // the small preview draws the same crop at a smaller size
  const s = coverScale(image) * view.zoom * k;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, width / 2 + view.x * k - (image.width * s) / 2, height / 2 + view.y * k - (image.height * s) / 2, image.width * s, image.height * s);
}
/** Cuts the chosen 4:5 area out as a JPEG (also strips EXIF / location data). */
async function exportCrop(image: HTMLCanvasElement, view: View): Promise<Blob> {
  const s = coverScale(image) * view.zoom;
  const sw = VW / s; const sh = VH / s;
  const sx = image.width / 2 - view.x / s - sw / 2; const sy = image.height / 2 - view.y / s - sh / 2;
  const width = Math.max(64, Math.round(Math.min(OUT_W, sw))); const height = Math.round(width * (OUT_H / OUT_W));
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("This image could not be prepared.");
  return blob;
}

/**
 * Custom crop: drag to move, zoom (slider, buttons, mouse wheel, pinch), rotate.
 * The frame has the card's 4:5 shape; a small live preview shows how it looks on the card.
 */
export function PhotoCropDialog({ file, onDone, onCancel }: { file: Blob; onDone: (blob: Blob) => void; onCancel: () => void }) {
  const t = useT();
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [quarter, setQuarter] = useState(0);
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const main = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    let alive = true;
    loadSource(file).then((canvas) => { if (alive) { setSource(canvas); setImage(canvas); } })
      .catch((error) => { toast.error(t(error instanceof Error ? error.message : "This image could not be read.")); onCancel(); });
    return () => { alive = false; };
  }, [file, onCancel, t]);
  useEffect(() => {
    if (!image) return;
    draw(main.current, image, view, VW, VH);
    draw(small.current, image, view, 64, 80);
  }, [image, view]);

  const update = useCallback((next: (current: View) => View) => { if (image) setView((current) => clamp(image, next(current))); }, [image]);
  function rotate(step: number) {
    if (!source) return;
    const q = quarter + step; const next = rotated(source, q);
    setQuarter(q); setImage(next); setView({ zoom: 1, x: 0, y: 0 });
  }
  /** Zooms keeping the point under the cursor / fingers still. */
  function zoomAt(zoom: number, px = VW / 2, py = VH / 2) {
    update((current) => {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom)); const f = next / current.zoom;
      const cx = px - VW / 2; const cy = py - VH / 2;
      return { zoom: next, x: cx - (cx - current.x) * f, y: cy - (cy - current.y) * f };
    });
  }
  const local = (e: React.PointerEvent | React.WheelEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * VW, y: ((e.clientY - r.top) / r.height) * VH }; };
  function onPointerDown(e: React.PointerEvent) { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, local(e)); if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom }; } }
  function onPointerMove(e: React.PointerEvent) {
    const last = pointers.current.get(e.pointerId); if (!last) return;
    const point = local(e); pointers.current.set(e.pointerId, point);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomAt(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.distance)), (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (pointers.current.size === 1) update((current) => ({ ...current, x: current.x + point.x - last.x, y: current.y + point.y - last.y }));
  }
  function onPointerUp(e: React.PointerEvent) { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; }
  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 20 : 5;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) { e.preventDefault(); update((c) => ({ ...c, x: c.x + moves[e.key][0], y: c.y + moves[e.key][1] })); }
    else if (e.key === "+" || e.key === "=") zoomAt(view.zoom + 0.2);
    else if (e.key === "-") zoomAt(view.zoom - 0.2);
  }
  async function apply() {
    if (!image) return;
    setSaving(true);
    try { onDone(await exportCrop(image, view)); }
    catch (error) { toast.error(t(error instanceof Error ? error.message : "This image could not be prepared.")); setSaving(false); }
  }

  return <Dialog.Root open onOpenChange={(open) => !open && !saving && onCancel()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-(--fp-bg-082d27)/60 backdrop-blur-sm" />
      <Dialog.Content onKeyDown={onKeyDown} className="fixed inset-x-3 top-[4vh] z-[60] mx-auto max-h-[92vh] max-w-[640px] overflow-y-auto rounded-[24px] bg-surface shadow-2xl outline-none">
        <div className="flex items-start gap-3 border-b border-(--fp-ln-edf2ef) px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--fp-bg-e8f5f1) text-(--fp-tx-0f5448)"><Crop size={18} /></span>
          <div className="min-w-0 flex-1">
            <Dialog.Title className="text-[17px] font-bold text-(--fp-tx-102d27)">{t("Crop photo")}</Dialog.Title>
            <Dialog.Description className="mt-0.5 text-xs text-(--fp-tx-789088)">{t("Drag the photo to move it. Zoom so the face fills the oval.")}</Dialog.Description>
          </div>
          <Dialog.Close disabled={saving} aria-label={t("Close")} className="grid size-9 shrink-0 place-items-center rounded-xl text-(--fp-tx-54736b) hover:bg-(--fp-bg-f2f7f5)"><X size={17} /></Dialog.Close>
        </div>

        <div className="grid gap-5 p-5 sm:grid-cols-[auto_1fr]">
          <div className="relative mx-auto w-full max-w-[280px] overflow-hidden rounded-2xl bg-(--fp-bg-e9efed) shadow-inner" style={{ aspectRatio: `${VW} / ${VH}` }}>
            {!image && <div className="absolute inset-0 grid place-items-center text-(--fp-tx-789088)"><RefreshCw size={22} className="animate-spin" /></div>}
            <canvas ref={main} tabIndex={0} aria-label={t("Crop area. Drag or use the arrow keys to move, + and - to zoom.")}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
              onWheel={(e) => { const p = local(e); zoomAt(view.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), p.x, p.y); }}
              className={cn("size-full touch-none cursor-grab outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-(--fp-ln-0f5448)", !image && "invisible")} />
            {/* guides: rule of thirds + face oval */}
            <svg className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none">
              <defs><mask id="face-hole"><rect width={VW} height={VH} fill="white" /><ellipse cx={VW / 2} cy={VH * 0.42} rx={VW * 0.3} ry={VH * 0.28} fill="black" /></mask></defs>
              <rect width={VW} height={VH} fill="#0b2a24" opacity=".28" mask="url(#face-hole)" />
              <ellipse cx={VW / 2} cy={VH * 0.42} rx={VW * 0.3} ry={VH * 0.28} fill="none" stroke="#fff" strokeWidth="1.5" strokeDasharray="5 4" opacity=".9" />
              {[1, 2].map((i) => <g key={i} stroke="#fff" strokeOpacity=".35" strokeWidth="1"><line x1={(VW / 3) * i} x2={(VW / 3) * i} y1="0" y2={VH} /><line y1={(VH / 3) * i} y2={(VH / 3) * i} x1="0" x2={VW} /></g>)}
              <rect x="1" y="1" width={VW - 2} height={VH - 2} rx="14" fill="none" stroke="#fff" strokeWidth="2" />
            </svg>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex items-center gap-3 rounded-2xl border border-(--fp-ln-e3ece8) bg-(--fp-bg-f7faf9) p-3">
              <canvas ref={small} className="h-[80px] w-[64px] shrink-0 rounded-lg bg-surface shadow-[0_2px_6px_rgba(16,45,39,.18)] ring-2 ring-surface" />
              <div className="min-w-0"><p className="text-sm font-semibold text-(--fp-tx-102d27)">{t("On the ID card")}</p><p className="mt-0.5 text-[11px] leading-snug text-(--fp-tx-789088)">{t("This is how the photo will look on the card.")}</p></div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-(--fp-tx-45665d)"><span>{t("Zoom")}</span><span className="tabular-nums text-(--fp-tx-0f5448)">{Math.round(view.zoom * 100)}%</span></div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => zoomAt(view.zoom - 0.25)} disabled={!image || view.zoom <= 1} aria-label={t("Zoom out")} className="grid size-8 shrink-0 place-items-center rounded-lg border border-(--fp-ln-dce8e3) text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-40"><Minus size={14} /></button>
                <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} disabled={!image} onChange={(e) => zoomAt(Number(e.target.value))} aria-label={t("Zoom")} className="h-1.5 w-full cursor-pointer accent-(--fp-bg-0f5448)" />
                <button type="button" onClick={() => zoomAt(view.zoom + 0.25)} disabled={!image || view.zoom >= MAX_ZOOM} aria-label={t("Zoom in")} className="grid size-8 shrink-0 place-items-center rounded-lg border border-(--fp-ln-dce8e3) text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-40"><Plus size={14} /></button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => rotate(-1)} disabled={!image} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-(--fp-ln-dce8e3) text-xs font-semibold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-40"><RotateCcw size={14} />{t("Left")}</button>
              <button type="button" onClick={() => rotate(1)} disabled={!image} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-(--fp-ln-dce8e3) text-xs font-semibold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-40"><RotateCw size={14} />{t("Right")}</button>
              <button type="button" onClick={() => setView({ zoom: 1, x: 0, y: 0 })} disabled={!image} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-(--fp-ln-dce8e3) text-xs font-semibold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5) disabled:opacity-40"><RefreshCw size={13} />{t("Reset")}</button>
            </div>
            <p className="text-[11px] leading-snug text-(--fp-tx-91a49f)">{t("Tip: use the mouse wheel or pinch to zoom, and the arrow keys to nudge.")}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-(--fp-ln-edf2ef) px-5 py-4">
          <Dialog.Close asChild><button type="button" disabled={saving} className="inline-flex h-11 items-center rounded-xl border border-(--fp-ln-dce8e3) px-4 text-sm font-bold text-(--fp-tx-45665d) hover:bg-(--fp-bg-f2f7f5)">{t("Cancel")}</button></Dialog.Close>
          <button type="button" onClick={apply} disabled={!image || saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">{saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{t("Use this photo")}</button>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

/**
 * Driver photo picker: click to choose, drag & drop a file, crop, replace or remove.
 * `current` is the saved photo URL; `onChange` receives the pending change and a preview URL for the ID card.
 */
export function DriverPhotoField({ current, name, onChange, disabled }: {
  current: string | null; name: string; disabled?: boolean;
  onChange: (change: PhotoChange, preview: string | null) => void;
}) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(current);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The full picked image, so "Crop" can re-crop from the original instead of the cropped result. */
  const [original, setOriginal] = useState<Blob | null>(null);
  const [cropping, setCropping] = useState<Blob | null>(null);
  const local = useRef<string | null>(null);
  useEffect(() => () => { if (local.current) URL.revokeObjectURL(local.current); }, []);
  const cancelCrop = useCallback(() => setCropping(null), []);

  function take(file: File | undefined | null) {
    if (!file || disabled) return;
    const problem = photoProblem(file);
    if (problem) return void toast.error(t(problem));
    setOriginal(file); setCropping(file);
  }
  async function recrop() {
    if (original) return setCropping(original);
    if (!preview) return;
    setBusy(true);
    try {
      const response = await fetch(preview);
      if (!response.ok) throw new Error();
      const blob = await response.blob(); setOriginal(blob); setCropping(blob);
    } catch { toast.error(t("This image could not be read.")); }
    finally { setBusy(false); }
  }
  function cropped(blob: Blob) {
    setCropping(null);
    if (local.current) URL.revokeObjectURL(local.current);
    local.current = URL.createObjectURL(blob);
    setPreview(local.current);
    onChange({ blob }, local.current);
  }
  function remove() {
    if (local.current) { URL.revokeObjectURL(local.current); local.current = null; }
    setPreview(null); setOriginal(null);
    onChange(current ? "remove" : null, null);
  }

  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
  const button = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-(--fp-ln-cfe0da) bg-surface px-3 text-xs font-semibold text-(--fp-tx-0f5448) transition hover:border-(--fp-ln-0f5448) disabled:opacity-60";
  return <div
    onDragEnter={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
    onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = disabled ? "none" : "copy"; }}
    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
    onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
    className={cn("flex items-center gap-4 rounded-2xl border-[1.5px] border-dashed p-3 transition", over ? "border-(--fp-ln-0f5448) bg-(--fp-bg-edf7f4)" : "border-(--fp-ln-d3e2dc) bg-(--fp-bg-fafcfb)")}
  >
    <button type="button" disabled={disabled || busy} onClick={() => (preview ? recrop() : input.current?.click())} aria-label={preview ? t("Crop photo") : t("Add photo")}
      className="group relative grid h-[100px] w-[80px] shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-(--fp-bg-d9ece6) to-(--fp-bg-b9d8ce) text-2xl font-black text-(--fp-tx-0f5448) ring-2 ring-surface shadow-[0_2px_8px_rgba(16,45,39,.15)] disabled:cursor-not-allowed">
      {/* eslint-disable-next-line @next/next/no-img-element -- auth-protected API image or local blob preview */}
      {preview ? <img src={preview} alt={name || t("Driver photo")} className="size-full object-cover" onError={() => setPreview(null)} /> : initials}
      <span className={cn("absolute inset-0 grid place-items-center bg-(--fp-bg-0b2a24)/55 text-white opacity-0 transition group-hover:opacity-100", (over || busy) && "opacity-100")}>
        {busy ? <RefreshCw size={20} className="animate-spin" /> : preview ? <Crop size={20} /> : <Camera size={20} />}
      </span>
    </button>
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-(--fp-tx-102d27)"><UploadCloud size={15} className="text-(--fp-tx-0f5448)" />{over ? t("Drop the photo here") : t("Driver photo")}</p>
      <p className="mt-0.5 text-[11px] leading-snug text-(--fp-tx-789088)">{t("Drag & drop a photo here, or click to choose. You can crop it to fit the ID card.")}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" disabled={disabled || busy} onClick={() => input.current?.click()} className={button}><ImagePlus size={14} />{preview ? t("Change photo") : t("Upload photo")}</button>
        {preview && <button type="button" disabled={disabled || busy} onClick={recrop} className={button}><Crop size={14} />{t("Crop")}</button>}
        {preview && <button type="button" disabled={disabled || busy} onClick={remove} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"><Trash2 size={14} />{t("Remove")}</button>}
      </div>
    </div>
    <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    {cropping && <PhotoCropDialog file={cropping} onDone={cropped} onCancel={cancelCrop} />}
  </div>;
}

/** Small round-cornered driver photo with initials fallback (lists, headers). */
export function DriverAvatar({ id, version, name, className }: { id: string; version?: unknown; name: string; className?: string }) {
  const url = driverPhotoUrl(id, version);
  const [broken, setBroken] = useState<string | null>(null);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
  return <span className={cn("grid shrink-0 place-items-center overflow-hidden bg-(--fp-bg-e8f5f1) font-bold text-(--fp-tx-0f5448)", className)}>
    {/* eslint-disable-next-line @next/next/no-img-element -- auth-protected API image */}
    {url && broken !== url ? <img src={url} alt={name} loading="lazy" className="size-full object-cover" onError={() => setBroken(url)} /> : initials}
  </span>;
}
