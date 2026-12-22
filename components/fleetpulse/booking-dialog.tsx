"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ArrowLeftRight, Check, ChevronDown, MapPin, Package, Plus, RefreshCw, Truck, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { CustomSelect } from "@/components/ui/custom-select";
import { SectionLoader } from "@/components/ui/app-loader";
import { DocumentDialog } from "@/components/print/document-dialog";
import { labelOptions } from "@/lib/labels";
import { normalizeCity, PAKISTAN_CITIES } from "@/lib/cities";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { tr } from "@/lib/i18n";
import { cargoUnits, weightInTons, type CargoUnit } from "@/lib/cargo-quantities";
import { suggestCargoForTruck } from "@/lib/shipment-allocation";
import { confirmToast } from "@/lib/confirm-toast";

type Client = { id: string; name: string; code: string };
function CityInput({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const suggestions = PAKISTAN_CITIES.filter((city) => city.toLowerCase().includes(value.trim().toLowerCase())).slice(0, 8);
  const pick = (city: string) => { onChange(city); setOpen(false); };
  return <div className="relative min-w-0">
    <FloatingInput required minLength={2} autoComplete="off" label={label} placeholder={placeholder} value={value}
      role="combobox" aria-autocomplete="list" aria-expanded={open} rightSlot={<ChevronDown size={16} className={cn("text-(--fp-tx-789088) transition", open && "rotate-180")} />}
      onFocus={() => { setOpen(true); setActive(0); }}
      onBlur={() => { setOpen(false); onChange(normalizeCity(value)); }}
      onChange={(event) => { onChange(event.target.value); setActive(0); setOpen(true); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
        if (event.key === "ArrowDown") { event.preventDefault(); setActive((index) => Math.min(suggestions.length - 1, index + 1)); }
        if (event.key === "ArrowUp") { event.preventDefault(); setActive((index) => Math.max(0, index - 1)); }
        if (event.key === "Enter" && open && suggestions[active]) { event.preventDefault(); pick(suggestions[active]); }
      }} />
    {open && suggestions.length > 0 && <div role="listbox" className="absolute inset-x-0 top-full z-40 mt-1 max-h-64 overflow-y-auto rounded-xl border border-(--fp-ln-dce8e3) bg-surface p-1.5 shadow-[0_16px_36px_rgba(15,84,72,.18)]">
      {suggestions.map((city, index) => <button key={city} type="button" role="option" aria-selected={index === active}
        onMouseDown={(event) => event.preventDefault()} onClick={() => pick(city)}
        className={cn("flex w-full items-center rounded-lg px-3 py-2 text-start text-sm font-medium text-(--fp-tx-31584f) hover:bg-(--fp-bg-edf7f4)", index === active && "bg-(--fp-bg-edf7f4) text-(--fp-tx-0f5448)")}>{city}</button>)}
    </div>}
  </div>;
}
type AssignmentOptions = {
  trucks: { id: string; registration_number: string; capacity_tons: number | string }[];
  drivers: { id: string; name: string; employee_code: string }[];
};
const unitLabels: Record<CargoUnit, string> = {
  ton: "Ton", kg: "KG", bell: "Bell", ltr: "Ltr",
  nag: "Nag", carton: "Carton", bag: "Bag", pallet: "Pallet",
};

/** The shipment row returned by POST /api/shipments and PATCH /api/shipments/[id]. */
export type SavedShipment = {
  id: string;
  shipment_number: string;
  consignment_number: string;
  status: string;
  [key: string]: unknown;
};

type ShipmentDetail = SavedShipment & {
  shipment_group_id?: string | null;
  group_items?: { id: string; description: string; station_id: string; weight_tons: number; quantity?: number; unit?: string }[];
  route_stops?: { id: string; city: string; address?: string }[];
  client_id: string;
  client_name?: string;
  origin_city: string;
  origin_address: string | null;
  destination_city: string;
  destination_address: string | null;
  cargo_description: string;
  cargo_weight_tons: number | string;
  cargo_quantities?: { unit: CargoUnit; quantity: number }[];
  freight_amount: number | string;
  pickup_at: string | null;
  eta: string | null;
  notes: string | null;
  consignee_name: string | null;
  consignee_phone: string | null;
  packages: number | null;
  payment_mode: string | null;
  registration_number?: string | null;
  driver_name?: string | null;
};

type Form = {
  client_id: string;
  origin_city: string;
  destination_city: string;
  cargo_description: string;
  cargo_quantities: { unit: CargoUnit; quantity: string }[];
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
  stations: { id: string; city: string; address: string }[];
  items: { id: string; description: string; station_id: string; weight_tons: string; quantity: string; unit: string }[];
};

const emptyForm: Form = {
  client_id: "",
  origin_city: "",
  destination_city: "",
  cargo_description: "",
  cargo_quantities: [],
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
  stations: [],
  items: [],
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
    cargo_quantities: s.cargo_quantities?.length
      ? s.cargo_quantities.map(({ unit, quantity }) => ({ unit, quantity: String(quantity) }))
      : Number(s.cargo_weight_tons) > 0 ? [{ unit: "ton", quantity: String(Number(s.cargo_weight_tons)) }] : [],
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
    stations: s.shipment_group_id ? (s.route_stops ?? []).slice(0, -1).map((stop) => ({ id: stop.id, city: stop.city, address: stop.address ?? "" })) : [],
    items: s.shipment_group_id ? (s.group_items ?? []).map((item) => ({ id: item.id, description: item.description, station_id: item.station_id === s.route_stops?.at(-1)?.id ? "final" : item.station_id, weight_tons: String(item.weight_tons), quantity: item.quantity === undefined ? "" : String(item.quantity), unit: item.unit ?? "" })) : [],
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
      <section className="w-full">
        <BookingForm shipmentId={shipment?.id} wide onSaved={saved} onCancel={() => setOpen(false)} />
      </section>
    );
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        {!controlled && (
          <Dialog.Trigger asChild>
            {trigger ?? (
              <button className="inline-flex h-11 items-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white transition hover:bg-(--fp-bg-0b4239)">
                <Plus size={17} />
                {t("New booking")}
              </button>
            )}
          </Dialog.Trigger>
        )}
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-(--fp-bg-082d27)/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] border border-white/40 bg-surface shadow-2xl outline-none">
            <div className="flex items-start justify-between bg-(--fp-bg-0f5448) px-6 py-5 text-white">
              <div>
                <Dialog.Title className="text-xl font-bold tracking-tight">
                  {editing ? t("Edit booking") : t("New booking")}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-fixed-emerald-100/80">
                  {editing
                    ? t("Change the details of {booking}.", { booking: shipment?.shipment_number ?? t("this booking") })
                    : t("Select a customer and route to create the booking. Other details can be added later.")}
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
function BookingForm({ shipmentId, onSaved, onCancel, wide = false }: { shipmentId?: string; onSaved: (shipment: SavedShipment) => void; onCancel: () => void; wide?: boolean }) {
  const t = useT();
  const { user } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [original, setOriginal] = useState<ShipmentDetail | null>(null);
  const [loading, setLoading] = useState(Boolean(shipmentId));
  const [saving, setSaving] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [assignNow, setAssignNow] = useState(false);
  const [assignmentOptions, setAssignmentOptions] = useState<AssignmentOptions | null>(null);
  const [allocations, setAllocations] = useState<{ id: string; vehicle_id: string; driver_id: string; weight_tons: string; item_weights: Record<string, string> }[]>([]);
  const [allStationsByTruck, setAllStationsByTruck] = useState<Record<string, boolean>>({});
  const [extraStationsByTruck, setExtraStationsByTruck] = useState<Record<string, string[]>>({});
  const [restoredDraftKey, setRestoredDraftKey] = useState<string | null>(null);
  const [draftAvailable, setDraftAvailable] = useState(true);
  const [activeStep, setActiveStep] = useState(0);
  const savedRef = useRef(false);
  const draftKey = !shipmentId && user ? `fleetpulse:shipment-draft:v1:${user.organizationId}:${user.id}` : null;
  const draftJson = JSON.stringify({ version: 1, form, assignNow, allocations, showMore, activeStep });
  const latestDraftRef = useRef(draftJson);

  useEffect(() => { latestDraftRef.current = draftJson; }, [draftJson]);

  useEffect(() => {
    if (!draftKey) return;
    let raw: string | null;
    try {
      raw = window.sessionStorage.getItem(draftKey);
    } catch {
      setDraftAvailable(false);
      setRestoredDraftKey(draftKey);
      return;
    }
    if (raw) {
      try {
        const draft = JSON.parse(raw) as { version?: number; form?: Partial<Form>; assignNow?: boolean; allocations?: typeof allocations; showMore?: boolean; activeStep?: number };
        if (draft.version === 1 && draft.form && typeof draft.form.client_id === "string") {
          setForm({ ...emptyForm, ...draft.form,
            cargo_quantities: Array.isArray(draft.form.cargo_quantities) ? draft.form.cargo_quantities : [],
            stations: Array.isArray(draft.form.stations) ? draft.form.stations : [],
            items: Array.isArray(draft.form.items) ? draft.form.items : [],
          });
          setAssignNow(draft.assignNow === true);
          if (Array.isArray(draft.allocations)) setAllocations(draft.allocations.map((row) => ({ ...row, item_weights: row.item_weights && typeof row.item_weights === "object" ? row.item_weights : {} })));
          setShowMore(draft.showMore === true);
          if (typeof draft.activeStep === "number") setActiveStep(draft.activeStep);
        }
      } catch {
        try { window.sessionStorage.removeItem(draftKey); }
        catch { setDraftAvailable(false); }
      }
    }
    setRestoredDraftKey(draftKey);
  }, [draftKey]);

  useEffect(() => {
    if (!draftKey || restoredDraftKey !== draftKey || savedRef.current) return;
    try { window.sessionStorage.setItem(draftKey, draftJson); }
    catch { setDraftAvailable(false); }
  }, [draftKey, restoredDraftKey, draftJson]);

  useEffect(() => {
    if (!draftKey || restoredDraftKey !== draftKey) return;
    const flush = () => {
      if (savedRef.current) return;
      try { window.sessionStorage.setItem(draftKey, latestDraftRef.current); }
      catch { /* The status message already reports storage failures. */ }
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [draftKey, restoredDraftKey]);

  useEffect(() => {
    let alive = true;
    api
      .get<Client[]>("/api/shipments/customers")
      .then((rows) => alive && setClients(rows))
      .catch((error) => { if (alive) toast.error(error instanceof Error ? error.message : tr("Could not load customers")); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (shipmentId) return;
    let alive = true;
    api.get<AssignmentOptions>("/api/shipments/assignment-options")
      .then((options) => { if (alive) setAssignmentOptions(options); })
      .catch((error) => { if (alive) toast.error(error instanceof Error ? error.message : tr("Could not load free trucks and drivers")); });
    return () => { alive = false; };
  }, [shipmentId]);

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
  const toggleUnit = (unit: CargoUnit) => setForm((old) => ({
    ...old,
    cargo_quantities: old.cargo_quantities.some((row) => row.unit === unit)
      ? old.cargo_quantities.filter((row) => row.unit !== unit)
      : [...old.cargo_quantities, { unit, quantity: "" }],
  }));
  const quantityRows = form.cargo_quantities.filter((row) => row.quantity.trim() !== "")
    .map((row) => ({ unit: row.unit, quantity: Number(row.quantity) }));
  const itemMass = form.items.reduce((sum, row) => sum + (Number(row.weight_tons) || 0), 0);
  const mass = form.items.length ? itemMass : weightInTons(quantityRows);
  const stationGroups = [...form.stations.map((stop, index) => ({ id: stop.id, city: stop.city || `Station ${index + 1}`, items: form.items.filter((item) => item.station_id === stop.id) })), { id: "final", city: form.destination_city || "Final destination", items: form.items.filter((item) => item.station_id === "final") }].filter((station) => station.items.length);
  const formatTons = (value: number) => value.toLocaleString("en-PK", { maximumFractionDigits: 6 });
  const itemChange = (id: string, patch: Partial<Form["items"][number]>) => setForm((old) => ({ ...old, items: old.items.map((row) => {
    if (row.id !== id) return row;
    const next = { ...row, ...patch };
    if ((next.unit === "kg" || next.unit === "ton") && (patch.quantity !== undefined || patch.unit !== undefined)) {
      const quantity = Number(next.quantity);
      next.weight_tons = next.quantity !== "" && Number.isFinite(quantity) && quantity >= 0
        ? String(Math.round((next.unit === "kg" ? quantity / 1000 : quantity) * 1_000_000) / 1_000_000) : "";
    }
    return next;
  }) }));
  const selectTruck = (allocationId: string, vehicleId: string) => {
    setAllStationsByTruck((old) => ({ ...old, [allocationId]: false }));
    setExtraStationsByTruck((old) => ({ ...old, [allocationId]: [] }));
    setAllocations((rows) => rows.map((row) => {
      if (row.id !== allocationId) return row;
      const capacity = Number(assignmentOptions?.trucks.find((truck) => truck.id === vehicleId)?.capacity_tons ?? 0);
      if (form.items.length) {
        const item_weights = suggestCargoForTruck(
          stationGroups.flatMap((station) => station.items.map((item) => ({ id: item.id, weight_tons: Number(item.weight_tons) || 0 }))),
          rows.filter((other) => other.id !== row.id), capacity,
        );
        return { ...row, vehicle_id: vehicleId, item_weights, weight_tons: String(Object.values(item_weights).reduce((sum, value) => sum + Number(value), 0)) };
      }
      return { ...row, vehicle_id: vehicleId, weight_tons: String(Math.min(capacity, Math.max(0, mass - rows.filter((other) => other.id !== row.id).reduce((sum, other) => sum + Number(other.weight_tons || 0), 0)))) };
    }));
  };

  const clientOptions = clients.map((client) => ({ value: client.id, label: client.name }));
  if (original && !clients.some((client) => client.id === original.client_id)) {
    clientOptions.unshift({ value: original.client_id, label: original.client_name ?? t("Current customer") });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.client_id) return void toast.error(t("Please select the customer"));
    if (form.items.some((item) => !item.description.trim() || !item.weight_tons || Number(item.weight_tons) <= 0)) return void toast.error("Enter a description and positive weight for every item");
    if (form.stations.some((stop) => !stop.city.trim())) return void toast.error("Enter the city for every delivery station");
    if (assignNow && (!mass || !allocations.length || allocations.some((row) => !row.vehicle_id || !row.driver_id || !row.weight_tons || Number(row.weight_tons) <= 0))) return void toast.error("Choose each truck, driver and a positive cargo weight");
    if (assignNow && allocations.reduce((sum, row) => sum + Number(row.weight_tons), 0) > mass + 0.000001) return void toast.error("Allocated weight exceeds booking weight");
    if (assignNow && (new Set(allocations.map((row) => row.vehicle_id)).size !== allocations.length || new Set(allocations.map((row) => row.driver_id)).size !== allocations.length)) return void toast.error("A truck or driver is selected more than once");
    if (assignNow && form.items.some((item) => allocations.reduce((sum, row) => sum + Number(row.item_weights[item.id] || 0), 0) > Number(item.weight_tons) + 0.000001)) return void toast.error("An item's allocated weight exceeds its total weight");
    const overloaded = assignNow ? allocations.flatMap((row) => {
      const truck = assignmentOptions?.trucks.find((candidate) => candidate.id === row.vehicle_id);
      return truck && Number(row.weight_tons) > Number(truck.capacity_tons) + 0.000001
        ? [`${truck.registration_number}: ${formatTons(Number(row.weight_tons))} t / ${formatTons(Number(truck.capacity_tons))} t`]
        : [];
    }) : [];
    if (overloaded.length && !(await confirmToast("Truck capacity exceeded", {
      description: `${overloaded.join(" · ")}. This load is over capacity. Confirm only if you intend to create it anyway; the override will be recorded with your name and time.`,
      confirmLabel: "Create with override", cancelLabel: "Review load",
    }))) return;
    // Empty charges used to be saved silently as Rs 0, which then shows on bilties, trip summaries and invoices.
    if (!(Number(form.freight_amount) > 0) && !(await confirmToast(t("Transport charges are empty"), {
      description: t("The bilty, trip summary and invoice will show Rs 0. You can add the charges later from the load page. Save anyway?"),
      confirmLabel: t("Save with Rs 0"), cancelLabel: t("Add charges"),
    }))) return;
    const finalStationId = original?.route_stops?.at(-1)?.id ?? crypto.randomUUID();
    const payload: Record<string, unknown> = {
      client_id: form.client_id,
      origin_city: normalizeCity(form.origin_city),
      destination_city: normalizeCity(form.destination_city),
      cargo_description: form.cargo_description.trim(),
      cargo_quantities: form.items.length ? [] : quantityRows,
      cargo_weight_tons: mass,
      ...(!shipmentId || original?.shipment_group_id ? {
        route_stops: [...form.stations.map((stop) => ({ ...stop, city: normalizeCity(stop.city) })), { id: finalStationId, city: normalizeCity(form.destination_city), address: form.destination_address.trim() }],
        cargo_items: form.items.map((item) => ({ id: item.id, description: item.description.trim(), station_id: item.station_id === "final" ? finalStationId : item.station_id, weight_tons: Number(item.weight_tons), ...(item.quantity ? { quantity: Number(item.quantity) } : {}), ...(item.unit ? { unit: item.unit } : {}) })),
        ...(!shipmentId ? { confirm_over_capacity: overloaded.length > 0, allocations: assignNow ? allocations.map((row) => ({ vehicle_id: row.vehicle_id, driver_id: row.driver_id, weight_tons: Number(row.weight_tons), ...(form.items.length ? { item_weights: form.items.filter((item) => Number(row.item_weights[item.id] || 0) > 0).map((item) => ({ item_id: item.id, weight_tons: Number(row.item_weights[item.id]) })) } : {}) })) : [] } : {}),
      } : {}),
      freight_amount: form.freight_amount === "" ? 0 : Number(form.freight_amount),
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
        savedRef.current = true;
        if (draftKey) {
          try { window.sessionStorage.removeItem(draftKey); }
          catch { /* The booking is already saved on the server. */ }
        }
        toast.success(t("Booking saved"), { description: assignNow ? `${allocations.length} truck${allocations.length === 1 ? "" : "s"} assigned · ${Math.max(0, mass - allocations.reduce((sum, row) => sum + Number(row.weight_tons || 0), 0)).toLocaleString("en-PK", { maximumFractionDigits: 6 })} t awaiting allocation` : t("Bilty {bilty} is ready to print. Shipment is waiting for a truck.", { bilty: record.consignment_number }) });
        onSaved(record);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not save booking"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-6"><SectionLoader message={t("Loading booking")} /></div>;

  const allocated = allocations.reduce((sum, row) => sum + Number(row.weight_tons || 0), 0);
  const unassigned = Math.max(0, mass - allocated);
  const canEditCargo = !shipmentId || Boolean(original?.shipment_group_id);
  const clientName = clientOptions.find((c) => c.value === form.client_id)?.label;
  const charges = Number(form.freight_amount);
  const payments = labelOptions("payment", ["on_account", "to_pay", "paid"]).map((option) => ({ ...option, label: t(option.label) }));
  const missing = [!form.client_id && t("customer"), form.origin_city.trim().length < 2 && t("from city"), form.destination_city.trim().length < 2 && t("to city")].filter(Boolean) as string[];
  const routeCities = [form.origin_city || t("From"), ...form.stations.map((s, i) => s.city || t("Station {n}", { n: i + 1 })), form.destination_city || t("To")];

  return (
    <form onSubmit={submit} className={cn(wide ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]" : "space-y-4 bg-slate-50 p-4 sm:p-6")}>
      <div className="min-w-0 space-y-5">
        {/* 1. customer & route */}
        <FormBlock n={1} icon={MapPin} title={t("Customer & route")} hint={t("Who is booking and where the goods go.")}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <CustomSelect required label={t("Customer")} placeholder={t("Select the customer who is booking")} value={form.client_id} onValueChange={(value) => set("client_id", value)} options={clientOptions} />
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
              <CityInput label={t("From city")} placeholder={t("e.g. Karachi")} value={form.origin_city} onChange={(value) => set("origin_city", value)} />
              <button type="button" title={t("Swap cities")} aria-label={t("Swap cities")} onClick={() => setForm((old) => ({ ...old, origin_city: old.destination_city, destination_city: old.origin_city }))}
                className="mt-1 grid size-10 shrink-0 place-items-center rounded-full border border-slate-200 bg-surface text-slate-500 transition hover:border-slate-300 hover:text-slate-900"><ArrowLeftRight size={15} /></button>
              <CityInput label={t("To city")} placeholder={t("e.g. Lahore")} value={form.destination_city} onChange={(value) => set("destination_city", value)} />
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FloatingInput label={t("Pickup address")} placeholder={t("e.g. Plot 12, SITE Area")} value={form.origin_address} onChange={(e) => set("origin_address", e.target.value)} />
            <FloatingInput label={t("Delivery address")} placeholder={t("e.g. Sundar Industrial Estate")} value={form.destination_address} onChange={(e) => set("destination_address", e.target.value)} />
          </div>
          {canEditCargo && <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-600">{t("Stops on the way")} <span className="font-normal text-slate-400">· {t("{count} stops including the final city", { count: form.stations.length + 1 })}</span></p>
              <button type="button" onClick={() => set("stations", [...form.stations, { id: crypto.randomUUID(), city: "", address: "" }])} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-surface px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Plus size={13} />{t("Add stop")}</button>
            </div>
            {form.stations.length > 0 && <div className="mt-3 space-y-2">{form.stations.map((stop, index) => <div key={stop.id} className="grid items-start gap-2 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_36px]">
              <span className="mt-3 grid size-6 place-items-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-600">{index + 1}</span>
              <CityInput label={t("Stop city")} placeholder={t("e.g. Hyderabad")} value={stop.city} onChange={(value) => set("stations", form.stations.map((row) => row.id === stop.id ? { ...row, city: value } : row))} />
              <FloatingInput label={t("Stop address (optional)")} value={stop.address} onChange={(event) => set("stations", form.stations.map((row) => row.id === stop.id ? { ...row, address: event.target.value } : row))} />
              <button type="button" aria-label={t("Remove stop")} onClick={() => { set("stations", form.stations.filter((row) => row.id !== stop.id)); set("items", form.items.map((item) => item.station_id === stop.id ? { ...item, station_id: "final" } : item)); }} className="mt-1 grid size-10 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={16} /></button>
            </div>)}</div>}
          </div>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FloatingInput type="date" label={t("Pickup date")} value={form.pickup_at} onChange={(e) => set("pickup_at", e.target.value)} />
            <FloatingInput type="date" label={t("Expected delivery date")} value={form.eta} onChange={(e) => set("eta", e.target.value)} />
          </div>
        </FormBlock>

        {/* 2. cargo & charges */}
        <FormBlock n={2} icon={Package} title={t("Cargo & charges")} hint={t("What is sent, how much it weighs and what the customer pays.")}
          aside={<span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{mass ? `${formatTons(mass)} t` : t("No weight yet")}</span>}>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,.7fr)]">
            <FloatingInput minLength={2} label={t("Goods")} placeholder={t("e.g. Textile rolls, 400 cartons")} value={form.cargo_description} onChange={(e) => set("cargo_description", e.target.value)} />
            <FloatingInput min="0" type="number" label={t("Transport charges (PKR)")} placeholder={t("e.g. 185000")} value={form.freight_amount} onChange={(e) => set("freight_amount", e.target.value)} />
            <FloatingInput type="number" min="0" label={t("Packages (nag)")} placeholder={t("e.g. 400")} value={form.packages} onChange={(e) => set("packages", e.target.value)} />
          </div>
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-slate-600">{t("Who pays the transport charges?")}</p>
            <div role="radiogroup" aria-label={t("Who pays transport charges?")} className="grid gap-2 sm:grid-cols-3">
              {payments.map((option) => { const on = (form.payment_mode || "on_account") === option.value; return <button key={option.value} type="button" role="radio" aria-checked={on} onClick={() => set("payment_mode", option.value)}
                className={cn("flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-sm font-semibold transition", on ? "border-slate-900 bg-ink-900 text-white" : "border-slate-200 bg-surface text-slate-700 hover:border-slate-300")}>
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border-2", on ? "border-white" : "border-slate-300")}>{on && <span className="size-1.5 rounded-full bg-surface" />}</span>{option.label}
              </button>; })}
            </div>
          </div>

          {/* items per station, or simple quantities */}
          {canEditCargo && <div className="mt-5 rounded-xl border border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div><p className="text-sm font-semibold text-slate-900">{t("Items")}</p><p className="text-xs text-slate-500">{t("Optional. Add items when goods go to different stops or need their own weight.")}</p></div>
              <button type="button" onClick={() => set("items", [...form.items, { id: crypto.randomUUID(), description: "", station_id: "final", weight_tons: "", quantity: "", unit: "" }])} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Plus size={14} />{t("Add item")}</button>
            </div>
            {form.items.length > 0 && <div className="space-y-2 p-3">
              {form.items.map((item, index) => <div key={item.id} className="grid items-start gap-2 rounded-lg bg-slate-50 p-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,.9fr)_minmax(0,.8fr)_minmax(0,.9fr)_36px]">
                <FloatingInput labelBgClassName="bg-slate-50" label={t("Item {n}", { n: index + 1 })} placeholder={t("Description")} value={item.description} onChange={(event) => itemChange(item.id, { description: event.target.value })} />
                <CustomSelect labelBgClassName="bg-slate-50" label={t("Unload at")} value={item.station_id} onValueChange={(value) => itemChange(item.id, { station_id: value })} options={[...form.stations.map((stop, n) => ({ value: stop.id, label: `${n + 1}. ${stop.city || t("New stop")}` })), { value: "final", label: `${t("Final")} · ${form.destination_city || t("destination")}` }]} />
                <FloatingInput labelBgClassName="bg-slate-50" type="number" min="0.000001" step="any" label={t("Weight (t)")} value={item.weight_tons} readOnly={item.unit === "kg" || item.unit === "ton"} onChange={(event) => itemChange(item.id, { weight_tons: event.target.value })} />
                <FloatingInput labelBgClassName="bg-slate-50" type="number" min="0" step="any" label={t("Qty")} value={item.quantity} onChange={(event) => itemChange(item.id, { quantity: event.target.value })} />
                <CustomSelect labelBgClassName="bg-slate-50" label={t("Unit")} value={item.unit} onValueChange={(value) => itemChange(item.id, { unit: value })} options={cargoUnits.map((unit) => ({ value: unit, label: t(unitLabels[unit]) }))} />
                <button type="button" aria-label={t("Remove item")} onClick={() => set("items", form.items.filter((row) => row.id !== item.id))} className="mt-1 grid size-10 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={16} /></button>
              </div>)}
              <p className="px-1 text-end text-xs font-semibold text-slate-600">{t("Total")}: {formatTons(mass)} t</p>
            </div>}
          </div>}
          {!form.items.length && <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button type="button" className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" aria-label={t("Select quantity units")}><Plus size={14} />{t("Weight / quantity units")}<ChevronDown size={14} /></button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="start" sideOffset={6} className="z-[70] min-w-48 rounded-xl border border-slate-200 bg-surface p-1.5 shadow-xl">
                    {cargoUnits.map((unit) => <DropdownMenu.CheckboxItem key={unit} checked={form.cargo_quantities.some((row) => row.unit === unit)} onCheckedChange={() => toggleUnit(unit)} onSelect={(event) => event.preventDefault()}
                      className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-800 outline-none data-[highlighted]:bg-slate-100">{t(unitLabels[unit])}<DropdownMenu.ItemIndicator><Check size={15} /></DropdownMenu.ItemIndicator></DropdownMenu.CheckboxItem>)}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
              <span className="text-xs text-slate-500">{t("Pick ton, kg, bags, cartons… and enter the amount. The weight is worked out for you.")}</span>
            </div>
            {form.cargo_quantities.length > 0 && <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {form.cargo_quantities.map((row) => <FloatingInput key={row.unit} type="number" min="0.001" max="1000000" step="any" label={t(unitLabels[row.unit])} placeholder={t("Enter quantity")} value={row.quantity}
                onChange={(event) => set("cargo_quantities", form.cargo_quantities.map((q) => q.unit === row.unit ? { ...q, quantity: event.target.value } : q))} />)}
            </div>}
          </div>}
        </FormBlock>

        {/* 3. receiver */}
        <FormBlock n={3} icon={UserRound} title={t("Receiver & notes")} hint={t("Printed on the bilty and the driver trip sheet.")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <FloatingInput label={t("Receiver name")} placeholder={t("e.g. Al-Noor Traders")} value={form.consignee_name} onChange={(e) => set("consignee_name", e.target.value)} />
            <FloatingInput type="tel" label={t("Receiver phone")} placeholder={t("e.g. 0300 1234567")} value={form.consignee_phone} onChange={(e) => set("consignee_phone", e.target.value)} />
            <FloatingTextarea label={t("Notes")} placeholder={t("Anything the office or driver should know")} containerClassName="sm:col-span-2" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </FormBlock>

        {/* 4. trucks */}
        {!shipmentId ? <FormBlock n={4} icon={Truck} title={t("Assign truck")} hint={t("Optional. You can also assign a truck later from the booking.")}
          aside={<label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600"><span>{t("Assign now")}</span>
            <button type="button" role="switch" aria-checked={assignNow} onClick={() => setAssignNow((v) => !v)} className={cn("relative h-6 w-11 rounded-full transition", assignNow ? "bg-(--fp-bg-0f5448)" : "bg-slate-300")}><span className={cn("absolute top-0.5 size-5 rounded-full bg-surface shadow transition-all", assignNow ? "start-[22px]" : "start-0.5")} /></button></label>}>
          {!assignNow ? <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">{t("The booking will wait for a truck. Turn on “Assign now” to pick trucks and drivers here.")}</p>
          : <div className="space-y-3">
            <p className="text-xs text-slate-500">{t("Each truck gets its own bilty. Weight left over stays waiting for another truck.")}</p>
            {allocations.map((allocation, index) => {
              const truck = assignmentOptions?.trucks.find((candidate) => candidate.id === allocation.vehicle_id);
              const used = Number(allocation.weight_tons || 0);
              const capacity = Number(truck?.capacity_tons || 0);
              const over = Boolean(truck && used > capacity + 0.000001);
              const pct = capacity ? Math.min(100, Math.round((used / capacity) * 100)) : 0;
              const visibleStations = stationGroups.filter((station) => allStationsByTruck[allocation.id] || (extraStationsByTruck[allocation.id] ?? []).includes(station.id) || station.items.some((item) => Number(allocation.item_weights[item.id] || 0) > 0));
              return <div key={allocation.id} className="rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-2.5">
                  <span className="grid size-7 place-items-center rounded-lg bg-slate-100 text-slate-600"><Truck size={14} /></span>
                  <strong className="text-sm text-slate-900">{t("Truck {n}", { n: index + 1 })}</strong>{truck && <span className="font-mono text-xs text-slate-500">{truck.registration_number}</span>}
                  <span className="ms-auto flex items-center gap-2"><span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 sm:block"><span className={cn("block h-full rounded-full", over ? "bg-amber-500" : "bg-(--fp-bg-0f5448)")} style={{ width: `${pct}%` }} /></span><span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", over ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-700")}>{formatTons(used)}{truck ? ` / ${formatTons(capacity)}` : ""} t</span>
                    <button type="button" aria-label={t("Remove truck")} onClick={() => setAllocations((rows) => rows.filter((row) => row.id !== allocation.id))} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={15} /></button></span>
                </div>
                <div className="p-4">
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_160px]">
                    <CustomSelect required label={t("Free truck")} value={allocation.vehicle_id} onValueChange={(value) => selectTruck(allocation.id, value)} placeholder={t("Select a truck")} options={(assignmentOptions?.trucks ?? []).map((candidate) => ({ value: candidate.id, label: `${candidate.registration_number} · ${Number(candidate.capacity_tons)} t`, disabled: allocations.some((row) => row.id !== allocation.id && row.vehicle_id === candidate.id) }))} />
                    <CustomSelect required label={t("Free driver")} value={allocation.driver_id} onValueChange={(value) => setAllocations((rows) => rows.map((row) => row.id === allocation.id ? { ...row, driver_id: value } : row))} placeholder={t("Select a driver")} options={(assignmentOptions?.drivers ?? []).map((driver) => ({ value: driver.id, label: driver.name, description: driver.employee_code, disabled: allocations.some((row) => row.id !== allocation.id && row.driver_id === driver.id) }))} />
                    <FloatingInput required type="number" min="0.000001" step="any" label={t("Load (t)")} value={allocation.weight_tons} readOnly={!!form.items.length} onChange={(event) => setAllocations((rows) => rows.map((row) => row.id === allocation.id ? { ...row, weight_tons: event.target.value } : row))} />
                  </div>
                  {over && <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{t("{over} t over capacity. Saving will ask you to confirm.", { over: formatTons(used - capacity) })}</p>}
                  {!!form.items.length && <div className="mt-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">{t("Items on this truck")}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {truck && <button type="button" onClick={() => selectTruck(allocation.id, truck.id)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100" title={t("Fill from cargo not on other trucks")}><RefreshCw size={12} />{t("Auto-fill")}</button>}
                        <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold"><button type="button" onClick={() => setAllStationsByTruck((old) => ({ ...old, [allocation.id]: false }))} className={cn("rounded-md px-2 py-1", !allStationsByTruck[allocation.id] ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>{t("On truck")}</button><button type="button" onClick={() => setAllStationsByTruck((old) => ({ ...old, [allocation.id]: true }))} className={cn("rounded-md px-2 py-1", allStationsByTruck[allocation.id] ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>{t("All stops")}</button></div>
                        {!allStationsByTruck[allocation.id] && stationGroups.some((station) => !visibleStations.includes(station)) && <DropdownMenu.Root><DropdownMenu.Trigger asChild><button type="button" className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600"><Plus size={12} />{t("Stop")}</button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={6} className="z-[70] min-w-44 rounded-xl border border-slate-200 bg-surface p-1 shadow-xl">{stationGroups.filter((station) => !visibleStations.includes(station)).map((station) => <DropdownMenu.Item key={station.id} onSelect={() => setExtraStationsByTruck((old) => ({ ...old, [allocation.id]: [...new Set([...(old[allocation.id] ?? []), station.id])] }))} className="cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 outline-none data-[highlighted]:bg-slate-100">{station.city}</DropdownMenu.Item>)}</DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>}
                      </div>
                    </div>
                    {visibleStations.length ? <div className="mt-2 grid gap-2 lg:grid-cols-2">{visibleStations.map((station) => {
                      const assigned = station.items.reduce((sum, item) => sum + Number(allocation.item_weights[item.id] || 0), 0);
                      const total = station.items.reduce((sum, item) => sum + Number(item.weight_tons || 0), 0);
                      return <div key={station.id} className="rounded-lg bg-slate-50 p-3"><div className="mb-2 flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900"><MapPin size={13} className="text-orange-500" />{station.city}</span><span className="text-[11px] font-semibold text-slate-500">{formatTons(assigned)} / {formatTons(total)} t</span></div>
                        <div className="space-y-2">{station.items.map((item) => <div key={item.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_120px] items-center gap-2"><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-700" title={item.description}>{item.description || t("Item")}</p><p className="text-[11px] text-slate-400">{formatTons(Number(item.weight_tons || 0))} t</p></div>
                          <FloatingInput labelBgClassName="bg-slate-50" type="number" min="0" max={item.weight_tons} step="any" label={t("On truck (t)")} value={allocation.item_weights[item.id] ?? ""} onChange={(event) => { const value = event.target.value; setExtraStationsByTruck((old) => ({ ...old, [allocation.id]: [...new Set([...(old[allocation.id] ?? []), station.id])] })); setAllocations((rows) => rows.map((row) => { if (row.id !== allocation.id) return row; const item_weights = { ...row.item_weights, [item.id]: value }; return { ...row, item_weights, weight_tons: String(Object.values(item_weights).reduce((sum, part) => sum + Number(part || 0), 0)) }; })); }} /></div>)}</div></div>;
                    })}</div> : <p className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-2.5 text-xs text-slate-500">{t("Pick a truck to fill its items, or add a stop above.")}</p>}
                  </div>}
                </div>
              </div>;
            })}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" onClick={() => setAllocations((rows) => [...rows, { id: crypto.randomUUID(), vehicle_id: "", driver_id: "", weight_tons: "", item_weights: {} }])} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Plus size={14} />{allocations.length ? t("Add another truck") : t("Add truck")}</button>
              <p className={cn("text-xs font-semibold", unassigned > 0 && allocations.length ? "text-amber-700" : "text-slate-500")}>{t("Waiting for a truck: {weight} t", { weight: formatTons(unassigned) })}</p>
            </div>
            {!assignmentOptions && <p className="text-xs text-slate-500">{t("Loading free trucks and drivers…")}</p>}
          </div>}
        </FormBlock>
        : <FormBlock n={4} icon={Truck} title={t("Truck")} hint={t("Trucks are assigned from the booking page.")}>
          {original?.registration_number
            ? <p className="text-sm text-slate-600">{t("On truck")} <b className="font-mono text-slate-900">{original.registration_number}</b>{original.driver_name ? ` · ${original.driver_name}` : ""}. {t("Weight and stops cannot change once a truck is on it.")}</p>
            : <p className="text-sm text-slate-600">{t("No truck yet. Save, then use “Assign truck” on the booking.")}</p>}
        </FormBlock>}
      </div>

      {/* summary */}
      <aside className={cn("min-w-0", wide && "lg:sticky lg:top-24 lg:self-start")}>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_3px_rgba(15,23,42,.06)]">
          <div className="border-b border-slate-100 px-5 py-4">
            <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-slate-500">{shipmentId ? t("Booking") : t("New booking")}</p>
            <p className="mt-1 truncate text-lg font-bold text-slate-900">{clientName ?? <span className="text-slate-300">{t("Customer")}</span>}</p>
          </div>
          <div className="space-y-4 px-5 py-4">
            <ol className="relative space-y-2.5">
              {routeCities.map((city, i) => <li key={`${city}-${i}`} className="relative flex items-center gap-3">
                {i < routeCities.length - 1 && <span className="absolute start-[7px] top-4 h-[calc(100%+2px)] w-px border-s-2 border-dashed border-slate-200" />}
                <span className={cn("relative z-10 size-4 shrink-0 rounded-full border-[3px] bg-surface", i === 0 ? "border-indigo-600" : i === routeCities.length - 1 ? "border-orange-500" : "border-slate-300")} />
                <span className={cn("truncate text-sm font-semibold", (i === 0 ? form.origin_city : i === routeCities.length - 1 ? form.destination_city : form.stations[i - 1]?.city) ? "text-slate-900" : "text-slate-300")}>{city}</span>
              </li>)}
            </ol>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 text-sm">
              <div className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{t("Weight")}</dt><dd className="font-semibold text-slate-900">{mass ? `${formatTons(mass)} t` : "—"}</dd></div>
              <div className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{t("Charges")}</dt><dd className={cn("font-semibold", charges > 0 ? "text-slate-900" : "text-amber-600")}>{charges > 0 ? new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(charges) : t("Not set")}</dd></div>
              <div className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{t("Payment")}</dt><dd className="font-semibold text-slate-900">{payments.find((p) => p.value === (form.payment_mode || "on_account"))?.label}</dd></div>
              {(form.pickup_at || form.eta) && <div className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{t("Dates")}</dt><dd className="text-end font-semibold text-slate-900">{form.pickup_at || "—"} → {form.eta || "—"}</dd></div>}
              {!shipmentId && assignNow && <div className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{t("Trucks")}</dt><dd className="font-semibold text-slate-900">{allocations.filter((a) => a.vehicle_id).length} · {formatTons(allocated)} t</dd></div>}
            </dl>
            {missing.length > 0 ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{t("Still needed: {fields}", { fields: missing.join(", ") })}</p>
              : <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"><Check size={14} />{t("Ready to save")}</p>}
          </div>
          <div className="grid gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
            <button disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-60">
              {saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}{shipmentId ? t("Save changes") : t("Save & make bilty")}
            </button>
            <button type="button" onClick={onCancel} className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t(shipmentId ? "Cancel" : "Close")}</button>
            {!shipmentId && <p className={cn("text-center text-[11px]", draftAvailable ? "text-slate-400" : "text-rose-600")}>{!draftAvailable ? t("Draft storage unavailable in this browser") : restoredDraftKey === draftKey ? t("Draft saved in this tab as you type") : t("Preparing draft…")}</p>}
          </div>
        </div>
      </aside>
    </form>
  );
}

/** Numbered section of the booking form. */
function FormBlock({ n, icon: Icon, title, hint, aside, children }: { n: number; icon: typeof Truck; title: string; hint: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]">
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
      <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon size={17} /><span className="absolute -end-1 -top-1 grid size-4 place-items-center rounded-full bg-ink-900 text-[9px] font-bold text-white ring-2 ring-surface">{n}</span></span>
      <div className="min-w-0 flex-1"><h3 className="text-[15px] font-semibold text-slate-900">{title}</h3><p className="text-xs text-slate-500">{hint}</p></div>
      {aside}
    </div>
    <div className="p-5">{children}</div>
  </section>;
}
