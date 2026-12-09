import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { audit, requirePermission } from "@/lib/server/auth";
import { createSchemaFor } from "@/lib/server/crm";
import { IMPORT_SPECS, isImportResource, type ImportResource } from "@/lib/import-spec";

const bodySchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1, "The file has no data rows").max(5000, "Upload at most 5,000 rows at a time"),
  commit: z.boolean().default(false),
  duplicates: z.enum(["skip", "update"]).default("skip"),
  file_name: z.string().max(200).optional(),
});

const tables: Record<ImportResource, string> = { clients: "clients", vehicles: "vehicles", drivers: "drivers" };
type RowResult = { row: number; key: string; status: "new" | "update" | "skip" | "error"; errors: string[] };
type Context = { params: Promise<{ resource: string }> };

/**
 * Import history (from the audit log) and saved-record counts for every import type.
 * `?export=1` returns the saved records in the template's columns, so they can be edited in Excel and imported back with "Update".
 */
export async function GET(request: Request, { params }: Context) {
  try {
    const { resource } = await params;
    if (!isImportResource(resource)) return Response.json({ error: "Unknown import type" }, { status: 404 });
    const user = await requirePermission("data.import");
    const spec = IMPORT_SPECS[resource];
    if (new URL(request.url).searchParams.get("export") === "1") {
      // Dates as YYYY-MM-DD text, numbers as plain numbers: the same shape the template expects.
      const select = spec.columns.map((c) => c.type === "date" ? `${c.key}::text AS ${c.key}` : c.type === "number" ? `${c.key}::float8 AS ${c.key}` : c.key).join(", ");
      const rows = await db().query(`SELECT ${select} FROM ${tables[resource]} WHERE organization_id = $1 ORDER BY ${spec.uniqueKey}`, [user.organizationId]);
      return ok({ rows: rows.rows });
    }
    const [history, counts] = await Promise.all([
      db().query(
        `SELECT a.id, a.action, a.metadata, a.created_at, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
         WHERE a.organization_id = $1 AND a.action = $2 ORDER BY a.created_at DESC LIMIT 10`,
        [user.organizationId, `import.${resource}`],
      ),
      db().query(`SELECT (SELECT COUNT(*) FROM clients WHERE organization_id = $1)::int AS clients,
          (SELECT COUNT(*) FROM vehicles WHERE organization_id = $1)::int AS vehicles,
          (SELECT COUNT(*) FROM drivers WHERE organization_id = $1)::int AS drivers`, [user.organizationId]),
    ]);
    const all = counts.rows[0] as Record<ImportResource, number>;
    return ok({ history: history.rows, count: all[resource], counts: all });
  } catch (error) { return apiError(error); }
}

/** Validate (commit=false) or import (commit=true) rows already mapped to field keys by the browser. */
export async function POST(request: Request, { params }: Context) {
  try {
    const { resource } = await params;
    if (!isImportResource(resource)) return Response.json({ error: "Unknown import type" }, { status: 404 });
    const user = await requirePermission("data.import");
    const orgId = user.organizationId;
    const input = bodySchema.parse(await request.json());
    const spec = IMPORT_SPECS[resource];
    const schema = createSchemaFor(resource);
    const keyOf = (row: Record<string, unknown>) => String(row[spec.uniqueKey] ?? "").trim();

    // Existing records for duplicate detection (case-insensitive).
    const existing = await db().query(`SELECT id, ${spec.uniqueKey} AS key${resource === "drivers" ? ", license_number" : ""} FROM ${tables[resource]} WHERE organization_id = $1`, [orgId]);
    const byKey = new Map(existing.rows.map((r) => [String(r.key).toLowerCase(), r]));
    const licenceOwner = new Map(resource === "drivers" ? existing.rows.map((r) => [String(r.license_number).toLowerCase(), String(r.key).toLowerCase()]) : []);

    const seenKeys = new Set<string>(); const seenLicences = new Set<string>();
    const results: RowResult[] = [];
    const valid: { row: number; data: Record<string, unknown>; update: boolean }[] = [];

    input.rows.forEach((raw, index) => {
      const rowNumber = index + 2; // header is row 1 in the sheet
      // Blank cells mean "not provided" so schema defaults apply.
      const cleaned = Object.fromEntries(Object.entries(raw).filter(([key, value]) => spec.columns.some((c) => c.key === key) && value !== null && value !== undefined && String(value).trim() !== "").map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
      const key = keyOf(cleaned);
      const errors: string[] = [];
      for (const column of spec.columns) if (column.required && cleaned[column.key] === undefined) errors.push(`${column.header} is required`);
      for (const column of spec.columns) if (column.type === "enum" && cleaned[column.key] !== undefined && !column.options!.includes(String(cleaned[column.key]).toLowerCase())) errors.push(`${column.header} must be one of: ${column.options!.join(", ")}`);
      for (const column of spec.columns) if (column.type === "enum" && cleaned[column.key] !== undefined) cleaned[column.key] = String(cleaned[column.key]).toLowerCase();
      const parsed = schema.safeParse(cleaned);
      if (!parsed.success) for (const issue of parsed.error.issues) {
        const column = spec.columns.find((c) => c.key === issue.path[0]);
        const header = column?.header ?? String(issue.path[0]);
        // Plain-language messages for people fixing a spreadsheet.
        const message = column?.type === "number" && issue.code === "invalid_type" ? `${header} must be a number (no commas or text)`
          : column?.type === "number" ? `${header}: ${issue.message.replace(/^Too (small|big): expected number to be /, "must be ")}`
          : column?.type === "date" ? `${header} must be a date like 2027-01-15`
          : column?.type === "email" ? `${header} must be a valid email address`
          : `${header} ${issue.message.replace(/^Too small: expected string to have >=(\d+) characters?$/, "must be at least $1 characters").replace(/^Too big: expected string to have <=(\d+) characters?$/, "must be at most $1 characters")}`;
        if (!errors.some((e) => e.startsWith(header))) errors.push(message);
      }
      const lowerKey = key.toLowerCase();
      if (key && seenKeys.has(lowerKey)) errors.push(`${spec.uniqueLabel} "${key}" appears more than once in this file`);
      if (resource === "drivers" && cleaned.license_number) {
        const licence = String(cleaned.license_number).toLowerCase();
        if (seenLicences.has(licence)) errors.push(`Licence number "${cleaned.license_number}" appears more than once in this file`);
        const owner = licenceOwner.get(licence);
        if (owner && owner !== lowerKey) errors.push(`Licence number "${cleaned.license_number}" already belongs to driver ${owner.toUpperCase()}`);
        seenLicences.add(licence);
      }
      if (key) seenKeys.add(lowerKey);
      if (errors.length) { results.push({ row: rowNumber, key, status: "error", errors }); return; }
      const exists = byKey.has(lowerKey);
      if (exists && input.duplicates === "skip") { results.push({ row: rowNumber, key, status: "skip", errors: [`${spec.uniqueLabel} already exists — skipped`] }); return; }
      results.push({ row: rowNumber, key, status: exists ? "update" : "new", errors: [] });
      // For updates only send the columns the user actually filled, so blanks don't wipe data.
      valid.push({ row: rowNumber, data: exists ? Object.fromEntries(Object.keys(cleaned).map((k) => [k, (parsed.data as Record<string, unknown>)[k]])) : parsed.data as Record<string, unknown>, update: exists });
    });

    const summary = { total: input.rows.length, created: results.filter((r) => r.status === "new").length, updated: results.filter((r) => r.status === "update").length, skipped: results.filter((r) => r.status === "skip").length, failed: results.filter((r) => r.status === "error").length };
    if (!input.commit || !valid.length) return ok({ committed: false, summary, results });

    await transaction(async (client) => {
      for (const item of valid) {
        const entries = Object.entries(item.data).filter(([, v]) => v !== undefined);
        if (item.update) {
          const sets = entries.filter(([k]) => k !== spec.uniqueKey);
          if (!sets.length) continue;
          await client.query(
            `UPDATE ${tables[resource]} SET ${sets.map(([k], i) => `${k} = $${i + 1}`).join(", ")} WHERE organization_id = $${sets.length + 1} AND lower(${spec.uniqueKey}) = lower($${sets.length + 2})`,
            [...sets.map(([, v]) => v), orgId, item.data[spec.uniqueKey]],
          );
        } else {
          await client.query(
            `INSERT INTO ${tables[resource]} (organization_id, ${entries.map(([k]) => k).join(", ")}) VALUES ($1, ${entries.map((_, i) => `$${i + 2}`).join(", ")})`,
            [orgId, ...entries.map(([, v]) => v)],
          );
        }
      }
    });
    await audit(user, `import.${resource}`, resource, null, { ...summary, file: input.file_name ?? null, duplicates: input.duplicates });
    return ok({ committed: true, summary, results });
  } catch (error) { return apiError(error); }
}
