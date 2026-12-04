"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { CalendarDays, Check, ChevronDown, ClipboardCheck, MapPin, Package, Plus, RefreshCw, Truck, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/primitives";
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
      role="combobox" aria-autocomplete="list" aria-expanded={open} rightSlot={<ChevronDown size={16} className={cn("text-[#789088] transition", open && "rotate-180")} />}
      onFocus={() => { setOpen(true); setActive(0); }}
      onBlur={() => { setOpen(false); onChange(normalizeCity(value)); }}
      onChange={(event) => { onChange(event.target.value); setActive(0); setOpen(true); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
        if (event.key === "ArrowDown") { event.preventDefault(); setActive((index) => Math.min(suggestions.length - 1, index + 1)); }
        if (event.key === "ArrowUp") { event.preventDefault(); setActive((index) => Math.max(0, index - 1)); }
        if (event.key === "Enter" && open && suggestions[active]) { event.preventDefault(); pick(suggestions[active]); }
      }} />
    {open && suggestions.length > 0 && <div role="listbox" className="absolute inset-x-0 top-full z-40 mt-1 max-h-64 overflow-y-auto rounded-xl border border-[#dce8e3] bg-white p-1.5 shadow-[0_16px_36px_rgba(15,84,72,.18)]">
      {suggestions.map((city, index) => <button key={city} type="button" role="option" aria-selected={index === active}
        onMouseDown={(event) => event.preventDefault()} onClick={() => pick(city)}
        className={cn("flex w-full items-center rounded-lg px-3 py-2 text-start text-sm font-medium text-[#31584f] hover:bg-[#edf7f4]", index === active && "bg-[#edf7f4] text-[#0f5448]")}>{city}</button>)}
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
      <section className="mx-auto w-full max-w-[1480px]">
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
              <button className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white transition hover:bg-[#0b4239]">
                <Plus size={17} />
                {t("New booking")}
              </button>
            )}
          </Dialog.Trigger>
        )}
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] border border-white/40 bg-white shadow-2xl outline-none">
            <div className="flex items-start justify-between bg-[#0f5448] px-6 py-5 text-white">
              <div>
                <Dialog.Title className="text-xl font-bold tracking-tight">
                  {editing ? t("Edit booking") : t("New booking")}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-emerald-100/80">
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
  const detailsRef = useRef<HTMLDivElement>(null);
  const resourcesRef = useRef<HTMLElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);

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

  return (
    <form onSubmit={submit} className={cn("space-y-4", wide ? "bg-transparent" : "bg-[#f7faf9] p-4 sm:p-6")}>
      {wide && <nav aria-label={t("Booking sections")} className="relative grid grid-cols-3 gap-2 px-2 py-2 sm:px-8">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-[16.667%] top-6 h-px bg-[#bed5cc]" />
        {([
          { title: t("Shipment details"), target: detailsRef },
          { title: shipmentId ? t("More details (optional)") : t("Assign resources"), target: resourcesRef },
          { title: t("Review & save"), target: reviewRef },
        ] as const).map(({ title, target }, index) => <button key={title} type="button" onClick={() => { setActiveStep(index); target.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }}
          className={cn("relative z-10 flex min-w-0 flex-col items-center gap-1.5 rounded-xl px-1 py-0 text-center text-[11px] font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f5448]", activeStep === index ? "text-[#075747]" : "text-[#59756d] hover:text-[#075747]")}
          aria-current={activeStep === index ? "step" : undefined}>
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-full border text-xs shadow-sm", activeStep === index ? "border-[#075747] bg-[#075747] text-white" : "border-[#c6ddd4] bg-white text-[#31584f]")}>{index + 1}</span>
          <span>{title}</span>
        </button>)}
      </nav>}

      <div ref={detailsRef} className={cn("grid gap-4", wide && "xl:grid-cols-12")}>
        <section className={cn("rounded-[20px] border border-[#dbe9e4] bg-white p-5 shadow-[0_5px_18px_rgba(16,61,50,.035)]", wide && "xl:col-span-3")}>
          <h3 className="mb-6 flex items-center gap-2.5 text-sm font-extrabold text-[#112e28]"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f4ef] text-[#087055]"><UserRound size={17} /></span>{t("Customer information")}</h3>
          <CustomSelect required label={t("Customer")} placeholder={t("Select the customer who is booking")}
            value={form.client_id} onValueChange={(value) => set("client_id", value)} options={clientOptions} />
        </section>

        <section className={cn("rounded-[20px] border border-[#dbe9e4] bg-white p-5 shadow-[0_5px_18px_rgba(16,61,50,.035)]", wide && "xl:col-span-6")}>
          <h3 className="mb-6 flex items-center gap-2.5 text-sm font-extrabold text-[#112e28]"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f4ef] text-[#087055]"><MapPin size={17} /></span>{t("Route information")}</h3>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
            <CityInput label={t("From city")} placeholder={t("Type or pick, e.g. Karachi")} value={form.origin_city} onChange={(value) => set("origin_city", value)} />
            <button type="button" title={t("Swap cities")} aria-label={t("Swap cities")} onClick={() => setForm((old) => ({ ...old, origin_city: old.destination_city, destination_city: old.origin_city }))}
              className="hidden size-10 shrink-0 place-items-center rounded-full border border-[#c9e4da] bg-[#eaf7f2] text-[#075747] transition hover:bg-[#d8efe6] sm:mt-1 sm:grid"><RefreshCw size={15} /></button>
            <CityInput label={t("To city")} placeholder={t("Type or pick, e.g. Lahore")} value={form.destination_city} onChange={(value) => set("destination_city", value)} />
          </div>
          {(!shipmentId || original?.shipment_group_id) && <div className="mt-5 space-y-3 border-t border-[#edf2ef] pt-4">
            <div className="flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-wide text-[#5c7e74]">Delivery stations · {form.stations.length + 1} stops including final city</p><button type="button" onClick={() => set("stations", [...form.stations, { id: crypto.randomUUID(), city: "", address: "" }])} className="inline-flex items-center gap-1 text-xs font-bold text-[#0f5448]"><Plus size={14} /> Add station</button></div>
            {form.stations.map((stop, index) => <div key={stop.id} className="grid items-start gap-2 rounded-xl border border-[#dbe9e4] bg-[#f8fbfa] p-3 sm:grid-cols-[auto_1fr_1fr_auto]">
              <span className="pt-3 text-xs font-bold text-[#0f5448]">{index + 1}</span>
              <CityInput label="Station city" placeholder="e.g. Hyderabad" value={stop.city} onChange={(value) => set("stations", form.stations.map((row) => row.id === stop.id ? { ...row, city: value } : row))} />
              <FloatingInput label="Station address (optional)" value={stop.address} onChange={(event) => set("stations", form.stations.map((row) => row.id === stop.id ? { ...row, address: event.target.value } : row))} />
              <button type="button" aria-label="Remove station" onClick={() => { set("stations", form.stations.filter((row) => row.id !== stop.id)); set("items", form.items.map((item) => item.station_id === stop.id ? { ...item, station_id: "final" } : item)); }} className="grid size-10 place-items-center text-[#9b6a61]"><X size={16} /></button>
            </div>)}
          </div>}
        </section>

        <section className={cn("rounded-[20px] border border-[#dbe9e4] bg-white p-5 shadow-[0_5px_18px_rgba(16,61,50,.035)]", wide && "xl:col-span-3")}>
          <h3 className="mb-6 flex items-center gap-2.5 text-sm font-extrabold text-[#112e28]"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f4ef] text-[#087055]"><CalendarDays size={17} /></span>{t("Shipment schedule")}</h3>
          <div className="space-y-5">
            <FloatingInput type="date" label={t("Pickup date")} value={form.pickup_at} onChange={(e) => set("pickup_at", e.target.value)} />
            <FloatingInput type="date" label={t("Expected delivery date")} value={form.eta} onChange={(e) => set("eta", e.target.value)} />
          </div>
        </section>
      </div>

      <section className="rounded-[20px] border border-[#dbe9e4] bg-white p-5 shadow-[0_5px_18px_rgba(16,61,50,.035)]">
        <h3 className="mb-6 flex items-center gap-2.5 text-sm font-extrabold text-[#112e28]"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f4ef] text-[#087055]"><Package size={17} /></span>{t("Shipment details")}</h3>
        <div className={cn("grid gap-4 md:grid-cols-2", wide && "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]")}>
          <FloatingInput minLength={2} label={t("Goods")} placeholder={t("e.g. Textile rolls, 400 cartons")}
            value={form.cargo_description} onChange={(e) => set("cargo_description", e.target.value)} />
          <FloatingInput min="0" type="number" label={t("Transport charges (PKR)")} placeholder={t("e.g. 185000")}
            value={form.freight_amount} onChange={(e) => set("freight_amount", e.target.value)} />
          <div className={cn("flex h-12 items-center justify-between rounded-[10px] border border-[#d3e2dc] bg-[#f4faf7] px-3.5 text-sm text-[#55766d] md:col-span-2", wide && "xl:col-span-1")}>
            <span>Total cargo weight</span><strong className="text-[#0f5448]">{mass ? `${mass.toLocaleString(undefined, { maximumFractionDigits: 6 })} t` : "—"}</strong>
          </div>
        </div>
        {(!shipmentId || original?.shipment_group_id) && <div className="mt-5 rounded-xl border border-[#cddfd8] bg-[#f7fbf9] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-bold text-[#153d34]">Items & station weights</h4><p className="mt-0.5 text-xs text-[#68857c]">Give each item its destination and weight. One truck can carry items for several stations.</p></div><button type="button" onClick={() => set("items", [...form.items, { id: crypto.randomUUID(), description: "", station_id: "final", weight_tons: "", quantity: "", unit: "" }])} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#b8d1c8] bg-white px-3 text-xs font-bold text-[#0f5448]"><Plus size={14} /> Add item</button></div>
          {form.items.map((item, index) => <div key={item.id} className="mt-3 grid gap-3 rounded-xl border border-[#dce8e3] bg-white p-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,.8fr)_auto]">
            <FloatingInput label={`Item ${index + 1} description`} value={item.description} onChange={(event) => itemChange(item.id, { description: event.target.value })} />
            <CustomSelect label="Deliver at" value={item.station_id} onValueChange={(value) => itemChange(item.id, { station_id: value })} options={[...form.stations.map((stop, n) => ({ value: stop.id, label: `${n + 1}. ${stop.city || "New station"}` })), { value: "final", label: `Final · ${form.destination_city || "destination"}` }]} />
            <FloatingInput type="number" min="0.000001" step="any" label="Weight (ton)" value={item.weight_tons} readOnly={item.unit === "kg" || item.unit === "ton"} onChange={(event) => itemChange(item.id, { weight_tons: event.target.value })} />
            <FloatingInput type="number" min="0" step="any" label="Quantity" value={item.quantity} onChange={(event) => itemChange(item.id, { quantity: event.target.value })} />
            <CustomSelect label="Unit" value={item.unit} onValueChange={(value) => itemChange(item.id, { unit: value })} options={cargoUnits.map((unit) => ({ value: unit, label: unitLabels[unit] }))} />
            <button type="button" aria-label="Remove item" onClick={() => set("items", form.items.filter((row) => row.id !== item.id))} className="grid size-10 place-items-center self-center text-[#9b6a61]"><X size={16} /></button>
          </div>)}
          {!!form.items.length && <p className="mt-3 text-right text-xs font-bold text-[#0f5448]">Total: {mass.toLocaleString("en-PK", { maximumFractionDigits: 6 })} t</p>}
        </div>}
        {!form.items.length && <div className="mt-5 rounded-xl border border-dashed border-[#bed9cf] bg-[#fbfdfc] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#b8d1c8] bg-[#f4faf7] px-4 text-sm font-semibold text-[#0f5448] transition-colors hover:bg-[#e7f3ee]" aria-label={t("Select quantity units")}>
                  <Plus size={15} />{t("Quantity units")}<ChevronDown size={15} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="start" sideOffset={6} className="z-[70] min-w-48 rounded-xl border border-[#dce8e3] bg-white p-1.5 shadow-xl">
                  {cargoUnits.map((unit) => <DropdownMenu.CheckboxItem key={unit} checked={form.cargo_quantities.some((row) => row.unit === unit)}
                    onCheckedChange={() => toggleUnit(unit)} onSelect={(event) => event.preventDefault()}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-[#153d34] outline-none data-[highlighted]:bg-[#edf7f3]">
                    {t(unitLabels[unit])}<DropdownMenu.ItemIndicator><Check size={15} /></DropdownMenu.ItemIndicator>
                  </DropdownMenu.CheckboxItem>)}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <span className="text-xs text-[#68857c]">{t("Select one or more units for the cargo.")}</span>
          </div>
          {form.cargo_quantities.length > 0 && !form.items.length && <div className={cn("mt-5 grid gap-4 sm:grid-cols-2", wide && "xl:grid-cols-4")}>
            {form.cargo_quantities.map((row) => <FloatingInput key={row.unit} type="number" min="0.001" max="1000000" step="any"
              label={t(unitLabels[row.unit])} placeholder={t("Enter quantity")} value={row.quantity}
              onChange={(event) => set("cargo_quantities", form.cargo_quantities.map((item) => item.unit === row.unit ? { ...item, quantity: event.target.value } : item))} />)}
          </div>}
        </div>}
      </section>
      {!shipmentId && (
        <section ref={resourcesRef} className="rounded-[20px] border border-[#dbe9e4] bg-white p-5 shadow-[0_5px_18px_rgba(16,61,50,.035)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2.5 text-sm font-extrabold text-[#112e28]"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f4ef] text-[#087055]"><Truck size={17} /></span>{t("Assign resources")}</h3>
            <label className="flex cursor-pointer items-center gap-3 text-xs font-semibold text-[#43685d]">
              <span>{t("Assign truck and driver now")}</span>
              <input type="checkbox" role="switch" checked={assignNow} onChange={(event) => setAssignNow(event.target.checked)} className="size-5 accent-[#0f5448]" />
            </label>
          </div>
          {assignNow && <div className="mt-5 space-y-3">
            <p className="text-xs text-[#68857c]">Select a truck to suggest a load within its capacity. Each truck gets a separate bilty; cargo left over stays available.</p>
            {allocations.map((allocation, index) => {
              const truck = assignmentOptions?.trucks.find((candidate) => candidate.id === allocation.vehicle_id);
              const used = Number(allocation.weight_tons || 0);
              const capacity = Number(truck?.capacity_tons || 0);
              const over = Boolean(truck && used > capacity + 0.000001);
              const visibleStations = stationGroups.filter((station) => allStationsByTruck[allocation.id] || (extraStationsByTruck[allocation.id] ?? []).includes(station.id) || station.items.some((item) => Number(allocation.item_weights[item.id] || 0) > 0));
              const selectedCount = stationGroups.filter((station) => station.items.some((item) => Number(allocation.item_weights[item.id] || 0) > 0)).length;
              return <div key={allocation.id} className="overflow-hidden rounded-2xl border border-[#d7e7e0] bg-white shadow-[0_5px_16px_rgba(16,61,50,.04)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4eee9] bg-[#f5faf8] px-4 py-3">
                  <div className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-lg bg-[#dff1e9] text-[#0f5448]"><Truck size={15} /></span><strong className="text-sm text-[#153d34]">Truck {index + 1}</strong>{truck && <span className="text-xs text-[#68857c]">{truck.registration_number}</span>}</div>
                  <div className="flex items-center gap-2"><span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", over ? "bg-amber-100 text-amber-800" : "bg-[#e2f4eb] text-[#0f5448]")}>{formatTons(used)}{truck ? ` / ${formatTons(capacity)}` : ""} t</span><button type="button" aria-label="Remove truck" onClick={() => setAllocations((rows) => rows.filter((row) => row.id !== allocation.id))} className="grid size-8 place-items-center rounded-lg text-[#9b6a61] hover:bg-rose-50"><X size={16} /></button></div>
                </div>
                <div className="p-4">
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_180px]">
                    <CustomSelect required label={t("Free truck")} value={allocation.vehicle_id} onValueChange={(value) => selectTruck(allocation.id, value)} placeholder={t("Select a truck")} options={(assignmentOptions?.trucks ?? []).map((candidate) => ({ value: candidate.id, label: `${candidate.registration_number} · ${Number(candidate.capacity_tons)} t`, disabled: allocations.some((row) => row.id !== allocation.id && row.vehicle_id === candidate.id) }))} />
                    <CustomSelect required label={t("Free driver")} value={allocation.driver_id} onValueChange={(value) => setAllocations((rows) => rows.map((row) => row.id === allocation.id ? { ...row, driver_id: value } : row))} placeholder={t("Select a driver")} options={(assignmentOptions?.drivers ?? []).map((driver) => ({ value: driver.id, label: `${driver.name} · ${driver.employee_code}`, disabled: allocations.some((row) => row.id !== allocation.id && row.driver_id === driver.id) }))} />
                    <FloatingInput required type="number" min="0.000001" step="any" label="Load (ton)" value={allocation.weight_tons} readOnly={!!form.items.length} onChange={(event) => setAllocations((rows) => rows.map((row) => row.id === allocation.id ? { ...row, weight_tons: event.target.value } : row))} />
                  </div>
                  {over && <p role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">This load is {formatTons(used - capacity)} t over capacity. Saving will require your confirmation.</p>}
                  {!!form.items.length && <div className="mt-4 border-t border-[#e4eee9] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-[#31584f]">Stations on this truck</span><span className="rounded-full bg-[#eaf4f0] px-2 py-0.5 text-[11px] font-bold text-[#0f5448]">{selectedCount} / {stationGroups.length}</span></div>
                      <div className="flex flex-wrap items-center gap-2">{truck && <button type="button" onClick={() => selectTruck(allocation.id, truck.id)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#0f5448] hover:bg-[#edf7f3]" title="Recalculate from cargo not assigned to other trucks"><RefreshCw size={13} /> Auto-fill</button>}<div className="flex items-center gap-1 rounded-lg bg-[#f0f6f3] p-1 text-xs font-semibold"><button type="button" onClick={() => setAllStationsByTruck((old) => ({ ...old, [allocation.id]: false }))} className={cn("rounded-md px-2.5 py-1.5", !allStationsByTruck[allocation.id] && "bg-white text-[#0f5448] shadow-sm")}>Selected</button><button type="button" onClick={() => setAllStationsByTruck((old) => ({ ...old, [allocation.id]: true }))} className={cn("rounded-md px-2.5 py-1.5", allStationsByTruck[allocation.id] && "bg-white text-[#0f5448] shadow-sm")}>All stations</button></div></div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">{stationGroups.filter((station) => allStationsByTruck[allocation.id] || (extraStationsByTruck[allocation.id] ?? []).includes(station.id) || station.items.some((item) => Number(allocation.item_weights[item.id] || 0) > 0)).map((station) => {
                      const assigned = station.items.reduce((sum, item) => sum + Number(allocation.item_weights[item.id] || 0), 0);
                      const total = station.items.reduce((sum, item) => sum + Number(item.weight_tons || 0), 0);
                      return <span key={station.id} className={cn("rounded-lg border px-2.5 py-1.5 text-xs font-semibold", assigned ? "border-[#acd4c5] bg-[#e8f5ef] text-[#0f5448]" : "border-[#dce9e3] bg-white text-[#668178]")}>{station.city} <span className="ms-1 font-bold">{formatTons(assigned)} / {formatTons(total)} t</span></span>;
                    })}{!allStationsByTruck[allocation.id] && stationGroups.some((station) => !visibleStations.includes(station)) && <DropdownMenu.Root><DropdownMenu.Trigger asChild><button type="button" className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#b8d1c8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0f5448]"><Plus size={13} /> Station</button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content align="start" sideOffset={6} className="z-[70] min-w-44 rounded-xl border border-[#dce8e3] bg-white p-1 shadow-xl">{stationGroups.filter((station) => !visibleStations.includes(station)).map((station) => <DropdownMenu.Item key={station.id} onSelect={() => setExtraStationsByTruck((old) => ({ ...old, [allocation.id]: [...new Set([...(old[allocation.id] ?? []), station.id])] }))} className="cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold text-[#31584f] outline-none data-[highlighted]:bg-[#edf7f3]">{station.city}</DropdownMenu.Item>)}</DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>}</div>
                    {visibleStations.length ? <div className="mt-3 grid gap-2 lg:grid-cols-2">{visibleStations.map((station) => {
                      const assigned = station.items.reduce((sum, item) => sum + Number(allocation.item_weights[item.id] || 0), 0);
                      const total = station.items.reduce((sum, item) => sum + Number(item.weight_tons || 0), 0);
                      return <div key={station.id} className="rounded-xl border border-[#dce9e3] bg-[#fbfdfc] p-3"><div className="mb-3 flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-xs font-bold text-[#153d34]"><MapPin size={14} />{station.city}</span><span className="text-[11px] font-bold text-[#55766d]">{formatTons(assigned)} / {formatTons(total)} t</span></div><div className="space-y-2">{station.items.map((item) => <div key={item.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(105px,145px)] items-center gap-2"><div className="min-w-0"><p className="truncate text-xs font-semibold text-[#31584f]" title={item.description}>{item.description || "Item"}</p><p className="text-[11px] text-[#8aa198]">{formatTons(Number(item.weight_tons || 0))} t total</p></div><FloatingInput type="number" min="0" max={item.weight_tons} step="any" label="On truck (t)" value={allocation.item_weights[item.id] ?? ""} onChange={(event) => { const value = event.target.value; setExtraStationsByTruck((old) => ({ ...old, [allocation.id]: [...new Set([...(old[allocation.id] ?? []), station.id])] })); setAllocations((rows) => rows.map((row) => { if (row.id !== allocation.id) return row; const item_weights = { ...row.item_weights, [item.id]: value }; return { ...row, item_weights, weight_tons: String(Object.values(item_weights).reduce((sum, part) => sum + Number(part || 0), 0)) }; })); }} /></div>)}</div></div>;
                    })}</div> : <p className="mt-3 rounded-lg border border-dashed border-[#cddfd8] px-3 py-3 text-xs text-[#68857c]">Choose a truck to suggest stations, or select a station above to assign its cargo manually.</p>}
                  </div>}
                </div>
              </div>;
            })}
            <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={() => setAllocations((rows) => [...rows, { id: crypto.randomUUID(), vehicle_id: "", driver_id: "", weight_tons: "", item_weights: {} }])} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#b8d1c8] bg-white px-3 text-xs font-bold text-[#0f5448]"><Plus size={14} /> Add truck</button><p className="text-xs font-bold text-[#31584f]">Unassigned: {Math.max(0, mass - allocations.reduce((sum, row) => sum + Number(row.weight_tons || 0), 0)).toLocaleString("en-PK", { maximumFractionDigits: 6 })} t</p></div>
            {!assignmentOptions && <p className="text-xs text-[#789088]">{t("Loading free trucks and drivers…")}</p>}
          </div>}
        </section>
      )}

      <section ref={shipmentId ? resourcesRef : undefined} className="overflow-hidden rounded-[20px] border border-[#dbe9e4] bg-white shadow-[0_5px_18px_rgba(16,61,50,.035)]">
        <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}
          className="flex w-full items-center justify-between px-5 py-4 text-start text-sm font-extrabold text-[#112e28] transition hover:bg-[#f5faf8]">
          <span className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-[#e7f4ef] text-[#087055]"><ClipboardCheck size={17} /></span>{t("More details (optional)")}</span>
          <ChevronDown size={16} className={cn("text-[#6f8a82] transition-transform", showMore && "rotate-180")} />
        </button>
        {showMore && <div className={cn("grid gap-4 border-t border-[#e6efeb] p-5 sm:grid-cols-2", wide && "xl:grid-cols-4")}>
          <p className={cn("text-[11px] font-semibold uppercase tracking-[.12em] text-[#5f7e75] sm:col-span-2", wide && "xl:col-span-4")}>{t("Printed on the bilty")}</p>
          <FloatingInput label={t("From address")} placeholder={t("e.g. Plot 12, SITE Area")} value={form.origin_address} onChange={(e) => set("origin_address", e.target.value)} />
          <FloatingInput label={t("To address")} placeholder={t("e.g. Sundar Industrial Estate")} value={form.destination_address} onChange={(e) => set("destination_address", e.target.value)} />
          <FloatingInput label={t("Receiver name")} placeholder={t("e.g. Al-Noor Traders")} value={form.consignee_name} onChange={(e) => set("consignee_name", e.target.value)} />
          <FloatingInput label={t("Receiver phone")} placeholder={t("e.g. 0300 1234567")} value={form.consignee_phone} onChange={(e) => set("consignee_phone", e.target.value)} />
          <FloatingInput type="number" min="0" label={t("Packages (nag)")} placeholder={t("e.g. 400")} value={form.packages} onChange={(e) => set("packages", e.target.value)} />
          <CustomSelect label={t("Who pays transport charges?")} placeholder={t("Credit (bill later) if empty")} value={form.payment_mode} onValueChange={(value) => set("payment_mode", value)} options={labelOptions("payment", ["to_pay", "paid", "on_account"]).map((option) => ({ ...option, label: t(option.label) }))} />
          <FloatingTextarea label={t("Notes")} placeholder={t("Anything the office or driver should know")} containerClassName={cn("sm:col-span-2", wide && "xl:col-span-4")} rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>}
      </section>

      <div ref={reviewRef} className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#cfe6dc] bg-[linear-gradient(110deg,#e7f6f0,#f9fdfb)] p-4 sm:p-5">
        <div className="flex items-center gap-3 text-[#0f5448]"><span className="grid size-10 place-items-center rounded-xl bg-white/85"><Check size={20} /></span><div><p className="text-sm font-extrabold">{t("Ready to save")}</p><p className="text-xs text-[#63857a]">{t("Only customer and route are required.")}</p>{!shipmentId && <p className={cn("mt-0.5 text-[11px]", draftAvailable ? "text-[#63857a]" : "text-rose-600")}>{!draftAvailable ? "Draft storage unavailable in this browser" : restoredDraftKey === draftKey ? "Draft saved in this tab as you type" : "Preparing draft…"}</p>}</div></div>
        <div className="flex items-center gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t(shipmentId ? "Cancel" : "Close")}
        </Button>
        <button
          disabled={saving}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-semibold text-white hover:bg-[#0b4138] disabled:opacity-60"
        >
          {saving ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}
          {shipmentId ? t("Save changes") : t("Save & make bilty")}
        </button>
        </div>
      </div>
    </form>
  );
}
