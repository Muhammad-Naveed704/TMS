"use client";

import { useCallback, useEffect, useState } from "react";
import { Radio, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import type { TrackerCatalog } from "@/lib/gps/catalog";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput } from "@/components/ui/floating-input";

type Device = { id: string; vehicle_id: string; imei: string; brand: string; model: string; protocol: string; port: number; status: string; last_position_at: string | null };
type Listing = { devices: Device[]; configured: boolean; host: string | null };

export function GpsDevicePanel({ vehicleId, registration }: { vehicleId: string; registration: string }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [catalog, setCatalog] = useState<TrackerCatalog | null>(null);
  const [brand, setBrand] = useState(""); const [model, setModel] = useState(""); const [imei, setImei] = useState("");
  const [custom, setCustom] = useState({ brand: "", model: "", protocol: "", port: "", source_url: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const [devices, models] = await Promise.all([api.get<Listing>("/api/gps/devices"), api.get<TrackerCatalog>("/api/gps/catalog")]); setListing(devices); setCatalog(models); } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load GPS devices"); } }, []);
  useEffect(() => { void load(); }, [load]);
  const device = listing?.devices.find((entry) => entry.vehicle_id === vehicleId);
  const selected = catalog?.models.find((entry) => entry.brand === brand && entry.model === model);
  async function register() {
    if (!selected || !/^[A-Za-z0-9_-]{8,32}$/.test(imei)) { toast.error("Choose a model and enter its tracker identifier"); return; }
    setBusy(true);
    try { await api.post("/api/gps/devices", { vehicle_id: vehicleId, brand, model, imei }); toast.success("GPS device registered"); await load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Registration failed"); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!device || !window.confirm(`Remove tracker ${device.imei} from ${registration}?`)) return;
    setBusy(true);
    try { await api.delete(`/api/gps/devices/${device.id}`); toast.success("GPS device removed"); await load(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove device"); }
    finally { setBusy(false); }
  }
  async function addCustomModel() {
    setBusy(true);
    try {
      await api.post("/api/gps/catalog", { ...custom, port: Number(custom.port) });
      toast.success("Tracker model added to the catalog");
      setBrand(custom.brand); setModel(custom.model); await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not add tracker model"); }
    finally { setBusy(false); }
  }
  return <section className="mt-5 rounded-2xl border border-(--fp-ln-dce8e3) bg-(--fp-bg-f8fbfa) p-4 sm:p-5" aria-label="GPS tracker">
    <div className="mb-4 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Radio size={18} className="text-(--fp-tx-0f5448)" /><h3 className="font-bold text-(--fp-tx-153d34)">GPS tracker</h3></div><button type="button" onClick={load} aria-label="Refresh GPS status" className="rounded-lg p-2 text-(--fp-tx-54736b) hover:bg-(--fp-bg-e4f0ec)"><RefreshCw size={15} /></button></div>
    {device ? <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><strong className="text-(--fp-tx-153d34)">{device.brand} · {device.model}</strong><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${device.status === "online" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{device.status}</span></div>
      <p className="text-sm text-(--fp-tx-54736b)">Identifier: {device.imei} · {device.protocol} protocol</p>
      <p className="text-sm text-(--fp-tx-54736b)">Send tracker data to <strong>{listing?.host ?? "your public Traccar host"}:{device.port}</strong></p>
      <p className="text-xs text-(--fp-tx-789088)">Last GPS fix: {device.last_position_at ? new Date(device.last_position_at).toLocaleString() : "Awaiting first position"}</p>
      <button type="button" disabled={busy} onClick={remove} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={13} />Remove device</button>
    </div> : <div className="space-y-3">
      {listing && !listing.configured && <p className="rounded-lg bg-(--fp-bg-e9f3ef) px-3 py-2 text-xs font-semibold text-(--fp-tx-315b4f)">No GPS tracker is connected. This vehicle works normally without one. When your device arrives, configure Traccar and return here to register it.</p>}
      <div className="grid gap-3 md:grid-cols-3"><CustomSelect label="Tracker brand" value={brand} onValueChange={(value) => { setBrand(value); setModel(""); }} options={[...new Set((catalog?.models ?? []).map((entry) => entry.brand))].map((value) => ({ value, label: value }))} /><CustomSelect label="Tracker model" value={model} onValueChange={setModel} options={(catalog?.models ?? []).filter((entry) => entry.brand === brand).map((entry) => ({ value: entry.model, label: entry.model }))} /><FloatingInput label="IMEI / device identifier" value={imei} onChange={(event) => setImei(event.target.value.trim())} /></div>
      {selected && <p className="text-xs text-(--fp-tx-54736b)">Configure {selected.protocol} TCP protocol at {listing?.host ?? "public server address"}:{selected.port}. The device needs an active SIM/data plan and correct APN.</p>}
      <button type="button" disabled={busy || !listing?.configured} onClick={register} className="rounded-xl bg-(--fp-bg-0f5448) px-4 py-2.5 text-sm font-semibold text-white hover:bg-(--fp-bg-0b4239) disabled:opacity-50">Register tracker</button>
      {listing && !listing.configured && <p className="text-xs text-(--fp-tx-789088)">To enable registration later, set TRACCAR_URL, TRACCAR_TOKEN and TRACCAR_DEVICE_HOST in .env.local.</p>}
      <details className="border-t border-(--fp-ln-dce8e3) pt-3"><summary className="cursor-pointer text-xs font-semibold text-(--fp-tx-54736b)">Add another model or imported tracker</summary><p className="mt-2 text-xs text-(--fp-tx-789088)">Administrators can add a model after confirming its Traccar protocol and port from device documentation. Open that port in Traccar and your firewall.</p><div className="mt-3 grid gap-3 md:grid-cols-2"><FloatingInput label="Manufacturer / brand" value={custom.brand} onChange={(event) => setCustom({ ...custom, brand: event.target.value })} /><FloatingInput label="Model" value={custom.model} onChange={(event) => setCustom({ ...custom, model: event.target.value })} /><FloatingInput label="Traccar protocol ID" value={custom.protocol} onChange={(event) => setCustom({ ...custom, protocol: event.target.value })} /><FloatingInput label="TCP port" value={custom.port} inputMode="numeric" onChange={(event) => setCustom({ ...custom, port: event.target.value })} /><FloatingInput label="Documentation HTTPS URL" value={custom.source_url} onChange={(event) => setCustom({ ...custom, source_url: event.target.value })} /></div><button type="button" disabled={busy} onClick={addCustomModel} className="mt-3 rounded-lg border border-(--fp-ln-b9d2c9) px-3 py-2 text-xs font-bold text-(--fp-tx-0f5448) hover:bg-(--fp-bg-e9f5f1) disabled:opacity-50">Add model</button></details>
    </div>}
  </section>;
}
