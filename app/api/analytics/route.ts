import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { clientBalanceSql } from "@/lib/server/invoices";
import { requirePermission } from "@/lib/server/auth";

const querySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  client_id: z.uuid().optional(),
  vehicle_type: z.string().trim().min(1).max(80).optional(),
  origin: z.string().trim().min(1).max(100).optional(),
  destination: z.string().trim().min(1).max(100).optional(),
  granularity: z.enum(["day", "week", "month"]).default("month"),
});

const DAY = 86_400_000;
const toIso = (date: Date) => date.toISOString().slice(0, 10);
const parse = (value: string) => new Date(`${value}T00:00:00Z`);

/*
 * Every analytics query uses the same 7 positional parameters:
 * $1 org, $2 range start (inclusive date), $3 range end (exclusive date),
 * $4 client_id, $5 vehicle_type, $6 origin city, $7 destination city (null = no filter).
 */
const shipmentsCte = `sh AS (
  SELECT s.*, v.vehicle_type
  FROM shipments s LEFT JOIN vehicles v ON v.id = s.vehicle_id
  WHERE s.organization_id = $1 AND s.status <> 'cancelled'
    AND s.created_at >= $2::date AND s.created_at < $3::date
    AND ($4::uuid IS NULL OR s.client_id = $4::uuid)
    AND ($5::text IS NULL OR v.vehicle_type = $5::text)
    AND ($6::text IS NULL OR s.origin_city = $6::text)
    AND ($7::text IS NULL OR s.destination_city = $7::text)
)`;
// Expenses follow the same filters: truck type via the vehicle; client / corridor via the linked shipment or load.
const expensesCte = `ex AS (
  SELECT e.*
  FROM trip_expenses e LEFT JOIN vehicles v ON v.id = e.vehicle_id
  WHERE e.organization_id = $1 AND e.status <> 'rejected'
    AND e.incurred_at >= $2::date AND e.incurred_at < $3::date
    AND ($5::text IS NULL OR v.vehicle_type = $5::text)
    AND (($4::uuid IS NULL AND $6::text IS NULL AND $7::text IS NULL) OR EXISTS (
      SELECT 1 FROM shipments sx
      WHERE sx.organization_id = $1
        AND (sx.id = e.shipment_id OR (e.load_id IS NOT NULL AND sx.load_id = e.load_id))
        AND ($4::uuid IS NULL OR sx.client_id = $4::uuid)
        AND ($6::text IS NULL OR sx.origin_city = $6::text)
        AND ($7::text IS NULL OR sx.destination_city = $7::text)
    ))
)`;
const narrowed = "($4::uuid IS NOT NULL OR $6::text IS NOT NULL OR $7::text IS NOT NULL)";
const onTime = "ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'delivered' AND delivered_at <= eta) / NULLIF(COUNT(*) FILTER (WHERE status = 'delivered' AND eta IS NOT NULL), 0), 1)";

const kpiSql = `WITH ${shipmentsCte}, ${expensesCte}
SELECT
  (SELECT COALESCE(SUM(freight_amount), 0) FROM sh) AS revenue,
  (SELECT COALESCE(SUM(amount), 0) FROM ex) AS expenses,
  (SELECT COUNT(*)::int FROM sh) AS shipments,
  (SELECT COUNT(*)::int FROM sh WHERE status = 'delivered') AS delivered,
  (SELECT ${onTime} FROM sh) AS on_time_rate,
  (SELECT COUNT(DISTINCT load_id)::int FROM sh WHERE load_id IS NOT NULL) AS loads,
  (SELECT COALESCE(SUM(cargo_weight_tons), 0) FROM sh) AS tonnage`;

type Kpi = { revenue: number; expenses: number; shipments: number; delivered: number; on_time_rate: number | null; loads: number; tonnage: number };

function derive(row: Kpi) {
  const revenue = Number(row.revenue), expenses = Number(row.expenses);
  const profit = revenue - expenses;
  return {
    revenue, expenses, profit,
    margin: revenue ? Math.round((profit / revenue) * 1000) / 10 : 0,
    shipments: row.shipments, delivered: row.delivered, loads: row.loads,
    on_time_rate: row.on_time_rate === null ? null : Number(row.on_time_rate),
    tonnage: Math.round(Number(row.tonnage) * 10) / 10,
    avg_freight: row.shipments ? Math.round(revenue / row.shipments) : 0,
    cost_per_load: row.loads ? Math.round(expenses / row.loads) : 0,
  };
}

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.analytics")).organizationId;
    const url = new URL(request.url);
    const input = querySchema.parse(Object.fromEntries([...url.searchParams].filter(([, value]) => value !== "")));

    const todayIso = toIso(new Date());
    const to = input.to ?? todayIso;
    const from = input.from ?? toIso(new Date(parse(to).getTime() - 89 * DAY));
    const days = Math.round((parse(to).getTime() - parse(from).getTime()) / DAY) + 1;
    if (days < 1) throw new HttpError("'from' must be on or before 'to'", 422);
    if (days > 1500) throw new HttpError("Date range is too large (max ~4 years)", 422);
    const endExclusive = toIso(new Date(parse(to).getTime() + DAY));
    const prevTo = new Date(parse(from).getTime() - DAY);
    const prevFrom = toIso(new Date(prevTo.getTime() - (days - 1) * DAY));
    const prevEndExclusive = from;

    const filters = [input.client_id ?? null, input.vehicle_type ?? null, input.origin ?? null, input.destination ?? null];
    const current = [orgId, from, endExclusive, ...filters];
    const previous = [orgId, prevFrom, prevEndExclusive, ...filters];
    const g = input.granularity; // validated enum, safe to inline

    const [kpi, prevKpi, series, corridors, clients, vehicles, drivers, breakdown, options, range] = await Promise.all([
      db().query(kpiSql, current),
      db().query(kpiSql, previous),
      db().query(
        `WITH ${shipmentsCte}, ${expensesCte},
         buckets AS (SELECT generate_series(date_trunc('${g}', $2::date::timestamp), date_trunc('${g}', ($3::date - 1)::timestamp), interval '1 ${g}') AS b)
         SELECT b.b::date AS bucket, COALESCE(r.revenue, 0) AS revenue, COALESCE(r.shipments, 0)::int AS shipments,
                COALESCE(r.delivered, 0)::int AS delivered, COALESCE(x.expenses, 0) AS expenses
         FROM buckets b
         LEFT JOIN (SELECT date_trunc('${g}', created_at::timestamp) AS b, SUM(freight_amount) AS revenue, COUNT(*) AS shipments,
                           COUNT(*) FILTER (WHERE status = 'delivered') AS delivered FROM sh GROUP BY 1) r ON r.b = b.b
         LEFT JOIN (SELECT date_trunc('${g}', incurred_at::timestamp) AS b, SUM(amount) AS expenses FROM ex GROUP BY 1) x ON x.b = b.b
         ORDER BY b.b`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}
         SELECT origin_city, destination_city, COUNT(*)::int AS shipments, SUM(freight_amount) AS revenue,
                ROUND(AVG(cargo_weight_tons), 1) AS avg_weight, ${onTime} AS on_time_rate
         FROM sh GROUP BY 1, 2 ORDER BY revenue DESC LIMIT 12`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}
         SELECT c.id, c.code, c.name, ${clientBalanceSql("c")} AS outstanding, c.credit_limit, r.shipments, r.revenue, r.tonnage
         FROM (SELECT client_id, COUNT(*)::int AS shipments, SUM(freight_amount) AS revenue, SUM(cargo_weight_tons) AS tonnage FROM sh GROUP BY 1) r
         JOIN clients c ON c.id = r.client_id
         ORDER BY r.revenue DESC`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}, ${expensesCte}
         SELECT v.id, v.registration_number, v.make, v.model, v.vehicle_type, v.capacity_tons, v.status,
                COALESCE(r.revenue, 0) AS revenue, COALESCE(r.shipments, 0)::int AS shipments, COALESCE(r.loads, 0)::int AS loads,
                COALESCE(x.expenses, 0) AS expenses, COALESCE(u.active_days, 0)::int AS active_days
         FROM vehicles v
         LEFT JOIN (SELECT vehicle_id, SUM(freight_amount) AS revenue, COUNT(*) AS shipments, COUNT(DISTINCT load_id) AS loads FROM sh GROUP BY 1) r ON r.vehicle_id = v.id
         LEFT JOIN (SELECT vehicle_id, SUM(amount) AS expenses FROM ex GROUP BY 1) x ON x.vehicle_id = v.id
         LEFT JOIN (
           SELECT l.vehicle_id, COUNT(DISTINCT d::date) AS active_days
           FROM loads l
           CROSS JOIN LATERAL generate_series(
             date_trunc('day', GREATEST(l.departed_at, $2::date::timestamptz)),
             LEAST(COALESCE(l.completed_at, now()), $3::date::timestamptz - interval '1 second'),
             interval '1 day') AS d
           WHERE l.organization_id = $1 AND l.departed_at IS NOT NULL
             AND l.departed_at < $3::date AND COALESCE(l.completed_at, now()) >= $2::date
             AND l.id IN (SELECT load_id FROM sh WHERE load_id IS NOT NULL)
           GROUP BY 1
         ) u ON u.vehicle_id = v.id
         WHERE v.organization_id = $1 AND ($5::text IS NULL OR v.vehicle_type = $5::text)
           AND (NOT ${narrowed} OR r.vehicle_id IS NOT NULL)
         ORDER BY revenue DESC, v.registration_number`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}
         SELECT d.id, d.name, d.employee_code, d.safety_score, d.status,
                COALESCE(r.loads, 0)::int AS loads, COALESCE(r.shipments, 0)::int AS shipments, COALESCE(r.revenue, 0) AS revenue,
                r.on_time_rate, COALESCE(i.incidents, 0)::int AS incidents
         FROM drivers d
         LEFT JOIN (SELECT driver_id, COUNT(DISTINCT load_id) AS loads, COUNT(*) AS shipments, SUM(freight_amount) AS revenue, ${onTime} AS on_time_rate
                    FROM sh GROUP BY 1) r ON r.driver_id = d.id
         LEFT JOIN (SELECT driver_id, COUNT(*) AS incidents FROM compliance_incidents
                    WHERE organization_id = $1 AND occurred_at >= $2::date AND occurred_at < $3::date GROUP BY 1) i ON i.driver_id = d.id
         WHERE d.organization_id = $1 AND (NOT (${narrowed} OR $5::text IS NOT NULL) OR r.driver_id IS NOT NULL)
         ORDER BY revenue DESC, d.name`,
        current,
      ),
      db().query(
        `WITH ${expensesCte}
         SELECT category, SUM(amount) AS amount, COUNT(*)::int AS count FROM ex GROUP BY 1 ORDER BY amount DESC`,
        current,
      ),
      db().query(
        `SELECT
           (SELECT COALESCE(json_agg(json_build_object('id', id, 'name', name) ORDER BY name), '[]'::json) FROM clients WHERE organization_id = $1) AS clients,
           (SELECT COALESCE(json_agg(DISTINCT vehicle_type), '[]'::json) FROM vehicles WHERE organization_id = $1) AS vehicle_types,
           (SELECT COALESCE(json_agg(DISTINCT origin_city), '[]'::json) FROM shipments WHERE organization_id = $1) AS origins,
           (SELECT COALESCE(json_agg(DISTINCT destination_city), '[]'::json) FROM shipments WHERE organization_id = $1) AS destinations`,
        [orgId],
      ),
      db().query("SELECT MIN(created_at)::date AS min, MAX(created_at)::date AS max FROM shipments WHERE organization_id = $1", [orgId]),
    ]);

    const days365 = days;
    return ok({
      range: { from, to, days, previous: { from: prevFrom, to: toIso(prevTo) }, granularity: g },
      data_range: range.rows[0],
      kpis: derive(kpi.rows[0]),
      previous: derive(prevKpi.rows[0]),
      series: series.rows.map((row) => ({ ...row, revenue: Number(row.revenue), expenses: Number(row.expenses), profit: Number(row.revenue) - Number(row.expenses) })),
      corridors: corridors.rows,
      clients: clients.rows,
      vehicles: vehicles.rows.map((row) => ({ ...row, profit: Number(row.revenue) - Number(row.expenses), utilization: Math.min(100, Math.round((row.active_days / days365) * 1000) / 10) })),
      drivers: drivers.rows,
      expense_breakdown: breakdown.rows,
      options: options.rows[0],
    });
  } catch (error) { return apiError(error); }
}
