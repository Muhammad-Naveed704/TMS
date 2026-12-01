import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";

const expenseSchema = z.object({
  vehicle_id: z.uuid().optional().nullable(),
  shipment_id: z.uuid().optional().nullable(),
  load_id: z.uuid().optional().nullable(),
  category: z.enum(["fuel", "maintenance", "toll", "driver", "insurance", "parking", "other"]),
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
    const values: unknown[] = [orgId, period];
    const filters = ["e.organization_id = $1", "e.incurred_at >= CURRENT_DATE - ($2::int - 1)"];
    if (q) { values.push(`%${q}%`); filters.push(`(e.expense_number ILIKE $${values.length} OR e.vendor ILIKE $${values.length} OR e.receipt_number ILIKE $${values.length} OR v.registration_number ILIKE $${values.length} OR e.load_id IN (SELECT id FROM loads WHERE load_number ILIKE $${values.length}))`); }
    if (category && category !== "all") { values.push(category); filters.push(`e.category = $${values.length}`); }
    if (status && status !== "all") { values.push(status); filters.push(`e.status = $${values.length}`); }
    const where = filters.join(" AND ");
    const paging = readPaging(url) ?? { page: 1, pageSize: 250, limit: 250, offset: 0 };
    const [summary, transactions, trend, breakdown, total] = await Promise.all([
      // Spend totals follow the selected period (same window as the list) and leave out rejected expenses.
      // Waiting-for-approval totals cover all dates.
      db().query(`SELECT
        COALESCE(SUM(amount) FILTER (WHERE status <> 'rejected' AND incurred_at >= CURRENT_DATE - ($2::int - 1)), 0) AS period_spend,
        COALESCE(SUM(amount) FILTER (WHERE category = 'fuel' AND status <> 'rejected' AND incurred_at >= CURRENT_DATE - ($2::int - 1)), 0) AS fuel_cost,
        COALESCE(SUM(liters) FILTER (WHERE category = 'fuel' AND status <> 'rejected' AND incurred_at >= CURRENT_DATE - ($2::int - 1)), 0) AS fuel_liters,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
        COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS pending_amount,
        COALESCE(ROUND(SUM(amount) FILTER (WHERE status <> 'rejected' AND incurred_at >= CURRENT_DATE - ($2::int - 1)) / NULLIF((SELECT SUM(odometer_km) FROM vehicles WHERE organization_id = $1), 0), 2), 0) AS cost_per_km
        FROM trip_expenses WHERE organization_id = $1`, [orgId, period]),
      db().query(`SELECT e.*, v.registration_number, v.make, v.model, s.shipment_number, l.load_number
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id LEFT JOIN shipments s ON s.id = e.shipment_id LEFT JOIN loads l ON l.id = e.load_id
        WHERE ${where} ORDER BY e.incurred_at DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`, values),
      db().query(`SELECT to_char(date_trunc('month', e.incurred_at), 'Mon YYYY') AS label,
        date_trunc('month', e.incurred_at) AS bucket, SUM(e.amount) AS amount
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id
        WHERE ${where} GROUP BY bucket ORDER BY bucket`, values),
      db().query(`SELECT e.category, SUM(e.amount) AS amount
        FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id
        WHERE ${where} GROUP BY e.category ORDER BY amount DESC`, values),
      db().query(`SELECT COUNT(*)::int AS n FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id WHERE ${where}`, values),
    ]);
    return ok({ summary: summary.rows[0], transactions: transactions.rows, total: total.rows[0].n, page: paging.page, pageSize: paging.pageSize, trend: trend.rows, breakdown: breakdown.rows, period });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const orgId = (await requirePermission("nav.expenses")).organizationId;
    const input = expenseSchema.parse(await request.json());
    const expenseNumber = `EXP-${new Date().getFullYear()}-${`${Date.now()}`.slice(-7)}`;
    const result = await db().query(`INSERT INTO trip_expenses
      (organization_id, expense_number, vehicle_id, shipment_id, load_id, category, vendor, amount, status, liters, incurred_at, receipt_number, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [orgId, expenseNumber, input.vehicle_id ?? null, input.shipment_id ?? null, input.load_id ?? null, input.category, input.vendor || input.category.charAt(0).toUpperCase() + input.category.slice(1), input.amount, input.status, input.liters ?? null, input.incurred_at, input.receipt_number || null, input.notes || null]);
    return created(result.rows[0]);
  } catch (error) { return apiError(error); }
}
