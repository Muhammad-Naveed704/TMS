"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, ChevronDown, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { api, crmApi } from "@/lib/api-client";
import { Button } from "@/components/ui/primitives";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { SectionLoader } from "@/components/ui/app-loader";
import { DocumentDialog } from "@/components/print/document-dialog";
import { labelOptions } from "@/lib/labels";
import { normalizeCity, PAKISTAN_CITIES } from "@/lib/cities";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import { tr } from "@/lib/i18n";

type Client = { id: string; name: string; code: string };

/** The shipment row returned by POST /api/shipments and PATCH /api/shipments/[id]. */
export type SavedShipment = {
  id: string;
  shipment_number: string;
  consignment_number: string;
  status: string;
  [key: string]: unknown;
};

type ShipmentDetail = SavedShipment & {
  client_id: string;
  client_name?: string;
  origin_city: string;
  origin_address: string | null;
  destination_city: string;
  destination_address: string | null;
  cargo_description: string;
  cargo_weight_tons: number | string;
  freight_amount: number | string;
  pickup_at: string | null;
  eta: string | null;
  notes: string | null;
  consignee_name: string | null;
  consignee_phone: string | null;
  packages: number | null;
  payment_mode: string | null;
};

type Form = {
  client_id: string;
  origin_city: string;
  destination_city: string;
  cargo_description: string;
  cargo_weight_tons: string;
  freight_amount: string;
  eta: string;
  pickup_at: string;
  origin_address: string;
  destination_address: string;
  consignee_name: string;
  consignee_phone: string;
  packages: string;
  payment_mode: string;
  notes: string;
};

const emptyForm: Form = {
  client_id: "",
  origin_city: "",
  destination_city: "",
  cargo_description: "",
  cargo_weight_tons: "",
  freight_amount: "",
  eta: "",
  pickup_at: "",
  origin_address: "",
  destination_address: "",
  consignee_name: "",
  consignee_phone: "",
  packages: "",
  payment_mode: "",
  notes: "",
};

/** ISO timestamp → local "YYYY-MM-DD" for a date input. */
const toDateInput = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
/** Local date → ISO timestamp. Delivery dates count until the end of that day. */
const fromDateInput = (value: string, endOfDay: boolean) => (value ? new Date(`${value}T${endOfDay ? "23:59:00" : "00:00:00"}`).toISOString() : null);

function toForm(s: ShipmentDetail): Form {
  return {
    client_id: s.client_id,
    origin_city: s.origin_city ?? "",
    destination_city: s.destination_city ?? "",
    cargo_description: s.cargo_description ?? "",
    cargo_weight_tons: s.cargo_weight_tons != null ? String(Number(s.cargo_weight_tons)) : "",
    freight_amount: s.freight_amount != null ? String(Number(s.freight_amount)) : "",
    eta: toDateInput(s.eta),
    pickup_at: toDateInput(s.pickup_at),
    origin_address: s.origin_address ?? "",
    destination_address: s.destination_address ?? "",
    consignee_name: s.consignee_name ?? "",
    consignee_phone: s.consignee_phone ?? "",
    packages: s.packages != null ? String(s.packages) : "",
    payment_mode: s.payment_mode ?? "",
    notes: s.notes ?? "",
  };
}

type BookingDialogProps = {
  /** Edit this booking (loads its details and saves with PATCH). Leave empty for a new booking. */
  shipment?: { id: string; shipment_number?: string } | null;
  /** Controlled open state. When left out, the dialog opens from `trigger` (or the default "New booking" button). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Optional custom trigger element (must accept a ref, e.g. a <button>). Ignored when `open` is controlled. */
  trigger?: ReactNode;
  /** Called after a successful save with the saved shipment. */
  onSaved?: (shipment: SavedShipment, mode: "create" | "edit") => void;
  /** Open the bilty for printing right after a new booking (default true). */
  printAfterCreate?: boolean;
  /** Render the booking form inline in the current page instead of in a modal. */
  presentation?: "modal" | "page";
};

/** New booking / edit booking dialog. After a new booking it opens the bilty so it can be printed. */
export function BookingDialog({ shipment, open: openProp, onOpenChange, trigger, onSaved, printAfterCreate = true, presentation = "modal" }: BookingDialogProps) {
  const t = useT();
  const [openState, setOpenState] = useState(false);
  const [biltyId, setBiltyId] = useState<string | null>(null);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const editing = Boolean(shipment?.id);
  function setOpen(value: boolean) {
    if (!controlled) setOpenState(value);
    onOpenChange?.(value);
  }
  function saved(record: SavedShipment) {
    setOpen(false);
    onSaved?.(record, editing ? "edit" : "create");
    if (!editing && printAfterCreate) setBiltyId(record.id);
  }

  if (presentation === "page") {
    if (!open) return null;
    return (
      <section className="mx-auto w-full max-w-5xl overflow-hidden rounded-[24px] border border-[#dce8e3] bg-white shadow-[0_12px_38px_rgba(17,70,59,.06)]">
        <BookingForm shipmentId={shipment?.id} onSaved={saved} onCancel={() => setOpen(false)} />
      </section>
    );
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        {!controlled && (
          <Dialog.Trigger asChild>
            {trigger ?? (
              <button className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-4 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(239,108,59,.25)] transition hover:-translate-y-0.5 hover:bg-[#db5729]">
                <Plus size={17} />
                {t("New booking")}
              </button>
            )}
          </Dialog.Trigger>
        )}
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] border border-white/40 bg-white shadow-2xl outline-none">
            <div className="flex items-start justify-between bg-gradient-to-r from-[#0d4d42] to-[#17675a] px-6 py-5 text-white">
              <div>
                <Dialog.Title className="text-xl font-black tracking-tight">
                  {editing ? t("Edit booking") : t("New booking")}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-emerald-100/80">
                  {editing
                    ? t("Change the details of {booking}.", { booking: shipment?.shipment_number ?? t("this booking") })
                    : t("Fill the 6 boxes marked * and save. The bilty opens for printing.")}
                </Dialog.Description>
              </div>
              <Dialog.Close className="grid size-9 place-items-center rounded-xl bg-white/10 hover:bg-white/20">
                <X size={18} />
              </Dialog.Close>
            </div>
            <BookingForm shipmentId={shipment?.id} onSaved={saved} onCancel={() => setOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {biltyId && <DocumentDialog kind="bilty" id={biltyId} onClose={() => setBiltyId(null)} />}
    </>
  );
}

/** Mounted fresh each time the dialog opens, so the form always starts clean (or from the saved booking). */
function BookingForm({ shipmentId, onSaved, onCancel }: { shipmentId?: string; onSaved: (shipment: SavedShipment) => void; onCancel: () => void }) {
  const t = useT();
  const cityListId = useId();
  const [clients, setClients] = useState<Client[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [original, setOriginal] = useState<ShipmentDetail | null>(null);
  const [loading, setLoading] = useState(Boolean(shipmentId));
  const [saving, setSaving] = useState(false);
  const [showMore, setShowMore] = useState(false);

  useEffect(() => {
    let alive = true;
    crmApi
      .list<Client>("clients")
      .then((rows) => alive && setClients(rows))
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!shipmentId) return;
    let alive = true;
    api
      .get<ShipmentDetail>(`/api/shipments/${shipmentId}`)
      .then((detail) => {
        if (!alive) return;
        const next = toForm(detail);
        setOriginal(detail);
        setForm(next);
        setShowMore(Boolean(next.origin_address || next.destination_address || next.consignee_name || next.consignee_phone || next.packages || next.notes || next.pickup_at || (next.payment_mode && next.payment_mode !== "on_account")));
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : tr("Could not load this booking")))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [shipmentId]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((old) => ({ ...old, [key]: value }));

  const clientOptions = clients.map((client) => ({ value: client.id, label: client.name }));
  if (original && !clients.some((client) => client.id === original.client_id)) {
    clientOptions.unshift({ value: original.client_id, label: original.client_name ?? t("Current customer") });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.client_id) return void toast.error(t("Please select the customer"));
    const payload: Record<string, unknown> = {
      client_id: form.client_id,
      origin_city: normalizeCity(form.origin_city),
      destination_city: normalizeCity(form.destination_city),
      cargo_description: form.cargo_description.trim(),
      cargo_weight_tons: Number(form.cargo_weight_tons),
      freight_amount: Number(form.freight_amount),
      eta: fromDateInput(form.eta, true),
      pickup_at: fromDateInput(form.pickup_at, false),
      origin_address: form.origin_address.trim() || null,
      destination_address: form.destination_address.trim() || null,
      consignee_name: form.consignee_name.trim() || null,
      consignee_phone: form.consignee_phone.trim() || null,
      packages: form.packages ? Number(form.packages) : null,
      payment_mode: form.payment_mode || "on_account",
      notes: form.notes.trim() || null,
    };
    // Only send the customer when it changed, so an old (inactive) customer does not block other edits.
    if (original && original.client_id === form.client_id) delete payload.client_id;
    setSaving(true);
    try {
      if (shipmentId) {
        const record = await api.patch<SavedShipment>(`/api/shipments/${shipmentId}`, payload);
        toast.success(t("Booking updated"), { description: record.shipment_number });
        onSaved(record);
      } else {
        const record = await api.post<SavedShipment>("/api/shipments", payload);
        toast.success(t("Booking saved"), { description: t("Bilty {bilty} is ready to print. Shipment is waiting for a truck.", { bilty: record.consignment_number }) });
        onSaved(record);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not save booking"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-6"><SectionLoader message={t("Loading booking")} /></div>;

  return (
    <form onSubmit={submit} className="grid gap-4 p-6 sm:grid-cols-2">
      <datalist id={cityListId}>
        {PAKISTAN_CITIES.map((city) => <option key={city} value={city} />)}
      </datalist>
      <CustomSelect
        required
        label={t("Customer")}
        placeholder={t("Select the customer who is booking")}
        containerClassName="sm:col-span-2"
        value={form.client_id}
        onValueChange={(value) => set("client_id", value)}
        options={clientOptions}
      />
      <FloatingInput
        required
        minLength={2}
        list={cityListId}
        autoComplete="off"
        label={t("From city")}
        placeholder={t("Type or pick, e.g. Karachi")}
        value={form.origin_city}
        onChange={(e) => set("origin_city", e.target.value)}
        onBlur={(e) => set("origin_city", normalizeCity(e.target.value))}
      />
      <FloatingInput
        required
        minLength={2}
        list={cityListId}
        autoComplete="off"
        label={t("To city")}
        placeholder={t("Type or pick, e.g. Lahore")}
        value={form.destination_city}
        onChange={(e) => set("destination_city", e.target.value)}
        onBlur={(e) => set("destination_city", normalizeCity(e.target.value))}
      />
      <FloatingInput
        required
        minLength={2}
        label={t("Goods")}
        placeholder={t("e.g. Textile rolls, 400 cartons")}
        containerClassName="sm:col-span-2"
        value={form.cargo_description}
        onChange={(e) => set("cargo_description", e.target.value)}
      />
      <FloatingInput
        required
        min="0.1"
        step="0.1"
        type="number"
        label={t("Weight (tons)")}
        placeholder={t("e.g. 18.5")}
        value={form.cargo_weight_tons}
        onChange={(e) => set("cargo_weight_tons", e.target.value)}
      />
      <FloatingInput
        required
        min="0"
        type="number"
        label={t("Transport charges (PKR)")}
        placeholder={t("e.g. 185000")}
        value={form.freight_amount}
        onChange={(e) => set("freight_amount", e.target.value)}
      />
      <FloatingInput
        type="date"
        label={t("Expected delivery date")}
        hint={t("Optional. Needed for the on-time % on the dashboard.")}
        containerClassName="sm:col-span-2"
        value={form.eta}
        onChange={(e) => set("eta", e.target.value)}
      />

      <button
        type="button"
        onClick={() => setShowMore((v) => !v)}
        aria-expanded={showMore}
        className="flex items-center justify-between rounded-xl border border-[#dce8e3] bg-[#f7faf9] px-4 py-3 text-start text-sm font-extrabold text-[#0f5448] hover:bg-[#eef6f3] sm:col-span-2"
      >
        {t("More details (optional)")}
        <ChevronDown size={16} className={cn("transition-transform", showMore && "rotate-180")} />
      </button>
      {showMore && (
        <>
          <p className="text-[11px] font-black uppercase tracking-[.12em] text-[#ef6c3b] sm:col-span-2">{t("Printed on the bilty")}</p>
          <FloatingInput label={t("From address")} placeholder={t("e.g. Plot 12, SITE Area")} value={form.origin_address} onChange={(e) => set("origin_address", e.target.value)} />
          <FloatingInput label={t("To address")} placeholder={t("e.g. Sundar Industrial Estate")} value={form.destination_address} onChange={(e) => set("destination_address", e.target.value)} />
          <FloatingInput label={t("Receiver name")} placeholder={t("e.g. Al-Noor Traders")} value={form.consignee_name} onChange={(e) => set("consignee_name", e.target.value)} />
          <FloatingInput label={t("Receiver phone")} placeholder={t("e.g. 0300 1234567")} value={form.consignee_phone} onChange={(e) => set("consignee_phone", e.target.value)} />
          <FloatingInput type="number" min="0" label={t("Packages (nag)")} placeholder={t("e.g. 400")} value={form.packages} onChange={(e) => set("packages", e.target.value)} />
          <CustomSelect label={t("Who pays transport charges?")} placeholder={t("Credit (bill later) if empty")} value={form.payment_mode} onValueChange={(value) => set("payment_mode", value)} options={labelOptions("payment", ["to_pay", "paid", "on_account"]).map((option) => ({ ...option, label: t(option.label) }))} />
          <FloatingInput type="date" label={t("Pickup date")} value={form.pickup_at} onChange={(e) => set("pickup_at", e.target.value)} />
          <div className="hidden sm:block" />
          <FloatingTextarea label={t("Notes")} placeholder={t("Anything the office or driver should know")} containerClassName="sm:col-span-2" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </>
      )}

      <div className="mt-2 flex justify-end gap-2 border-t border-[#edf2ef] pt-5 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t(shipmentId ? "Cancel" : "Close")}
        </Button>
        <button
          disabled={saving}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-extrabold text-white hover:bg-[#0b4138] disabled:opacity-60"
        >
          {saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}
          {shipmentId ? t("Save changes") : t("Save & make bilty")}
        </button>
      </div>
    </form>
  );
}
