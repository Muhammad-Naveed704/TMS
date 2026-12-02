import "server-only";
import type { PoolClient } from "pg";
import { db } from "./db";

type Queryable = Pick<PoolClient, "query">;

/** Tables/columns that get automatic per-company codes (whitelist: these names go into SQL). */
const CODE_TARGETS = {
  "clients.code": { table: "clients", column: "code" },
  "drivers.employee_code": { table: "drivers", column: "employee_code" },
  "invoices.invoice_number": { table: "invoices", column: "invoice_number" },
  "maintenance_work_orders.work_order_number": { table: "maintenance_work_orders", column: "work_order_number" },
  "invoice_payments.receipt_number": { table: "invoice_payments", column: "receipt_number" },
} as const;
export type CodeTarget = keyof typeof CODE_TARGETS;

/**
 * Next code like CL-0001, DRV-0012, INV-2026-0003 for one company.
 * Takes the highest number already used with this prefix (codes typed by hand in another style are ignored).
 * Callers retry on a unique-violation (23505) in case two people save at the same moment.
 */
export async function nextCode(target: CodeTarget, organizationId: string, prefix: string, digits = 4, client: Queryable = db()) {
  const { table, column } = CODE_TARGETS[target];
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const result = await client.query(
    `SELECT COALESCE(MAX(substring(${column} FROM $2)::bigint), 0) + 1 AS n FROM ${table} WHERE organization_id = $1 AND ${column} ~ $3`,
    [organizationId, `^${escaped}-(\\d+)$`, `^${escaped}-\\d{1,15}$`],
  );
  return `${prefix}-${String(result.rows[0].n).padStart(digits, "0")}`;
}

export function isUniqueViolation(error: unknown) {
  return (error as { code?: string } | null)?.code === "23505";
}
