"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Building2, CheckCircle2, Download, FileSpreadsheet, History, RefreshCw, Truck, UploadCloud, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { IMPORT_SPECS, headerToKey, type ImportResource, type ImportSpec } from "@/lib/import-spec";
import { Badge } from "@/components/ui/primitives";
import { Pagination, paginate } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import type { Vars } from "@/lib/i18n";

type RowResult = { row: number; key: string; status: "new" | "update" | "skip" | "error"; errors: string[] };
type Summary = { total: number; created: number; updated: number; skipped: number; failed: number };
type ImportResponse = { committed: boolean; summary: Summary; results: RowResult[] };
type HistoryRow = { id: string; created_at: string; actor_name: string | null; metadata: Summary & { file?: string | null; duplicates?: string } };
type Parsed = { fileName: string; rows: Record<string, unknown>[]; unknownHeaders: string[]; skippedExample: boolean };

const icons: Record<ImportResource, typeof Truck> = { clients: Building2, vehicles: Truck, drivers: UserRound };
const statusMeta: Record<RowResult["status"], { label: string; tone: "success" | "info" | "neutral" | "danger" }> = {
  new: { label: "New", tone: "success" }, update: { label: "Will update", tone: "info" }, skip: { label: "Already saved · skip", tone: "neutral" }, error: { label: "Error", tone: "danger" },
};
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

async function downloadTemplate(spec: ImportSpec) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  const headers = spec.columns.map((c) => `${c.header}${c.required ? " *" : ""}`);
  const data = XLSX.utils.aoa_to_sheet([headers, spec.columns.map((c) => c.example)]);
  data["!cols"] = spec.columns.map((c) => ({ wch: Math.max(16, c.header.length + 4) }));
  XLSX.utils.book_append_sheet(book, data, "Data");
  const guide = XLSX.utils.aoa_to_sheet([
    [`FleetPulse ${spec.label} import template`],
    ["Fill one entry per row in the “Data” sheet. Row 2 is an example — replace it or delete it (an unchanged example row is ignored)."],
    ["Columns marked * are required. Keep the header row as it is. Dates can be YYYY-MM-DD, DD/MM/YYYY or Excel dates."],
    [`Same “${spec.uniqueLabel}” = same entry. On upload you choose to skip or update entries that are already saved.`],
    [],
    ["Column", "Required", "Format", "Allowed values", "Example", "Notes"],
    ...spec.columns.map((c) => [c.header, c.required ? "Yes" : "No", c.type === "enum" ? "One of the list" : c.type, c.options?.join(", ") ?? "", c.example, c.help]),
  ]);
  guide["!cols"] = [{ wch: 26 }, { wch: 10 }, { wch: 16 }, { wch: 40 }, { wch: 24 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(book, guide, "Instructions");
  XLSX.writeFile(book, `fleetpulse-${spec.resource}-template.xlsx`);
}

/** `t` translates the messages shown to the user; column headers stay English because the parser matches them. */
async function parseFile(file: File, spec: ImportSpec, t: (text: string, vars?: Vars) => string): Promise<Parsed> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const sheet = book.Sheets["Data"] ?? book.Sheets[book.SheetNames[0]];
  const table = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: false });
  if (!table.length) throw new Error(t("The file is empty"));
  const headers = (table[0] as unknown[]).map((h) => String(h ?? "").trim());
  const keys = headers.map((h) => headerToKey(spec, h));
  const unknownHeaders = headers.filter((h, i) => h && !keys[i]);
  const missing = spec.columns.filter((c) => c.required && !keys.includes(c.key)).map((c) => c.header);
  if (missing.length) throw new Error(t("Missing required column(s): {columns}. Use the downloaded template.", { columns: missing.join(", ") }));
  let skippedExample = false;
  const rows = table.slice(1).map((line) => {
    const row: Record<string, unknown> = {};
    keys.forEach((key, i) => {
      if (!key) return;
      const column = spec.columns.find((c) => c.key === key)!;
      let value = (line as unknown[])[i];
      if (column.type === "date") value = toIsoDate(value);
      if (column.type === "number" && typeof value === "string") value = value.replace(/[,\s]/g, "").replace(/^pkr/i, "");
      row[key] = value;
    });
    return row;
  }).filter((row) => Object.values(row).some((v) => String(v ?? "").trim() !== ""))
    .filter((row) => {
      const isExample = spec.columns.every((c) => String(row[c.key] ?? "") === String(c.type === "date" ? c.example : c.example));
      if (isExample) skippedExample = true;
      return !isExample;
    });
  if (!rows.length) throw new Error(skippedExample ? t("Only the example row was found — add your own rows below the header.") : t("No data rows found under the header row."));
  return { fileName: file.name, rows, unknownHeaders, skippedExample };
}

async function downloadErrors(spec: ImportSpec, parsed: Parsed, results: RowResult[]) {
  const XLSX = await import("xlsx");
  const failed = results.filter((r) => r.status === "error");
  const sheet = XLSX.utils.aoa_to_sheet([
    [...spec.columns.map((c) => `${c.header}${c.required ? " *" : ""}`), "Errors"],
    ...failed.map((r) => [...spec.columns.map((c) => (parsed.rows[r.row - 2]?.[c.key] ?? "") as string), r.errors.join("; ")]),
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
  const [busy, setBusy] = useState<"" | "reading" | "checking" | "importing">("");
  const [filter, setFilter] = useState<"all" | RowResult["status"]>("all");
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(10);
  const [dragging, setDragging] = useState(false);
  const [info, setInfo] = useState<{ history: HistoryRow[]; count: number }>({ history: [], count: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const loadInfo = useCallback(async () => {
    try { setInfo(await api.get(`/api/import/${resource}`)); } catch { /* shown elsewhere */ }
  }, [resource]);
  useEffect(() => { const timer = setTimeout(loadInfo, 0); return () => clearTimeout(timer); }, [loadInfo]);

  function reset() { setParsed(null); setPreview(null); setDone(null); setFilter("all"); setPage(1); setDuplicates(""); if (inputRef.current) inputRef.current.value = ""; }
  function chooseResource(next: ImportResource) { setResource(next); reset(); }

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
    try { const result = await parseFile(file, spec, t); setParsed(result); await validate(result, duplicates); }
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

  return <div className="space-y-5">
    <header>
      <p className="text-[11px] font-black uppercase tracking-[.14em] text-[#ef6c3b]">{t("Settings")}</p>
      <h2 className="mt-1 text-2xl font-black tracking-[-.04em] text-[#102d27]">{t("Upload from Excel")}</h2>
      <p className="mt-1 text-sm text-[#789088]">{t("Download the Excel template, fill it, upload it, check the rows, then save all at once.")}</p>
    </header>

    {/* Step 1 */}
    <section className="rounded-[20px] border border-[#dce8e3] bg-white p-5 shadow-[0_8px_26px_rgba(15,84,72,.05)]">
      <StepTitle n={1} title={t("Choose what to import")} />
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {(Object.values(IMPORT_SPECS)).map((s) => { const Icon = icons[s.resource]; const active = s.resource === resource; return (
          <button key={s.resource} onClick={() => chooseResource(s.resource)} className={cn("flex items-start gap-3 rounded-2xl border p-4 text-start transition", active ? "border-[#0f5448] bg-[#edf7f4] ring-4 ring-[#0f5448]/10" : "border-[#dce8e3] hover:border-[#9ebdb2]")}>
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", active ? "bg-[#0f5448] text-white" : "bg-[#f2f7f5] text-[#0f5448]")}><Icon size={20} /></span>
            <span className="min-w-0"><span className="block font-black text-[#153d34]">{t(s.label)}</span><span className="mt-0.5 block text-xs text-[#789088]">{t(s.description)}</span>{active && <span className="mt-1 block text-[11px] font-bold text-[#0f5448]">{t("{count} already saved", { count: info.count.toLocaleString() })}</span>}</span>
          </button>
        ); })}
      </div>
    </section>

    {/* Step 2 */}
    <section className="rounded-[20px] border border-[#dce8e3] bg-white p-5 shadow-[0_8px_26px_rgba(15,84,72,.05)]">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <StepTitle n={2} title={t("Download & fill the {item} template", { item: t(spec.label).toLowerCase() })} />
        <button onClick={() => downloadTemplate(spec).catch(() => toast.error(t("Could not create the template")))} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#0f5448] px-4 text-sm font-black text-white hover:bg-[#0b4239]"><Download size={16} />{t("Download {item} template (.xlsx)", { item: t(spec.label) })}</button>
      </div>      <div className="mt-4 overflow-x-auto rounded-xl border border-[#edf2ef]">
        <table className="w-full min-w-[720px] text-start text-xs">
          <thead><tr className="bg-[#f7faf9] text-[10px] font-black uppercase tracking-[.08em] text-[#89a099]"><th className="px-3 py-2.5">{t("Column")}</th><th className="px-3 py-2.5">{t("Required")}</th><th className="px-3 py-2.5">{t("Example")}</th><th className="px-3 py-2.5">{t("Rules")}</th></tr></thead>
          <tbody className="divide-y divide-[#edf2ef]">{spec.columns.map((c) => <tr key={c.key}><td className="keep-ltr px-3 py-2 font-bold text-[#153d34]" dir="ltr">{c.header}</td><td className="px-3 py-2">{c.required ? <Badge tone="warning">{t("Required")}</Badge> : <span className="text-[#8ba099]">{t("Optional")}</span>}</td><td className="px-3 py-2 font-mono text-[#54736b]">{String(c.example)}</td><td className="px-3 py-2 text-[#6e8880]">{c.options ? `${t(c.help)} (${c.options.join(" / ")})` : t(c.help)}</td></tr>)}</tbody>
        </table>
      </div>
    </section>

    {/* Step 3 */}
    <section className="rounded-[20px] border border-[#dce8e3] bg-white p-5 shadow-[0_8px_26px_rgba(15,84,72,.05)]">
      <StepTitle n={3} title={t("Upload, review and import")} />
      {!parsed ? (
        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}
          className={cn("mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition", dragging ? "border-[#0f5448] bg-[#edf7f4]" : "border-[#cfdcd7] hover:border-[#9ebdb2] hover:bg-[#f9fbfa]")}
        >
          {busy ? <RefreshCw size={30} className="animate-spin text-[#0f5448]" /> : <UploadCloud size={34} className="text-[#0f5448]" />}
          <p className="mt-3 text-sm font-black text-[#153d34]">{busy ? t("Reading and checking your file…") : t("Drop your filled {item} template here, or click to choose", { item: t(spec.label).toLowerCase() })}</p>
          <p className="mt-1 text-xs text-[#8ba099]">{t("Excel (.xlsx, .xls) or CSV · up to 5,000 rows")}</p>
          <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#f7faf9] px-4 py-3 text-sm">
            <FileSpreadsheet size={18} className="text-[#0f5448]" /><b className="text-[#153d34]">{parsed.fileName}</b><span className="text-[#789088]">· {t("{count} rows", { count: parsed.rows.length.toLocaleString() })}</span>
            {parsed.skippedExample && <span className="text-xs text-[#789088]">· {t("example row ignored")}</span>}
            {parsed.unknownHeaders.length > 0 && <span className="text-xs text-amber-700">· {t("columns not used: {columns}", { columns: parsed.unknownHeaders.join(", ") })}</span>}
            <button onClick={reset} className="ms-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-[#df5d2d] hover:bg-orange-50"><X size={13} />{t("Choose another file")}</button>
          </div>

          {preview && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {([["all", "Rows in file", preview.summary.total, "bg-[#f2f7f5] text-[#153d34]"], ["new", done ? "Created" : "New", preview.summary.created, "bg-emerald-50 text-emerald-700"], ["update", done ? "Updated" : "Will update", preview.summary.updated, "bg-sky-50 text-sky-700"], ["skip", "Already saved (skip)", preview.summary.skipped, "bg-slate-50 text-slate-600"], ["error", "Errors", preview.summary.failed, "bg-rose-50 text-rose-700"]] as const).map(([key, label, value, tone]) =>
              <button key={key} onClick={() => { setFilter(key); setPage(1); }} className={cn("rounded-xl p-3 text-start transition", tone, filter === key && "ring-2 ring-[#0f5448]")}><p className="text-[11px] font-bold opacity-80">{t(label)}</p><p className="mt-1 text-2xl font-black">{value.toLocaleString()}</p></button>)}
          </div>}

          {!done && <fieldset className="rounded-xl border border-[#dce8e3] p-4">
            <legend className="px-1 text-sm font-black text-[#153d34]">{t("If this {item} is already saved…", { item: t(spec.singular) })}</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {([["skip", "Skip it", "Keep the saved one as it is."], ["update", "Update it", "Replace with values from the file (empty cells stay the same)."]] as const).map(([value, title, text]) =>
                <label key={value} className={cn("flex cursor-pointer gap-3 rounded-xl border p-3 transition", duplicates === value ? "border-[#0f5448] bg-[#edf7f4]" : "border-[#dce8e3] hover:bg-[#f9fbfa]")}>
                  <input type="radio" name="duplicates" checked={duplicates === value} onChange={() => { setDuplicates(value); validate(parsed, value); }} className="mt-1 accent-[#0f5448]" />
                  <span><span className="block text-sm font-bold text-[#153d34]">{t(title)}</span><span className="block text-xs text-[#789088]">{t(text)}</span></span>
                </label>)}
            </div>
            {!duplicates && <p className="mt-2 text-xs text-[#a07a2a]">{t("Choose one option to enable the import button.")}</p>}
          </fieldset>}

          {preview && <div className="overflow-hidden rounded-xl border border-[#edf2ef]">
            <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-start text-sm">
              <thead><tr className="bg-[#f7faf9] text-[10px] font-black uppercase tracking-[.08em] text-[#89a099]"><th className="px-4 py-2.5">{t("Excel row")}</th><th className="px-4 py-2.5">{t(spec.uniqueLabel)}</th><th className="px-4 py-2.5">{resource === "vehicles" ? t("Brand") : t("Name")}</th><th className="px-4 py-2.5">{t("Result")}</th><th className="px-4 py-2.5">{t("Details")}</th></tr></thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {paginate(rows, page, pageSize).map((r) => <tr key={r.row} className={r.status === "error" ? "bg-rose-50/40" : ""}>
                  <td className="px-4 py-2.5 font-mono text-xs text-[#789088]">{r.row}</td>
                  <td className="px-4 py-2.5 font-bold text-[#153d34]">{r.key || "—"}</td>
                  <td className="px-4 py-2.5 text-[#46675e]">{String(parsed.rows[r.row - 2]?.[nameKey] ?? "—")}</td>
                  <td className="px-4 py-2.5"><Badge tone={statusMeta[r.status].tone}>{done && r.status === "new" ? t("Created") : done && r.status === "update" ? t("Updated") : t(statusMeta[r.status].label)}</Badge></td>
                  <td className="px-4 py-2.5 text-xs text-[#6e8880]">{r.errors.length ? <ul className="space-y-0.5">{r.errors.map((e) => <li key={e} className={r.status === "error" ? "text-rose-700" : ""}>• {e}</li>)}</ul> : t("Ready")}</td>
                </tr>)}
                {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-sm text-[#789088]">{t("No rows in this view.")}</td></tr>}
              </tbody>
            </table></div>
            <Pagination page={page} pageSize={pageSize} total={rows.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
          </div>}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {preview && preview.summary.failed > 0 && <button onClick={() => downloadErrors(spec, parsed, preview.results)} className="inline-flex h-11 items-center gap-2 rounded-xl border border-rose-200 px-4 text-sm font-bold text-rose-700 hover:bg-rose-50"><AlertTriangle size={16} />{t("Download rows with errors")}</button>}
            {done
              ? <button onClick={reset} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0f5448] px-5 text-sm font-black text-white"><CheckCircle2 size={16} />{t("Import another file")}</button>
              : <button disabled={!duplicates || !importable || busy !== ""} onClick={commit} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#ef6c3b] px-5 text-sm font-black text-white transition hover:bg-[#db5729] disabled:opacity-50">{busy ? <RefreshCw size={16} className="animate-spin" /> : <UploadCloud size={16} />}{busy === "checking" ? t("Checking…") : busy === "importing" ? t("Importing…") : t("Import {count} {item}", { count: importable.toLocaleString(), item: t(spec.label).toLowerCase() })}</button>}
          </div>
        </div>
      )}
    </section>

    {/* History */}
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-[20px] border border-[#dce8e3] bg-white shadow-[0_8px_26px_rgba(15,84,72,.05)]">
      <header className="flex items-center gap-2 border-b border-[#edf2ef] px-5 py-4"><History size={17} className="text-[#0f5448]" /><h3 className="font-black text-[#153d34]">{t("Recent {item} imports", { item: t(spec.label).toLowerCase() })}</h3></header>
      {info.history.length ? <ul className="divide-y divide-[#edf2ef]">{info.history.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
        <span className="font-bold text-[#153d34]">{h.metadata.file ?? t("Upload")}</span>
        <span className="text-xs text-[#789088]">{new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(h.created_at))} · {h.actor_name ?? "—"}</span>
        <span className="ms-auto flex gap-2 text-xs"><Badge tone="success">{t("{count} created", { count: h.metadata.created })}</Badge><Badge tone="info">{t("{count} updated", { count: h.metadata.updated })}</Badge><Badge>{t("{count} skipped", { count: h.metadata.skipped })}</Badge>{h.metadata.failed > 0 && <Badge tone="danger">{t("{count} failed", { count: h.metadata.failed })}</Badge>}</span>
      </li>)}</ul> : <p className="px-5 py-8 text-center text-sm text-[#789088]">{t("No {item} imported yet.", { item: t(spec.label).toLowerCase() })}</p>}
    </motion.section>
  </div>;
}

function StepTitle({ n, title }: { n: number; title: string }) {
  return <h3 className="flex items-center gap-3 text-base font-black text-[#153d34]"><span className="grid size-7 place-items-center rounded-full bg-[#ef6c3b] text-xs font-black text-white">{n}</span>{title}</h3>;
}
