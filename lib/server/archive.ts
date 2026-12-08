import "server-only";
import type { PoolClient } from "pg";
import { HttpError } from "./api";
import { db, transaction } from "./db";

/**
 * Archive (recycle bin). Deleting moves the row — and the rows the database would delete with it — into
 * archived_records; restoring puts everything back and re-links rows whose pointer was cleared.
 * Nothing else in the app has to know about archived rows, because they are no longer in their tables.
 */
type Spec = {
  table: string;
  permission: string;
  /** Rows deleted together with this one (ON DELETE CASCADE): table + column pointing here. */
  children: { table: string; column: string }[];
  /** Rows whose pointer is cleared (ON DELETE SET NULL): re-linked on restore. */
  links: { table: string; column: string }[];
  label: (row: Record<string, unknown>) => string;
};

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));

export const ARCHIVE: Record<string, Spec> = {
  client: { table: "clients", permission: "nav.clients", children: [], links: [], label: (r) => `${text(r.name)}${r.code ? ` (${text(r.code)})` : ""}` },
  driver: { table: "drivers", permission: "nav.drivers", children: [], links: [{ table: "compliance_incidents", column: "driver_id" }], label: (r) => `${text(r.name)}${r.employee_code ? ` (${text(r.employee_code)})` : ""}` },
  vehicle: {
    table: "vehicles", permission: "nav.fleet", children: [],
    links: [{ table: "trip_expenses", column: "vehicle_id" }, { table: "compliance_incidents", column: "vehicle_id" }],
    label: (r) => text(r.registration_number),
  },
  invoice: {
    table: "invoices", permission: "nav.invoices",
    children: [{ table: "invoice_items", column: "invoice_id" }, { table: "invoice_payment_receipts", column: "invoice_id" }, { table: "invoice_payments", column: "invoice_id" }],
    links: [], label: (r) => text(r.invoice_number),
  },
  maintenance: { table: "maintenance_work_orders", permission: "nav.maintenance", children: [], links: [{ table: "trip_expenses", column: "maintenance_id" }], label: (r) => `${text(r.work_order_number)}${r.title ? ` · ${text(r.title)}` : ""}` },
  shipment: {
    table: "shipments", permission: "nav.shipments",
    children: [{ table: "shipment_events", column: "shipment_id" }],
    links: [{ table: "trip_expenses", column: "shipment_id" }, { table: "compliance_incidents", column: "shipment_id" }],
    label: (r) => `${text(r.shipment_number)}${r.origin_city ? ` · ${text(r.origin_city)} → ${text(r.destination_city)}` : ""}`,
  },
  expense: { table: "trip_expenses", permission: "nav.expenses", children: [{ table: "trip_expense_slips", column: "expense_id" }], links: [], label: (r) => `${text(r.expense_number)} · ${text(r.category)} · Rs ${Number(r.amount ?? 0).toLocaleString("en-PK")}` },
};
export type ArchiveEntity = keyof typeof ARCHIVE;
export const isArchiveEntity = (value: string): value is ArchiveEntity => value in ARCHIVE;

/** Columns that can be written (generated columns such as invoices.total_amount are skipped). */
const columnCache = new Map<string, string[]>();
async function writableColumns(client: PoolClient, table: string) {
  if (!columnCache.has(table)) {
    const result = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND is_generated = 'NEVER' ORDER BY ordinal_position`, [table]);
    columnCache.set(table, result.rows.map((row) => `"${row.column_name}"`));
  }
  return columnCache.get(table)!;
}

/**
 * Move one record to the archive inside the caller's transaction. Returns the archive id, or null when the record
 * does not exist. Records still used elsewhere (e.g. a customer with bookings) fail with the usual "still in use" error.
 */
export async function archiveRecord(client: PoolClient, entity: ArchiveEntity, organizationId: string, id: string, actorId: string | null) {
  const spec = ARCHIVE[entity];
  const found = await client.query(`SELECT to_jsonb(t) AS row FROM ${spec.table} t WHERE id = $1 AND organization_id = $2 FOR UPDATE`, [id, organizationId]);
  if (!found.rowCount) return null;
  const row = found.rows[0].row as Record<string, unknown>;
  const children: Record<string, unknown[]> = {};
  for (const child of spec.children) {
    const rows = await client.query(`SELECT to_jsonb(c) AS row FROM ${child.table} c WHERE ${child.column} = $1`, [id]);
    if (rows.rowCount) children[`${child.table}.${child.column}`] = rows.rows.map((r) => r.row);
  }
  const links: Record<string, string[]> = {};
  for (const link of spec.links) {
    const rows = await client.query(`SELECT id FROM ${link.table} WHERE ${link.column} = $1`, [id]);
    if (rows.rowCount) links[`${link.table}.${link.column}`] = rows.rows.map((r) => r.id);
  }
  const saved = await client.query(
    `INSERT INTO archived_records (organization_id, entity_type, entity_id, label, data, children, links, archived_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [organizationId, entity, id, spec.label(row).slice(0, 300) || entity, JSON.stringify(row), JSON.stringify(children), JSON.stringify(links), actorId],
  );
  await client.query(`DELETE FROM ${spec.table} WHERE id = $1 AND organization_id = $2`, [id, organizationId]);
  return saved.rows[0].id as string;
}

/** Shortcut when the caller has no transaction of its own. */
export function archiveOne(entity: ArchiveEntity, organizationId: string, id: string, actorId: string | null) {
  return transaction((client) => archiveRecord(client, entity, organizationId, id, actorId));
}

/** Put an archived record (and what was deleted with it) back exactly as it was. */
export async function restoreRecord(organizationId: string, archiveId: string) {
  return transaction(async (client) => {
    const found = await client.query(
      "SELECT entity_type, entity_id, label, data, children, links FROM archived_records WHERE id = $1 AND organization_id = $2 FOR UPDATE",
      [archiveId, organizationId]);
    if (!found.rowCount) throw new HttpError("This record is no longer in the archive", 404);
    const archived = found.rows[0];
    if (!isArchiveEntity(archived.entity_type)) throw new HttpError("This record type cannot be restored");
    const spec = ARCHIVE[archived.entity_type];
    try {
      const columns = (await writableColumns(client, spec.table)).join(", ");
      await client.query(`INSERT INTO ${spec.table} (${columns}) SELECT ${columns} FROM jsonb_populate_record(NULL::${spec.table}, $1::jsonb)`, [JSON.stringify(archived.data)]);
      for (const child of spec.children) {
        const rows = (archived.children as Record<string, unknown[]>)[`${child.table}.${child.column}`];
        if (!rows?.length) continue;
        const childColumns = (await writableColumns(client, child.table)).join(", ");
        await client.query(`INSERT INTO ${child.table} (${childColumns}) SELECT ${childColumns} FROM jsonb_populate_recordset(NULL::${child.table}, $1::jsonb)`, [JSON.stringify(rows)]);
      }
      for (const link of spec.links) {
        const ids = (archived.links as Record<string, string[]>)[`${link.table}.${link.column}`];
        if (ids?.length) await client.query(`UPDATE ${link.table} SET ${link.column} = $1 WHERE id = ANY($2::uuid[]) AND ${link.column} IS NULL`, [archived.entity_id, ids]);
      }
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505") throw new HttpError(`Cannot restore ${archived.label}: a record with the same number or name was added after it was deleted. Change that record first.`);
      if (code === "23503") throw new HttpError(`Cannot restore ${archived.label}: something it belongs to was deleted too. Restore that first.`);
      throw error;
    }
    await client.query("DELETE FROM archived_records WHERE id = $1", [archiveId]);
    return { entity_type: archived.entity_type as ArchiveEntity, entity_id: archived.entity_id as string, label: archived.label as string };
  });
}

/** Archive list for Settings → Archive; old entries (over 30 days) are removed on the way. */
export async function listArchive(organizationId: string, options: { entity?: string | null; q?: string | null; limit: number; offset: number }) {
  await db().query("DELETE FROM archived_records WHERE organization_id = $1 AND expires_at < now()", [organizationId]);
  const values: unknown[] = [organizationId];
  const where = ["a.organization_id = $1"];
  if (options.entity && isArchiveEntity(options.entity)) { values.push(options.entity); where.push(`a.entity_type = $${values.length}`); }
  if (options.q) { values.push(`%${options.q}%`); where.push(`(a.label ILIKE $${values.length} OR u.name ILIKE $${values.length})`); }
  const sqlWhere = where.join(" AND ");
  const [rows, total] = await Promise.all([
    db().query(
      `SELECT a.id, a.entity_type, a.entity_id, a.label, a.archived_at, a.expires_at, u.name AS archived_by_name,
         GREATEST(0, CEIL(EXTRACT(EPOCH FROM (a.expires_at - now())) / 86400))::int AS days_left,
         (SELECT COALESCE(SUM(jsonb_array_length(value)), 0) FROM jsonb_each(a.children))::int AS related_rows
       FROM archived_records a LEFT JOIN users u ON u.id = a.archived_by
       WHERE ${sqlWhere} ORDER BY a.archived_at DESC LIMIT ${options.limit} OFFSET ${options.offset}`, values),
    db().query(`SELECT COUNT(*)::int AS n FROM archived_records a LEFT JOIN users u ON u.id = a.archived_by WHERE ${sqlWhere}`, values),
  ]);
  return { rows: rows.rows, total: total.rows[0].n as number };
}

/** Delete an archived record forever. */
export async function purgeArchived(organizationId: string, archiveId: string) {
  const result = await db().query("DELETE FROM archived_records WHERE id = $1 AND organization_id = $2 RETURNING entity_type, entity_id, label", [archiveId, organizationId]);
  if (!result.rowCount) throw new HttpError("This record is no longer in the archive", 404);
  return result.rows[0] as { entity_type: string; entity_id: string; label: string };
}

/** Which archive entry (if any) the caller may restore: archive managers always; others only for pages they can use. */
export async function archiveEntityOf(organizationId: string, archiveId: string) {
  const result = await db().query("SELECT entity_type FROM archived_records WHERE id = $1 AND organization_id = $2", [archiveId, organizationId]);
  return (result.rows[0]?.entity_type as string | undefined) ?? null;
}
