"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, CalendarClock, ClipboardList, Plus, RefreshCw, Search, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { useT } from "@/components/i18n/language-provider";
import { CustomSelect } from "@/components/ui/custom-select";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { Badge, Button } from "@/components/ui/primitives";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  jobKinds, jobNumber, jobPriorities, jobStatuses, requestCategories, requestNumber,
  type ServiceVehicle, type WorkshopDetail, type WorkshopIndex, type WorkshopJob, type WorkshopRequest,
} from "@/lib/workshop";

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
const money = (value: number) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 2 }).format(value);
const label = (value: string) => value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
const tone = (status: string) => status === "completed" || status === "approved" ? "success"
  : status === "pending" ? "warning" : status === "rejected" ? "danger"
    : status === "in_progress" ? "info" : "neutral";
const panel = "rounded-2xl border border-[#dce8e3] bg-white shadow-sm";
const primary = "bg-[#0f5448] hover:bg-[#0b453b] focus-visible:ring-emerald-100";
const endpoint = "/api/workshop";

type Editor =
  | { kind: "create"; vehicle?: ServiceVehicle }
  | { kind: "edit" | "request" | "complete" | "cancel"; job: WorkshopJob }
  | { kind: "decide"; job: WorkshopJob; request: WorkshopRequest; decision: "approved" | "rejected" | "withdrawn" };

function useRead<T>(url: string | null, revision: number, delay = 0) {
  const [result, setResult] = useState<{ url: string; revision: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!url) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await api.get<T>(url);
        if (active) setResult({ url, revision, data });
      } catch (error) {
        if (active) setResult({ url, revision, error: error instanceof Error ? error.message : "Could not load workshop data" });
      }
    }, delay);
    return () => { active = false; clearTimeout(timer); };
  }, [url, revision, delay]);
  return result?.url === url && result?.revision === revision ? result : undefined;
}

export function WorkshopWorkspace() {
  const t = useT();
  const { user, can } = useAuth();
  const [tab, setTab] = useState<"jobs" | "service">("jobs");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const returnRow = useRef<HTMLButtonElement | null>(null);
  const params = new URLSearchParams({ q: query.trim(), filter });
  const indexUrl = `${endpoint}?${params}`;
  const index = useRead<WorkshopIndex>(indexUrl, revision, 180);
  const service = useRead<ServiceVehicle[]>(`${endpoint}?view=service`, revision);
  const detail = useRead<WorkshopDetail>(selected ? `${endpoint}?id=${selected}` : null, revision);
  const [extra, setExtra] = useState<{ base: WorkshopIndex; jobs: WorkshopJob[]; next: number | null }>();
  const loadingNext = useRef(false);
  const [paging, setPaging] = useState(false);
  const [pageFailed, setPageFailed] = useState(false);
  const base = index?.data;
  const append = extra && extra.base === base ? extra : undefined;
  const jobs = [...(base?.jobs ?? []), ...(append?.jobs ?? [])];
  const next = append ? append.next : base?.next;
  const serviceVehicles = service?.data ?? [];
  const due = serviceVehicles.filter((vehicle) => vehicle.due_in !== null && vehicle.due_in <= 30);
  const detailId = detail?.data?.job.id;

  useEffect(() => {
    if (detailId) detailHeading.current?.focus({ preventScroll: true });
  }, [detailId]);

  function openJob(id: string, trigger: HTMLButtonElement) {
    returnRow.current = trigger;
    setSelected(id);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function back() {
    setSelected(null);
    requestAnimationFrame(() => returnRow.current?.focus());
  }

  async function showMore() {
    if (!base || !next || loadingNext.current) return;
    loadingNext.current = true;
    setPaging(true);
    setPageFailed(false);
    try {
      const page = await api.get<WorkshopIndex>(`${indexUrl}&before=${next}`);
      setExtra({ base, jobs: [...(append?.jobs ?? []), ...page.jobs], next: page.next });
    } catch (error) {
      setPageFailed(true);
      toast.error(error instanceof Error ? error.message : t("Could not load workshop data"));
    } finally {
      loadingNext.current = false;
      setPaging(false);
    }
  }

  async function save(payload: Record<string, unknown>) {
    if (saving) return;
    setSaving(true);
    try {
      const { id } = await api.post<{ id: string }>(endpoint, payload);
      setEditor(null);
      setSelected(id);
      setRevision((value) => value + 1);
      if (payload.action === "create") window.scrollTo({ top: 0, behavior: "instant" });
      toast.success(t("Workshop record saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not save workshop record"));
    } finally {
      setSaving(false);
    }
  }

  const tiles = [
    { name: "Planned", count: base?.counts.planned, filter: "planned" },
    { name: "In progress", count: base?.counts.in_progress, filter: "in_progress" },
    { name: "Pending MRERs", count: base?.counts.review, filter: "review" },
    { name: "Completed", count: base?.counts.completed, filter: "completed" },
  ];

  return (
    <div className="space-y-4">
      <div className={cn(panel, "flex flex-wrap items-center justify-between gap-2 p-3")}>
        {selected ? (
          <Button type="button" variant="secondary" onClick={back}><ArrowLeft size={16} className="rtl:rotate-180" />{t("Back to workshop")}</Button>
        ) : (
          <div className="flex flex-wrap gap-1.5" aria-label={t("Workshop operations")} role="group">
            {([{ value: "jobs", text: "Job cards", icon: ClipboardList }, { value: "service", text: "Preventive service", icon: CalendarClock }] as const).map(({ value, text, icon: Icon }) => (
              <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}
                className={cn("inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold", tab === value ? "bg-[#0f5448] text-white" : "bg-[#edf5f1] text-[#31584f] hover:bg-[#e1efe9]")}>
                <Icon size={16} />{t(text)}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/maintenance" className="rounded-lg px-2 py-2 text-sm font-semibold text-[#31584f] hover:bg-[#edf5f1]">{t("Work orders")}</Link>
          <Button type="button" size="sm" variant="secondary" aria-label={t("Refresh")} onClick={() => setRevision((value) => value + 1)}><RefreshCw size={15} /></Button>
          {!selected && <Button type="button" size="sm" className={primary} onClick={() => { returnRow.current = null; setEditor({ kind: "create" }); }}><Plus size={16} />{t("New job card")}</Button>}
        </div>
      </div>

      {selected ? (
        detail?.data ? <JobDetail detail={detail.data} heading={detailHeading} reviewer={can("workshop.approve")} userId={user?.id} saving={saving} onEdit={setEditor} onStart={() => void save({ action: "start", job_id: selected })} />
          : <Message error={detail?.error} />
      ) : tab === "service" ? (
        <section className={cn(panel, "overflow-hidden")}>
          <header className="border-b border-[#edf2ef] px-4 py-3"><h2 className="font-bold text-[#153d34]">{t("Service due in 30 days")}</h2></header>
          {!service?.data ? <Message error={service?.error} /> : !due.length ? <Message text={t("No vehicles are due for service.")} /> : (
            <div className="max-h-[34rem] divide-y divide-[#edf2ef] overflow-auto">
              {due.map((vehicle) => (
                <div key={vehicle.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div><p className="font-bold text-[#153d34]">{vehicle.registration_number}</p><p className="text-sm text-[#52736a]">{vehicle.make} {vehicle.model}</p></div>
                  <div className="flex flex-wrap items-center gap-3">
                    <time className="text-sm tabular-nums text-[#31584f]">{vehicle.next_service_on}</time>
                    <Badge tone={(vehicle.due_in ?? 0) < 0 ? "danger" : "warning"}>{t((vehicle.due_in ?? 0) < 0 ? "Overdue" : "Due soon")}</Badge>
                    {vehicle.open_preventive ? <span className="text-sm text-[#52736a]">{t("Job already scheduled")}</span> : (
                      <Button type="button" size="sm" variant="secondary" onClick={() => { returnRow.current = null; setEditor({ kind: "create", vehicle }); }}>{t("Plan service")}</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((tile) => <button key={tile.filter} type="button" aria-pressed={filter === tile.filter} onClick={() => { setPageFailed(false); setFilter(tile.filter === filter ? "all" : tile.filter); }} className={cn(panel, "p-4 text-start hover:border-[#66a595]", filter === tile.filter && "border-[#0f5448] bg-[#edf7f4]")}>
              <span className="block text-sm font-semibold text-[#52736a]">{t(tile.name)}</span><strong className="mt-1 block text-2xl tabular-nums text-[#153d34]">{tile.count ?? "—"}</strong>
            </button>)}
          </div>
          <section className={cn(panel, "overflow-hidden")}>
            <header className="flex flex-wrap items-center gap-3 border-b border-[#edf2ef] px-4 py-3">
              <h2 className="font-bold text-[#153d34]">{t("Job cards")}</h2>
              <label className="relative w-full sm:w-64">
                <Search size={15} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[#52736a]" />
                <input type="search" maxLength={120} aria-label={t("Search job cards")} placeholder={t("Search job cards")} value={query}
                  onChange={(event) => { setPageFailed(false); setQuery(event.target.value); }} className="h-9 w-full rounded-lg border border-[#dce8e3] bg-[#f7faf9] ps-9 pe-3 text-sm outline-none focus:ring-2 focus:ring-emerald-200" />
              </label>
              <CustomSelect variant="compact" aria-label={t("Status filter")} value={filter} onValueChange={(value) => { setPageFailed(false); setFilter(value); }}
                options={[{ value: "all", label: t("All statuses") }, { value: "review", label: t("Pending MRERs") }, ...jobStatuses.map((status) => ({ value: status, label: t(label(status)) }))]} containerClassName="w-auto" className="h-9" />
            </header>
            {!index?.data ? <Message error={index?.error} /> : !jobs.length ? <Message text={t("No job cards match these filters.")} /> : (
              <div className="max-h-[32rem] overflow-auto" tabIndex={0} role="region" aria-label={t("Job cards")}
                onScroll={(event) => {
                  const box = event.currentTarget;
                  if (!pageFailed && box.scrollHeight - box.scrollTop - box.clientHeight < 80) void showMore();
                }}>
                <table className="w-full min-w-[700px] text-start text-sm">
                  <thead className="sticky top-0 z-10 bg-[#f1f7f4] text-xs font-semibold text-[#52736a]">
                    <tr>{["Job card", "Vehicle", "Scheduled on", "Status", "Approved budget", "Pending MRERs"].map((column) => <th key={column} scope="col" className="px-4 py-3 text-start">{t(column)}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf2ef]">
                    {jobs.map((job) => (
                      <tr key={job.id} className="cursor-pointer text-[#31584f] hover:bg-[#f1f8f4] focus-within:bg-[#f1f8f4]" onClick={(event) => {
                        const button = event.currentTarget.querySelector("button");
                        if (button) openJob(job.id, button);
                      }}>
                        <td className="px-4 py-3"><button type="button" onClick={(event) => { event.stopPropagation(); openJob(job.id, event.currentTarget); }} className="text-start font-bold text-[#0f5448] hover:underline">{job.title}<span className="block text-xs font-medium text-[#52736a]">{jobNumber(job.number)} · {t(label(job.kind))} · {t(label(job.priority))}</span></button></td>
                        <td className="px-4 py-3">{job.registration_number}</td><td className="px-4 py-3 tabular-nums">{job.scheduled_on}</td>
                        <td className="px-4 py-3"><Badge tone={tone(job.status)}>{t(label(job.status))}</Badge></td>
                        <td className="px-4 py-3 tabular-nums">{money(job.approved)}</td><td className="px-4 py-3 tabular-nums">{job.pending}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {next != null && <footer className="border-t border-[#edf2ef] px-4 py-2"><Button type="button" size="sm" variant="secondary" disabled={paging} onClick={() => void showMore()}>{t(paging ? "Loading…" : pageFailed ? "Retry" : "Load more")}</Button></footer>}
          </section>
        </>
      )}
      {editor && <WorkshopEditor editor={editor} vehicles={serviceVehicles} vehicleError={service?.error} saving={saving} onClose={() => setEditor(null)} onSave={save} />}
    </div>
  );
}

function Message({ error, text }: { error?: string; text?: string }) {
  const t = useT();
  return <p role={error ? "alert" : "status"} className={cn("px-5 py-8 text-sm", error ? "text-rose-700" : "text-[#52736a]")}>{error ?? text ?? t("Loading…")}</p>;
}

function JobDetail({ detail, heading, reviewer, userId, saving, onEdit, onStart }: {
  detail: WorkshopDetail; heading: React.RefObject<HTMLHeadingElement | null>; reviewer: boolean;
  userId?: string; saving: boolean; onEdit: (editor: Editor) => void; onStart: () => void;
}) {
  const t = useT();
  const { job, requests, history } = detail;
  const open = job.status === "planned" || job.status === "in_progress";
  const timelineLabels: Record<string, string> = {
    "job.created": "Job card created", "job.edited": "Job card edited", "job.started": "Job started",
    "job.completed": "Job completed", "job.cancelled": "Job cancelled", "job.expense_recorded": "Pending expense recorded",
    "mrer.submitted": "MRER submitted", "mrer.approved": "MRER approved",
    "mrer.rejected": "MRER rejected", "mrer.withdrawn": "MRER withdrawn",
  };
  return (
    <div className="space-y-4">
      <section className={cn(panel, "overflow-hidden")}>
        <header className="flex flex-wrap justify-between gap-4 bg-[#eaf5ef] p-5">
          <div>
            <p className="text-sm font-semibold text-[#52736a]">{jobNumber(job.number)} · {job.registration_number} · {t(label(job.kind))}</p>
            <h2 ref={heading} tabIndex={-1} className="mt-1 text-xl font-extrabold text-[#153d34]">{job.title}</h2>
            <p className="mt-2 text-sm text-[#31584f]">{job.scheduled_on} · {t(label(job.priority))}</p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Badge tone={tone(job.status)}>{t(label(job.status))}</Badge>
            {job.status === "planned" && <><Button type="button" variant="secondary" size="sm" onClick={() => onEdit({ kind: "edit", job })}>{t("Edit")}</Button><Button type="button" size="sm" className={primary} disabled={saving} onClick={onStart}>{t("Start job")}</Button></>}
            {job.status === "in_progress" && <Button type="button" size="sm" className={primary} onClick={() => onEdit({ kind: "complete", job })}>{t("Complete job")}</Button>}
            {open && <Button type="button" size="sm" variant="secondary" onClick={() => onEdit({ kind: "cancel", job })}>{t("Cancel job")}</Button>}
          </div>
        </header>
        <div className="grid gap-4 p-5 lg:grid-cols-2">
          <div><h3 className="text-sm font-bold text-[#153d34]">{t("Work scope")}</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#31584f]">{job.scope}</p></div>
          <dl className="grid grid-cols-2 gap-3">
            <div><dt className="text-sm text-[#52736a]">{t("Approved budget")}</dt><dd className="mt-1 font-bold text-[#153d34]">{money(job.approved)}</dd></div>
            <div><dt className="text-sm text-[#52736a]">{t("Actual cost")}</dt><dd className="mt-1 font-bold text-[#153d34]">{job.actual_cost === null ? "—" : money(job.actual_cost)}</dd></div>
            {job.completion_notes && <div className="col-span-2"><dt className="text-sm font-semibold text-[#52736a]">{t("Closure notes")}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-[#31584f]">{job.completion_notes}</dd></div>}
          </dl>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={cn(panel, "overflow-hidden")}>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf2ef] px-4 py-3">
            <h3 className="font-bold text-[#153d34]">{t("Repair & expense requests (MRER)")}</h3>
            {open && <Button type="button" size="sm" variant="secondary" onClick={() => onEdit({ kind: "request", job })}><Plus size={15} />{t("New request")}</Button>}
          </header>
          {!requests.length ? <Message text={t("No requests submitted.")} /> : (
            <ul className="divide-y divide-[#edf2ef]">
              {requests.map((request) => {
                const own = userId === request.requested_by;
                const canDecide = open && request.status === "pending";
                return <li key={request.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#153d34]">{requestNumber(request.number)} · {t(label(request.category))}</p>
                    <div className="flex items-center gap-2"><strong className="text-sm tabular-nums text-[#153d34]">{money(request.amount)}</strong><Badge tone={tone(request.status)}>{t(label(request.status))}</Badge></div>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm text-[#31584f]">{request.description}</p>
                  <p className="text-xs text-[#52736a]">{[request.requester, request.vendor, request.reviewer].filter(Boolean).join(" · ")}</p>
                  {request.decision_note && <p className="whitespace-pre-wrap break-words text-sm text-[#31584f]">{request.decision_note}</p>}
                  {canDecide && <div className="flex flex-wrap gap-2">
                    {own && <Button type="button" variant="secondary" size="sm" onClick={() => onEdit({ kind: "decide", job, request, decision: "withdrawn" })}>{t("Withdraw")}</Button>}
                    {reviewer && !own && <>
                      <Button type="button" size="sm" className={primary} onClick={() => onEdit({ kind: "decide", job, request, decision: "approved" })}>{t("Approve")}</Button>
                      <Button type="button" size="sm" variant="danger" onClick={() => onEdit({ kind: "decide", job, request, decision: "rejected" })}>{t("Reject")}</Button>
                    </>}
                  </div>}
                </li>;
              })}
            </ul>
          )}
        </section>
        <section className={cn(panel, "overflow-hidden")}>
          <header className="border-b border-[#edf2ef] px-4 py-3"><h3 className="font-bold text-[#153d34]">{t("Activity history")}</h3></header>
          <ol className="max-h-[32rem] divide-y divide-[#edf2ef] overflow-auto">
            {history.map((event) => <li key={event.id} className="px-4 py-3"><p className="text-sm font-semibold text-[#153d34]">{t(timelineLabels[event.action] ?? event.action)}{event.metadata.number ? ` · ${requestNumber(event.metadata.number)}` : ""}</p><p className="mt-0.5 text-xs text-[#52736a]">{event.actor ? `${event.actor} · ` : ""}{new Date(event.created_at).toLocaleString()}</p></li>)}
          </ol>
        </section>
      </div>
    </div>
  );
}

function WorkshopEditor({ editor, vehicles, vehicleError, saving, onClose, onSave }: {
  editor: Editor; vehicles: ServiceVehicle[]; vehicleError?: string; saving: boolean; onClose: () => void; onSave: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const t = useT();
  const job = "job" in editor ? editor.job : undefined;
  const preselected = editor.kind === "create" ? editor.vehicle : undefined;
  const [vehicleId, setVehicleId] = useState(preselected?.id ?? "");
  const [kind, setKind] = useState<string>(job?.kind ?? (preselected ? "preventive" : "corrective"));
  const [priority, setPriority] = useState<string>(job?.priority ?? "normal");
  const [category, setCategory] = useState<string>("parts");
  const jobForm = editor.kind === "create" || editor.kind === "edit";
  const heading = editor.kind === "decide"
    ? { approved: "Approve MRER", rejected: "Reject MRER", withdrawn: "Withdraw MRER" }[editor.decision]
    : { create: "New job card", edit: "Edit job card", request: "New MRER", complete: "Complete job", cancel: "Cancel job" }[editor.kind];
  const options = (values: readonly string[]) => values.map((value) => ({ value, label: t(label(value)) }));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (editor.kind === "create" && !vehicleId)) return;
    const fields = new FormData(event.currentTarget);
    const read = (key: string) => String(fields.get(key) ?? "");
    let payload: Record<string, unknown> = { action: editor.kind, job_id: job?.id };
    if (jobForm) payload = { ...payload, vehicle_id: vehicleId, title: read("title"), scope: read("scope"), kind, priority, scheduled_on: read("scheduled_on") };
    if (editor.kind === "request") payload = { ...payload, category, description: read("description"), vendor: read("vendor"), amount: Number(read("amount")) };
    if (editor.kind === "complete" || editor.kind === "cancel" || editor.kind === "decide") payload.note = read("note");
    if (editor.kind === "complete") payload = { ...payload, actual_cost: Number(read("actual_cost")), next_service_on: read("next_service_on") || undefined };
    if (editor.kind === "decide") payload = { ...payload, request_id: editor.request.id, decision: editor.decision };
    void onSave(payload);
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#082d27]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl bg-white shadow-2xl">
          <header className="flex items-start justify-between gap-3 border-b border-[#dce8e3] bg-[#eef7f2] p-5">
            <div><Dialog.Title className="text-lg font-extrabold text-[#153d34]">{t(heading)}</Dialog.Title>
              <Dialog.Description className={cn("mt-0.5 text-sm text-[#52736a]", !job && "sr-only")}>{job ? `${jobNumber(job.number)} · ${job.registration_number}` : t("Workshop operations")}</Dialog.Description>
            </div>
            <Dialog.Close type="button" disabled={saving} aria-label={t("Close")} className="grid size-8 place-items-center rounded-lg text-[#31584f] hover:bg-[#dcefe6]"><X size={17} /></Dialog.Close>
          </header>
          <form onSubmit={submit} className="space-y-4 p-5">
            {jobForm && <>
              {editor.kind === "create" && (
                <CustomSelect label={t("Vehicle")} required value={vehicleId} onValueChange={setVehicleId} error={vehicleError}
                  placeholder={t(vehicles.length ? "Select vehicle" : "No vehicle records available")}
                  options={vehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registration_number} · ${vehicle.make} ${vehicle.model}` }))} />
              )}
              <FloatingInput name="title" required minLength={3} maxLength={140} label={t("Title")} defaultValue={job?.title ?? (preselected ? t("Preventive service") : "")} />
              <div className="grid gap-4 sm:grid-cols-2">
                <CustomSelect label={t("Type")} value={kind} onValueChange={setKind} options={options(jobKinds)} />
                <CustomSelect label={t("Priority")} value={priority} onValueChange={setPriority} options={options(jobPriorities)} />
              </div>
              <FloatingInput name="scheduled_on" required type="date" label={t("Scheduled on")} defaultValue={job?.scheduled_on ?? (preselected?.next_service_on && preselected.next_service_on > today() ? preselected.next_service_on : today())} />
              <FloatingTextarea name="scope" required minLength={5} maxLength={3000} label={t("Work scope")} defaultValue={job?.scope} />
            </>}
            {editor.kind === "request" && <>
              <CustomSelect label={t("Category")} value={category} onValueChange={setCategory} options={options(requestCategories)} />
              <FloatingInput name="vendor" maxLength={140} label={t("Vendor")} />
              <FloatingInput name="amount" type="number" required min="0.01" max="100000000" step="0.01" label={t("Requested amount (PKR)")} />
              <FloatingTextarea name="description" required minLength={5} maxLength={2000} label={t("Description")} />
            </>}
            {editor.kind === "complete" && <>
              <FloatingInput name="actual_cost" type="number" required min="0" max={editor.job.approved} step="0.01" label={t("Actual cost")} hint={`${t("Approved budget")} · ${money(editor.job.approved)}`} />
              {editor.job.kind === "preventive" && <FloatingInput name="next_service_on" type="date" label={t("Next service date")} />}
            </>}
            {(editor.kind === "complete" || editor.kind === "cancel") && <FloatingTextarea name="note" required minLength={5} maxLength={editor.kind === "complete" ? 3000 : 1000} label={t("Closure notes")} />}
            {editor.kind === "decide" && <>
              <p className="text-sm font-semibold text-[#31584f]">{requestNumber(editor.request.number)} · {money(editor.request.amount)}</p>
              <FloatingTextarea name="note" required={editor.decision === "rejected"} maxLength={1000} label={t("Decision note")} />
            </>}
            <footer className="flex justify-end gap-2 border-t border-[#edf2ef] pt-4">
              <Dialog.Close asChild><Button type="button" variant="secondary" disabled={saving}>{t("Back")}</Button></Dialog.Close>
              <Button type="submit" className={primary} disabled={saving || (editor.kind === "create" && !vehicleId)}><Wrench size={15} />{t(saving ? "Saving…" : "Save changes")}</Button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
