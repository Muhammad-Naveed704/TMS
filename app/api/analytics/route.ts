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
/** Business days are counted in Pakistan time (same as the statement and audit pages). */
const TZ = "Asia/Karachi";
const dayStart = (param: string) => `(${param}::date::timestamp AT TIME ZONE '${TZ}')`;
const toIso = (date: Date) => date.toISOString().slice(0, 10);
/** Today's date in Pakistan (UTC date is still "yesterday" between 00:00 and 05:00 PKT). */
const karachiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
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
    AND s.created_at >= ${dayStart("$2")} AND s.created_at < ${dayStart("$3")}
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
    AND e.incurred_at >= ${dayStart("$2")} AND e.incurred_at < ${dayStart("$3")}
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
// Shipments delivered in the period (by delivery date), with the same filters as sh.
const deliveredCte = `dl AS (
  SELECT s.*
  FROM shipments s LEFT JOIN vehicles v ON v.id = s.vehicle_id
  WHERE s.organization_id = $1 AND s.status = 'delivered' AND s.delivered_at IS NOT NULL
    AND s.delivered_at >= ${dayStart("$2")} AND s.delivered_at < ${dayStart("$3")}
    AND ($4::uuid IS NULL OR s.client_id = $4::uuid)
    AND ($5::text IS NULL OR v.vehicle_type = $5::text)
    AND ($6::text IS NULL OR s.origin_city = $6::text)
    AND ($7::text IS NULL OR s.destination_city = $7::text)
)`;
const narrowed = "($4::uuid IS NOT NULL OR $6::text IS NOT NULL OR $7::text IS NOT NULL)";
const onTime = "ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'delivered' AND delivered_at <= eta) / NULLIF(COUNT(*) FILTER (WHERE status = 'delivered' AND eta IS NOT NULL), 0), 1)";

const kpiSql = `WITH ${shipmentsCte}, ${expensesCte}, ${deliveredCte}
SELECT
  -- Income is earned when the goods are delivered (delivery date), not when booked.
  (SELECT COALESCE(SUM(freight_amount), 0) FROM dl) AS revenue,
  (SELECT COALESCE(SUM(amount), 0) FROM ex) AS expenses,
  (SELECT COALESCE(SUM(amount), 0) FROM ex WHERE load_id IS NOT NULL) AS trip_expenses,
  (SELECT COUNT(*)::int FROM sh) AS shipments,
  (SELECT COUNT(*)::int FROM dl) AS delivered,
  (SELECT ${onTime} FROM dl) AS on_time_rate,
  (SELECT COUNT(DISTINCT load_id)::int FROM sh WHERE load_id IS NOT NULL) AS loads,
  (SELECT COALESCE(SUM(cargo_weight_tons), 0) FROM dl) AS tonnage`;

type Kpi = { revenue: number; expenses: number; trip_expenses: number; shipments: number; delivered: number; on_time_rate: number | null; loads: number; tonnage: number };

function derive(row: Kpi) {
  const revenue = Number(row.revenue), expenses = Number(row.expenses);
  const profit = revenue - expenses;
  return {
    revenue, expenses, profit,
    margin: revenue ? Math.round((profit / revenue) * 1000) / 10 : 0,
    shipments: row.shipments, delivered: row.delivered, loads: row.loads,
    on_time_rate: row.on_time_rate === null ? null : Number(row.on_time_rate),
    tonnage: Math.round(Number(row.tonnage) * 10) / 10,
    avg_freight: row.delivered ? Math.round(revenue / row.delivered) : 0,
    // Only expenses linked to a trip (diesel, tolls…); truck-only costs like insurance are not spread over trips.
    cost_per_load: row.loads ? Math.round(Number(row.trip_expenses) / row.loads) : 0,
  };
}

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.analytics")).organizationId;
    const url = new URL(request.url);
    const input = querySchema.parse(Object.fromEntries([...url.searchParams].filter(([, value]) => value !== "")));

    const todayIso = karachiToday();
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
        `WITH ${shipmentsCte}, ${expensesCte}, ${deliveredCte},
         buckets AS (SELECT generate_series(date_trunc('${g}', $2::date::timestamp), date_trunc('${g}', ($3::date - 1)::timestamp), interval '1 ${g}') AS b)
         SELECT b.b::date AS bucket, COALESCE(d.revenue, 0) AS revenue, COALESCE(r.shipments, 0)::int AS shipments,
                COALESCE(d.delivered, 0)::int AS delivered, COALESCE(x.expenses, 0) AS expenses,
                -- a period cut by the date range (e.g. this month so far) is only partly counted
                (b.b < $2::date::timestamp OR b.b + interval '1 ${g}' > $3::date::timestamp) AS partial
         FROM buckets b
         LEFT JOIN (SELECT date_trunc('${g}', created_at AT TIME ZONE '${TZ}') AS b, COUNT(*) AS shipments FROM sh GROUP BY 1) r ON r.b = b.b
         LEFT JOIN (SELECT date_trunc('${g}', delivered_at AT TIME ZONE '${TZ}') AS b, COUNT(*) AS delivered, SUM(freight_amount) AS revenue FROM dl GROUP BY 1) d ON d.b = b.b
         LEFT JOIN (SELECT date_trunc('${g}', incurred_at AT TIME ZONE '${TZ}') AS b, SUM(amount) AS expenses FROM ex GROUP BY 1) x ON x.b = b.b
         ORDER BY b.b`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}, ${deliveredCte}
         SELECT COALESCE(b.origin_city, d.origin_city) AS origin_city, COALESCE(b.destination_city, d.destination_city) AS destination_city,
                COALESCE(b.shipments, 0)::int AS shipments, COALESCE(d.delivered, 0)::int AS delivered, COALESCE(d.revenue, 0) AS revenue,
                d.avg_weight, d.on_time_rate
         FROM (SELECT origin_city, destination_city, COUNT(*) AS shipments FROM sh GROUP BY 1, 2) b
         FULL JOIN (SELECT origin_city, destination_city, COUNT(*) AS delivered, SUM(freight_amount) AS revenue,
                           ROUND(AVG(cargo_weight_tons), 1) AS avg_weight, ${onTime} AS on_time_rate
                    FROM dl GROUP BY 1, 2) d ON d.origin_city = b.origin_city AND d.destination_city = b.destination_city
         ORDER BY revenue DESC, shipments DESC LIMIT 12`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}, ${deliveredCte}
         SELECT c.id, c.code, c.name, ${clientBalanceSql("c")} AS outstanding, c.credit_limit,
                COALESCE(b.shipments, 0)::int AS shipments, COALESCE(d.revenue, 0) AS revenue, COALESCE(d.tonnage, 0) AS tonnage
         FROM clients c
         LEFT JOIN (SELECT client_id, COUNT(*) AS shipments FROM sh GROUP BY 1) b ON b.client_id = c.id
         LEFT JOIN (SELECT client_id, SUM(freight_amount) AS revenue, SUM(cargo_weight_tons) AS tonnage FROM dl GROUP BY 1) d ON d.client_id = c.id
         WHERE c.organization_id = $1 AND (b.client_id IS NOT NULL OR d.client_id IS NOT NULL)
         ORDER BY revenue DESC, shipments DESC`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}, ${expensesCte}, ${deliveredCte}
         SELECT v.id, v.registration_number, v.make, v.model, v.vehicle_type, v.capacity_tons, v.status,
                COALESCE(dv.revenue, 0) AS revenue, COALESCE(r.shipments, 0)::int AS shipments, COALESCE(r.loads, 0)::int AS loads,
                COALESCE(x.expenses, 0) AS expenses, COALESCE(u.active_days, 0)::int AS active_days
         FROM vehicles v
         LEFT JOIN (SELECT vehicle_id, COUNT(*) AS shipments, COUNT(DISTINCT load_id) AS loads FROM sh GROUP BY 1) r ON r.vehicle_id = v.id
         LEFT JOIN (SELECT vehicle_id, SUM(freight_amount) AS revenue FROM dl GROUP BY 1) dv ON dv.vehicle_id = v.id
         LEFT JOIN (SELECT vehicle_id, SUM(amount) AS expenses FROM ex GROUP BY 1) x ON x.vehicle_id = v.id
         LEFT JOIN (
           SELECT l.vehicle_id, COUNT(DISTINCT d::date) AS active_days
           FROM loads l
           CROSS JOIN LATERAL generate_series(
             date_trunc('day', GREATEST(l.departed_at AT TIME ZONE '${TZ}', $2::date::timestamp)),
             LEAST(COALESCE(l.completed_at, now()) AT TIME ZONE '${TZ}', $3::date::timestamp - interval '1 second'),
             interval '1 day') AS d
           WHERE l.organization_id = $1 AND l.departed_at IS NOT NULL
             AND l.departed_at < ${dayStart("$3")} AND COALESCE(l.completed_at, now()) >= ${dayStart("$2")}
             AND l.id IN (SELECT load_id FROM sh WHERE load_id IS NOT NULL)
           GROUP BY 1
         ) u ON u.vehicle_id = v.id
         WHERE v.organization_id = $1 AND ($5::text IS NULL OR v.vehicle_type = $5::text)
           AND (NOT ${narrowed} OR r.vehicle_id IS NOT NULL OR dv.vehicle_id IS NOT NULL)
         ORDER BY revenue DESC, v.registration_number`,
        current,
      ),
      db().query(
        `WITH ${shipmentsCte}, ${deliveredCte}
         SELECT d.id, d.name, d.employee_code, d.safety_score, d.status,
                COALESCE(r.loads, 0)::int AS loads, COALESCE(r.shipments, 0)::int AS shipments, COALESCE(dd.revenue, 0) AS revenue,
                dd.on_time_rate, COALESCE(i.incidents, 0)::int AS incidents
         FROM drivers d
         LEFT JOIN (SELECT driver_id, COUNT(DISTINCT load_id) AS loads, COUNT(*) AS shipments FROM sh GROUP BY 1) r ON r.driver_id = d.id
         LEFT JOIN (SELECT driver_id, SUM(freight_amount) AS revenue, ${onTime} AS on_time_rate FROM dl GROUP BY 1) dd ON dd.driver_id = d.id
         LEFT JOIN (SELECT driver_id, COUNT(*) AS incidents FROM compliance_incidents
                    WHERE organization_id = $1 AND occurred_at >= ${dayStart("$2")} AND occurred_at < ${dayStart("$3")} GROUP BY 1) i ON i.driver_id = d.id
         WHERE d.organization_id = $1 AND (NOT (${narrowed} OR $5::text IS NOT NULL) OR r.driver_id IS NOT NULL OR dd.driver_id IS NOT NULL)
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
      db().query(`SELECT (MIN(created_at) AT TIME ZONE '${TZ}')::date AS min, (MAX(created_at) AT TIME ZONE '${TZ}')::date AS max FROM shipments WHERE organization_id = $1`, [orgId]),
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
