"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Building2, Check, CheckCircle2, ChevronDown, Download, FileDown, FileSpreadsheet, History, Info, RefreshCw, Truck, UploadCloud, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { IMPORT_SPECS, headerToKey, type ImportResource, type ImportSpec } from "@/lib/import-spec";
import { Pagination, paginate } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import type { Vars } from "@/lib/i18n";

type RowResult = { row: number; key: string; status: "new" | "update" | "skip" | "error"; errors: string[] };
type Summary = { total: number; created: number; updated: number; skipped: number; failed: number };
type ImportResponse = { committed: boolean; summary: Summary; results: RowResult[] };
type HistoryRow = { id: string; created_at: string; actor_name: string | null; metadata: Summary & { file?: string | null; duplicates?: string } };
/** `lines[i]` is the real Excel row number of `rows[i]` (blank rows and the example row are removed). */
type Parsed = { fileName: string; rows: Record<string, unknown>[]; lines: number[]; unknownHeaders: string[]; skippedExample: boolean };
type Info = { history: HistoryRow[]; count: number; counts?: Record<ImportResource, number> };

const icons: Record<ImportResource, typeof Truck> = { clients: Building2, vehicles: Truck, drivers: UserRound };
const STATUS_UI: Record<RowResult["status"], { label: string; done?: string; chip: string; dot: string }> = {
  new: { label: "New", done: "Created", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  update: { label: "Will update", done: "Updated", chip: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  skip: { label: "Already saved · skip", chip: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
  error: { label: "Error", chip: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
};
const panel = "min-w-0 rounded-2xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(15,23,42,.04)]";
const ghostBtn = "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
const primaryBtn = "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-(--fp-bg-0f5448) px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-(--fp-bg-0b4239) disabled:opacity-50";

const pad = (n: number) => String(n).padStart(2, "0");
const toIsoDate = (value: unknown): unknown => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  if (typeof value === "string") {
    const v = value.trim();
    const dmy = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // 15/01/2027 or 15-01-2027
    if (dmy) return `${dmy[3]}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
    return v;
  }
  return value;
};
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Data sheet (header + rows) and an Instructions sheet: used by the template and by the export of saved records. */
async function writeWorkbook(spec: ImportSpec, rows: unknown[][], fileName: string, intro: string) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([spec.columns.map((c) => `${c.header}${c.required ? " *" : ""}`), ...rows]);
  data["!cols"] = spec.columns.map((c) => ({ wch: Math.max(16, c.header.length + 4) }));
  data["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(rows.length, 1), c: spec.columns.length - 1 } }) };
  XLSX.utils.book_append_sheet(book, data, "Data");
  const guide = XLSX.utils.aoa_to_sheet([
    [`FleetPulse ${spec.label}`],
    [intro],
    ["Columns marked * are required. Keep the header row as it is. Dates can be YYYY-MM-DD, DD/MM/YYYY or Excel dates. Numbers without commas or PKR."],
    [`Same “${spec.uniqueLabel}” = same entry. On upload you choose to skip or update entries that are already saved.`],
    [],
    ["Column", "Required", "Format", "Allowed values", "Example", "Notes"],
    ...spec.columns.map((c) => [c.header, c.required ? "Yes" : "No", c.type === "enum" ? "One of the list" : c.type, c.options?.join(", ") ?? "", c.example, c.help]),
  ]);
  guide["!cols"] = [{ wch: 26 }, { wch: 10 }, { wch: 16 }, { wch: 40 }, { wch: 24 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(book, guide, "Instructions");
  XLSX.writeFile(book, fileName);
}
const downloadTemplate = (spec: ImportSpec) => writeWorkbook(spec, [spec.columns.map((c) => c.example)], `fleetpulse-${spec.resource}-template.xlsx`,
  "Fill one entry per row in the “Data” sheet. Row 2 is an example: replace it or delete it (an unchanged example row is ignored).");

/** `t` translates the messages shown to the user; column headers stay English because the parser matches them. */
async function parseFile(file: File, spec: ImportSpec, t: (text: string, vars?: Vars) => string): Promise<Parsed> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const sheet = book.Sheets["Data"] ?? book.Sheets[book.SheetNames[0]];
  // blankrows: true keeps the index = sheet row, so errors point at the real Excel row.
  const table = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: true });
  if (!table.length) throw new Error(t("The file is empty"));
  const headers = (table[0] as unknown[]).map((h) => String(h ?? "").trim());
  const keys = headers.map((h) => headerToKey(spec, h));
  const unknownHeaders = headers.filter((h, i) => h && !keys[i]);
  const missing = spec.columns.filter((c) => c.required && !keys.includes(c.key)).map((c) => c.header);
  if (missing.length) throw new Error(t("Missing required column(s): {columns}. Use the downloaded template.", { columns: missing.join(", ") }));
  let skippedExample = false;
  const rows: Record<string, unknown>[] = []; const lines: number[] = [];
  table.slice(1).forEach((line, index) => {
    const row: Record<string, unknown> = {};
    keys.forEach((key, i) => {
      if (!key) return;
      const column = spec.columns.find((c) => c.key === key)!;
      let value = (line as unknown[])[i];
      if (column.type === "date") value = toIsoDate(value);
      if (column.type === "number" && typeof value === "string") value = value.replace(/[,\s]/g, "").replace(/^pkr/i, "");
      row[key] = value;
    });
    if (!Object.values(row).some((v) => String(v ?? "").trim() !== "")) return;
    if (spec.columns.every((c) => String(row[c.key] ?? "") === String(c.example))) { skippedExample = true; return; }
    rows.push(row); lines.push(index + 2);
  });
  if (!rows.length) throw new Error(skippedExample ? t("Only the example row was found. Add your own rows below the header.") : t("No data rows found under the header row."));
  return { fileName: file.name, rows, lines, unknownHeaders, skippedExample };
}

async function downloadErrors(spec: ImportSpec, parsed: Parsed, results: RowResult[]) {
  const XLSX = await import("xlsx");
  const failed = results.filter((r) => r.status === "error");
  const sheet = XLSX.utils.aoa_to_sheet([
    [...spec.columns.map((c) => `${c.header}${c.required ? " *" : ""}`), "Excel row", "Errors"],
    ...failed.map((r) => [...spec.columns.map((c) => (parsed.rows[r.row - 2]?.[c.key] ?? "") as string), parsed.lines[r.row - 2] ?? "", r.errors.join("; ")]),
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  XLSX.writeFile(book, `fleetpulse-${spec.resource}-errors.xlsx`);
}

export function DataImportWorkspace() {
  const t = useT();
  const [resource, setResource] = useState<ImportResource>("clients");
  const spec = IMPORT_SPECS[resource];
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [duplicates, setDuplicates] = useState<"" | "skip" | "update">("");
  const [preview, setPreview] = useState<ImportResponse | null>(null);
  const [done, setDone] = useState<ImportResponse | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "checking" | "importing" | "exporting">("");
  const [filter, setFilter] = useState<"all" | RowResult["status"]>("all");
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10);
  const [dragging, setDragging] = useState(false);
  const [showColumns, setShowColumns] = useState(true);
  const [info, setInfo] = useState<Info>({ history: [], count: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const loadInfo = useCallback(async () => {
    try { setInfo(await api.get<Info>(`/api/import/${resource}`)); } catch { /* history is optional */ }
  }, [resource]);
  useEffect(() => { const timer = setTimeout(loadInfo, 0); return () => clearTimeout(timer); }, [loadInfo]);

  function reset() { setParsed(null); setPreview(null); setDone(null); setFilter("all"); setPage(1); setDuplicates(""); setShowColumns(true); if (inputRef.current) inputRef.current.value = ""; }
  function chooseResource(next: ImportResource) { setResource(next); reset(); }

  async function exportSaved() {
    setBusy("exporting");
    try {
      const { rows } = await api.get<{ rows: Record<string, unknown>[] }>(`/api/import/${resource}?export=1`);
      if (!rows.length) { toast.info(t("No {item} saved yet.", { item: t(spec.label).toLowerCase() })); return; }
      await writeWorkbook(spec, rows.map((row) => spec.columns.map((c) => row[c.key] ?? "")), `fleetpulse-${spec.resource}-${stamp()}.xlsx`,
        "Saved records exported from FleetPulse. Edit the rows and upload this file with “Update it” to change many records at once.");
      toast.success(t("{count} {item} exported", { count: rows.length.toLocaleString(), item: t(spec.label).toLowerCase() }));
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Could not export")); }
    finally { setBusy(""); }
  }

  async function validate(rows: Parsed, mode: "" | "skip" | "update") {
    setBusy("checking");
    try { setPreview(await api.post<ImportResponse>(`/api/import/${resource}`, { rows: rows.rows, commit: false, duplicates: mode || "skip", file_name: rows.fileName })); setPage(1); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Could not check the file")); }
    finally { setBusy(""); }
  }
  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) { toast.error(t("Upload an Excel (.xlsx / .xls) or CSV file")); return; }
    setDone(null); setBusy("reading");
    try { const result = await parseFile(file, spec, t); setParsed(result); setShowColumns(false); await validate(result, duplicates); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("Could not read the file")); setBusy(""); }
  }
  async function commit() {
    if (!parsed || !duplicates) return;
    setBusy("importing");
    try {
      const result = await api.post<ImportResponse>(`/api/import/${resource}`, { rows: parsed.rows, commit: true, duplicates, file_name: parsed.fileName });
      setDone(result); setPreview(result);
      toast.success(t("Import finished"), { description: t("{created} created · {updated} updated · {skipped} skipped · {failed} failed", { created: result.summary.created, updated: result.summary.updated, skipped: result.summary.skipped, failed: result.summary.failed }) });
      loadInfo();
    } catch (error) { toast.error(error instanceof Error ? error.message : t("Import failed")); }
    finally { setBusy(""); }
  }

  const rows = useMemo(() => (preview?.results ?? []).filter((r) => filter === "all" || r.status === filter), [preview, filter]);
  const importable = preview ? preview.summary.created + preview.summary.updated : 0;
  const nameKey = resource === "vehicles" ? "make" : "name";
  const step = done ? 4 : parsed ? 3 : 2;
  const item = t(spec.label).toLowerCase();

  return <div className="space-y-5">
    {/* header */}
    <section className={cn(panel, "overflow-hidden")}>
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="flex min-w-0 items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"><FileSpreadsheet size={22} /></span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">{t("Excel import & export")}</h2>
            <p className="mt-0.5 max-w-2xl text-sm text-slate-500">{t("Add many clients, trucks or drivers at once from Excel, or export what is saved, edit it in Excel and upload it back.")}</p>
          </div>
        </div>
      </div>
      <ol className="grid grid-cols-2 border-t border-slate-100 bg-slate-50/60 md:grid-cols-4">
        {["Choose type", "Download template", "Upload & check", "Save"].map((label, index) => {
          const n = index + 1; const complete = n < step || (n === 4 && !!done); const current = n === step && !done;
          return <li key={label} className={cn("flex items-center gap-2.5 px-5 py-3", index > 0 && "md:border-s md:border-slate-100")}>
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", complete ? "bg-(--fp-bg-0f5448) text-white" : current ? "bg-surface text-(--fp-tx-0f5448) ring-2 ring-(--fp-ln-0f5448)" : "bg-surface text-slate-400 ring-1 ring-slate-200")}>{complete ? <Check size={14} /> : n}</span>
            <span className={cn("text-[13px] font-semibold", complete || current ? "text-slate-900" : "text-slate-400")}>{t(label)}</span>
          </li>;
        })}
      </ol>
    </section>

    {/* type */}
    <div className="grid gap-3 md:grid-cols-3">
      {Object.values(IMPORT_SPECS).map((s) => {
        const Icon = icons[s.resource]; const active = s.resource === resource;
        const count = info.counts?.[s.resource] ?? (active ? info.count : undefined);
        return <button key={s.resource} type="button" aria-pressed={active} onClick={() => chooseResource(s.resource)}
          className={cn(panel, "flex items-start gap-3 p-4 text-start transition", active ? "border-(--fp-ln-0f5448) ring-2 ring-(--fp-ln-0f5448)/15" : "hover:border-slate-300")}>
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl transition", active ? "bg-(--fp-bg-0f5448) text-white" : "bg-slate-100 text-slate-600")}><Icon size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-900">{t(s.label)}</span>{count !== undefined && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">{t("{count} saved", { count: count.toLocaleString() })}</span>}</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{t(s.description)}</span>
          </span>
        </button>;
      })}
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        {/* template */}
        <section className={cn(panel, "overflow-hidden")}>
          <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div><h3 className="text-[15px] font-semibold text-slate-900">{t("{item} template", { item: t(spec.label) })}</h3>
              <p className="text-xs text-slate-500">{t("{count} columns · {required} required · same “{key}” = same entry", { count: spec.columns.length, required: spec.columns.filter((c) => c.required).length, key: t(spec.uniqueLabel) })}</p></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setShowColumns((v) => !v)} className={ghostBtn}>{t(showColumns ? "Hide columns" : "Show columns")}<ChevronDown size={15} className={cn("transition", showColumns && "rotate-180")} /></button>
              <button type="button" onClick={() => downloadTemplate(spec).catch(() => toast.error(t("Could not create the template")))} className={primaryBtn}><Download size={16} />{t("Download template")}</button>
            </div>
          </header>
          {showColumns && <div className="overflow-x-auto border-t border-slate-100">
            <table className="w-full min-w-[720px] text-start text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500"><tr><th className="px-5 py-2.5 text-start">{t("Column")}</th><th className="px-3 py-2.5 text-start">{t("Example")}</th><th className="px-3 py-2.5 text-start">{t("Rules")}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{spec.columns.map((c) => <tr key={c.key}>
                <td className="px-5 py-2.5" dir="ltr"><span className="font-semibold text-slate-900">{c.header}</span>{c.required ? <span className="ms-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">{t("Required")}</span> : <span className="ms-2 text-[11px] text-slate-400">{t("Optional")}</span>}</td>
                <td className="px-3 py-2.5"><code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{String(c.example)}</code></td>
                <td className="px-3 py-2.5 text-xs text-slate-600">{t(c.help)}{c.options && <span className="mt-1 flex flex-wrap gap-1">{c.options.map((o) => <code key={o} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">{o}</code>)}</span>}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </section>

        {/* upload & review */}
        <section className={cn(panel, "overflow-hidden")}>
          <header className="border-b border-slate-100 px-5 py-4"><h3 className="text-[15px] font-semibold text-slate-900">{t("Upload & check")}</h3><p className="text-xs text-slate-500">{t("Nothing is saved until you press Import. Every row is checked first.")}</p></header>
          <div className="space-y-4 p-5">
            {!parsed ? (
              <label onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); void handleFile(e.dataTransfer.files[0]); }}
                className={cn("flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition", dragging ? "border-(--fp-ln-0f5448) bg-emerald-50/50" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50")}>
                <span className="grid size-14 place-items-center rounded-2xl bg-slate-100 text-slate-600">{busy ? <RefreshCw size={24} className="animate-spin" /> : <UploadCloud size={26} />}</span>
                <p className="mt-3 text-sm font-semibold text-slate-900">{busy ? t("Reading and checking your file…") : t("Drop your filled {item} file here, or click to choose", { item })}</p>
                <p className="mt-1 text-xs text-slate-500">{t("Excel (.xlsx, .xls) or CSV · up to 5,000 rows")}</p>
                <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => void handleFile(e.target.files?.[0])} />
              </label>
            ) : (<>
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm ring-1 ring-slate-100">
                <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><FileSpreadsheet size={17} /></span>
                <div className="min-w-0"><p className="truncate font-semibold text-slate-900">{parsed.fileName}</p>
                  <p className="text-xs text-slate-500">{t("{count} rows", { count: parsed.rows.length.toLocaleString() })}{parsed.skippedExample && ` · ${t("example row ignored")}`}{parsed.unknownHeaders.length > 0 && <span className="text-amber-700"> · {t("columns not used: {columns}", { columns: parsed.unknownHeaders.join(", ") })}</span>}</p></div>
                <button type="button" onClick={reset} className="ms-auto inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-600 hover:bg-surface hover:text-rose-600"><X size={13} />{t("Choose another file")}</button>
              </div>

              {preview && <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {([["all", "Rows in file", preview.summary.total, "text-slate-900", "bg-slate-400"], ["new", done ? "Created" : "New", preview.summary.created, "text-emerald-700", "bg-emerald-500"], ["update", done ? "Updated" : "Will update", preview.summary.updated, "text-sky-700", "bg-sky-500"], ["skip", "Skipped", preview.summary.skipped, "text-slate-600", "bg-slate-300"], ["error", "Errors", preview.summary.failed, "text-rose-700", "bg-rose-500"]] as const).map(([key, label, value, tone, bar]) =>
                  <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }} className={cn("relative overflow-hidden rounded-xl border bg-surface p-3 text-start transition", filter === key ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-300")}>
                    <span className={cn("absolute inset-x-0 top-0 h-0.5", bar)} />
                    <p className="text-[11px] font-semibold uppercase tracking-[.05em] text-slate-500">{t(label)}</p><p className={cn("mt-1 text-2xl font-bold tabular-nums", tone)}>{value.toLocaleString()}</p>
                  </button>)}
              </div>}

              {!done && <fieldset>
                <legend className="mb-2 text-sm font-semibold text-slate-900">{t("If this {item} is already saved…", { item: t(spec.singular) })}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([["skip", "Skip it", "Keep the saved one as it is."], ["update", "Update it", "Replace with values from the file (empty cells stay the same)."]] as const).map(([value, title, text]) =>
                    <label key={value} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3 transition", duplicates === value ? "border-(--fp-ln-0f5448) bg-emerald-50/40 ring-1 ring-(--fp-ln-0f5448)" : "border-slate-200 hover:bg-slate-50")}>
                      <input type="radio" name="duplicates" checked={duplicates === value} onChange={() => { setDuplicates(value); void validate(parsed, value); }} className="mt-1 accent-(--fp-bg-0f5448)" />
                      <span><span className="block text-sm font-semibold text-slate-900">{t(title)}</span><span className="block text-xs text-slate-500">{t(text)}</span></span>
                    </label>)}
                </div>
                {!duplicates && <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700"><Info size={13} />{t("Choose one option to enable the import button.")}</p>}
              </fieldset>}

              {preview && <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-start text-sm">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500"><tr><th className="px-4 py-2.5 text-start">{t("Excel row")}</th><th className="px-4 py-2.5 text-start">{t(spec.uniqueLabel)}</th><th className="px-4 py-2.5 text-start">{resource === "vehicles" ? t("Brand") : t("Name")}</th><th className="px-4 py-2.5 text-start">{t("Result")}</th><th className="px-4 py-2.5 text-start">{t("Details")}</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginate(rows, page, pageSize).map((r) => { const ui = STATUS_UI[r.status]; return <tr key={r.row} className={r.status === "error" ? "bg-rose-50/40" : ""}>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{parsed.lines[r.row - 2] ?? r.row}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{r.key || "—"}</td>
                      <td className="px-4 py-2.5 text-slate-700">{String(parsed.rows[r.row - 2]?.[nameKey] ?? "—")}</td>
                      <td className="px-4 py-2.5"><span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", ui.chip)}><span className={cn("size-1.5 rounded-full", ui.dot)} />{t(done && ui.done ? ui.done : ui.label)}</span></td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{r.errors.length ? <ul className="space-y-0.5">{r.errors.map((e) => <li key={e} className={r.status === "error" ? "text-rose-700" : ""}>• {e}</li>)}</ul> : <span className="text-emerald-700">{t("Ready")}</span>}</td>
                    </tr>; })}
                    {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-sm text-slate-500">{t("No rows in this view.")}</td></tr>}
                  </tbody>
                </table></div>
                <Pagination page={page} pageSize={pageSize} total={rows.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
              </div>}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
                {preview && preview.summary.failed > 0 && <button type="button" onClick={() => void downloadErrors(spec, parsed, preview.results)} className={cn(ghostBtn, "border-rose-200 text-rose-700 hover:bg-rose-50")}><AlertTriangle size={16} />{t("Download rows with errors")}</button>}
                {done
                  ? <button type="button" onClick={reset} className={primaryBtn}><CheckCircle2 size={16} />{t("Import another file")}</button>
                  : <button type="button" disabled={!duplicates || !importable || busy !== ""} onClick={() => void commit()} className={cn(primaryBtn, "h-11 px-5")}>{busy === "checking" || busy === "importing" ? <RefreshCw size={16} className="animate-spin" /> : <UploadCloud size={16} />}{busy === "checking" ? t("Checking…") : busy === "importing" ? t("Importing…") : t("Import {count} {item}", { count: importable.toLocaleString(), item })}</button>}
              </div>
            </>)}
          </div>
        </section>
      </div>

      {/* side: export + history */}
      <aside className="min-w-0 space-y-5 xl:sticky xl:top-24 xl:self-start">
        <section className={cn(panel, "p-5")}>
          <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><FileDown size={18} /></span>
            <div><h3 className="text-[15px] font-semibold text-slate-900">{t("Export saved {item}", { item })}</h3><p className="mt-0.5 text-xs leading-relaxed text-slate-500">{t("Download all saved {item} in the same template. Change many at once in Excel, then upload with “Update it”.", { item })}</p></div></div>
          <button type="button" disabled={busy !== ""} onClick={() => void exportSaved()} className={cn(ghostBtn, "mt-4 w-full")}>{busy === "exporting" ? <RefreshCw size={15} className="animate-spin" /> : <Download size={15} />}{t("Export {count} {item}", { count: (info.counts?.[resource] ?? info.count).toLocaleString(), item })}</button>
        </section>

        <section className={cn(panel, "overflow-hidden")}>
          <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5"><History size={16} className="text-slate-500" /><h3 className="text-[15px] font-semibold text-slate-900">{t("Recent {item} imports", { item })}</h3></header>
          {info.history.length ? <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-auto">{info.history.map((h) => <li key={h.id} className="px-5 py-3">
            <p className="truncate text-sm font-semibold text-slate-900">{h.metadata.file ?? t("Upload")}</p>
            <p className="mt-0.5 text-xs text-slate-500">{new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" }).format(new Date(h.created_at))} · {h.actor_name ?? "—"}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <Pill className="bg-emerald-50 text-emerald-700 ring-emerald-200">{t("{count} created", { count: h.metadata.created })}</Pill>
              {h.metadata.updated > 0 && <Pill className="bg-sky-50 text-sky-700 ring-sky-200">{t("{count} updated", { count: h.metadata.updated })}</Pill>}
              {h.metadata.skipped > 0 && <Pill className="bg-slate-100 text-slate-600 ring-slate-200">{t("{count} skipped", { count: h.metadata.skipped })}</Pill>}
              {h.metadata.failed > 0 && <Pill className="bg-rose-50 text-rose-700 ring-rose-200">{t("{count} failed", { count: h.metadata.failed })}</Pill>}
            </div>
          </li>)}</ul> : <p className="px-5 py-8 text-center text-sm text-slate-500">{t("No {item} imported yet.", { item })}</p>}
        </section>
      </aside>
    </div>
  </div>;
}

function Pill({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn("rounded-full px-2 py-0.5 ring-1", className)}>{children}</span>;
}
