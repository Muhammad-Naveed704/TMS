import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { audit, auditSnapshot, requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";
import { linkExpense } from "@/lib/server/expense-links";

const expenseSchema = z.object({
  vehicle_id: z.uuid().optional().nullable(),
  shipment_id: z.uuid().optional().nullable(),
  load_id: z.uuid().optional().nullable(),
  category: z.enum(["fuel", "maintenance", "toll", "driver", "insurance", "parking", "challan", "other"]),
  // Optional: an empty vendor is saved as the category name ("fuel" -> "Fuel").
  vendor: z.string().trim().max(160).optional().nullable(),
  amount: z.coerce.number().positive().max(100_000_000),
  status: z.enum(["paid", "pending", "rejected"]).default("paid"),
  liters: z.coerce.number().positive().max(100_000).optional().nullable(),
  incurred_at: z.iso.datetime(),
  receipt_number: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.expenses")).organizationId;
    const url = new URL(request.url);
    const period = Math.min(Math.max(Number(url.searchParams.get("period") ?? 90), 7), 365);
    const q = url.searchParams.get("q")?.trim();
    const category = url.searchParams.get("category");
    const status = url.searchParams.get("status");
    const sort = url.searchParams.get("sort") ?? "newest";
    const dateRange = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
      .refine((range) => Boolean(range.from) === Boolean(range.to) && (!range.from || !range.to || range.from <= range.to), "Enter a valid date range")
      .parse({ from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined });
    const orderBy: Record<string, string> = {
      newest: "e.incurred_at DESC",
      oldest: "e.incurred_at ASC",
      amount_desc: "e.amount DESC, e.incurred_at DESC",
      amount_asc: "e.amount ASC, e.incurred_at DESC",
    };
    const order = orderBy[sort] ?? orderBy.newest;
    const values: unknown[] = dateRange.from ? [orgId, dateRange.from, dateRange.to] : [orgId, period];
    const dateFilter = dateRange.from
      ? "e.incurred_at >= $2::date AND e.incurred_at < ($3::date + INTERVAL '1 day')"
      : "e.incurred_at >= CURRENT_DATE - ($2::int - 1)";
    const summaryDateFilter = dateRange.from
      ? "incurred_at >= $2::date AND incurred_at < ($3::date + INTERVAL '1 day')"
      : "incurred_at >= CURRENT_DATE - ($2::int - 1)";
    const filters = ["e.organization_id = $1", dateFilter];
    if (q) { values.push(`%${q}%`); filters.push(`(e.expense_number ILIKE $${values.length} OR e.vendor ILIKE $${values.length} OR e.receipt_number ILIKE $${values.length} OR v.registration_number ILIKE $${values.length} OR e.shipment_id IN (SELECT id FROM shipments WHERE shipment_number ILIKE $${values.length}) OR e.load_id IN (SELECT id FROM loads WHERE load_number ILIKE $${values.length}))`); }
    if (category && category !== "all") { values.push(category); filters.push(`e.category = $${values.length}`); }
    if (status && status !== "all") { values.push(status); filters.push(`e.status = $${values.length}`); }
    const where = filters.join(" AND ");
    const paging = readPaging(url) ?? { page: 1, pageSize: 250, limit: 250, offset: 0 };
    const [summary, transactions, trend, breakdown, total, byVehicle, byStatus] = await Promise.all([
      // Spend totals follow the selected period (same window as the list) and leave out rejected expenses.
      // Waiting-for-approval totals cover all dates.
      db().query(`SELECT
        COALESCE(SUM(amount) FILTER (WHERE status <> 'rejected' AND ${summaryDateFilter}), 0) AS period_spend,
        COALESCE(SUM(amount) FILTER (WHERE category = 'fuel' AND status <> 'rejected' AND ${summaryDateFilter}), 0) AS fuel_cost,
        COALESCE(SUM(liters) FILTER (WHERE category = 'fuel' AND status <> 'rejected' AND ${summaryDateFilter}), 0) AS fuel_liters,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
        COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS pending_amount,
        COALESCE(ROUND(SUM(amount) FILTER (WHERE status <> 'rejected' AND ${summaryDateFilter}) / NULLIF((SELECT SUM(odometer_km) FROM vehicles WHERE organization_id = $1), 0), 2), 0) AS cost_per_km
        FROM trip_expenses WHERE organization_id = $1`, values.slice(0, dateRange.from ? 3 : 2)),
      db().query(`SELECT e.*, v.registration_number, v.make, v.model, s.shipment_number, l.load_number
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id LEFT JOIN shipments s ON s.id = e.shipment_id LEFT JOIN loads l ON l.id = e.load_id
        WHERE ${where} ORDER BY ${order} LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT to_char(date_trunc('month', e.incurred_at), 'Mon YYYY') AS label,
        date_trunc('month', e.incurred_at) AS bucket, SUM(e.amount) AS amount
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id
        WHERE ${where} GROUP BY bucket ORDER BY bucket`, values),
      db().query(`SELECT e.category, SUM(e.amount) AS amount
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id
        WHERE ${where} GROUP BY e.category ORDER BY amount DESC`, values),
      db().query(`SELECT COUNT(*)::int AS n FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id WHERE ${where}`, values),
      // Trucks that cost the most in the filtered period (rejected expenses left out).
      db().query(`SELECT v.id, v.registration_number, SUM(e.amount) AS amount, COUNT(*)::int AS count
        FROM trip_expenses e JOIN vehicles v ON v.id = e.vehicle_id
        WHERE ${where} AND e.status <> 'rejected' GROUP BY v.id, v.registration_number ORDER BY amount DESC LIMIT 6`, values),
      db().query(`SELECT e.status, SUM(e.amount) AS amount, COUNT(*)::int AS count
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id
        WHERE ${where} GROUP BY e.status`, values),
    ]);
    const selectedPeriod = dateRange.from
      ? Math.floor((Date.parse(dateRange.to!) - Date.parse(dateRange.from)) / 86_400_000) + 1
      : period;
    return ok({ summary: summary.rows[0], transactions: transactions.rows, total: total.rows[0].n, page: paging.page, pageSize: paging.pageSize, trend: trend.rows, breakdown: breakdown.rows, by_vehicle: byVehicle.rows, by_status: byStatus.rows, period: selectedPeriod });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("nav.expenses");
    const orgId = actor.organizationId;
    const input = expenseSchema.parse(await request.json());
    const expenseNumber = `EXP-${new Date().getFullYear()}-${`${Date.now()}`.slice(-7)}`;
    // Truck without a trip → the trip it was on that day; trip without a truck → its truck.
    const link = await linkExpense(orgId, input);
    input.vehicle_id = link.vehicle_id; input.load_id = link.load_id;
    const result = await db().query(`INSERT INTO trip_expenses
      (organization_id, expense_number, vehicle_id, shipment_id, load_id, category, vendor, amount, status, liters, incurred_at, receipt_number, notes, created_by, approved_by, approved_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
        CASE WHEN $9 = 'pending' THEN NULL ELSE $14::uuid END, CASE WHEN $9 = 'pending' THEN NULL ELSE now() END) RETURNING *`,
      [orgId, expenseNumber, input.vehicle_id ?? null, input.shipment_id ?? null, input.load_id ?? null, input.category, input.vendor || input.category.charAt(0).toUpperCase() + input.category.slice(1), input.amount, input.status, input.liters ?? null, input.incurred_at, input.receipt_number || null, input.notes || null, actor.id]);
    await audit(actor, "expense.created", "expense", result.rows[0].id, { record: auditSnapshot(result.rows[0]), ...(link.auto_load_number ? { auto_linked_trip: link.auto_load_number } : {}) });
    return created({ ...result.rows[0], auto_load_number: link.auto_load_number });
  } catch (error) { return apiError(error); }
}
