import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";

const querySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  group: z.enum(["trip", "vehicle", "route", "client"]).default("trip"),
});

const DAY = 86_400_000;
const ROW_LIMIT = 500;
const toIso = (date: Date) => date.toISOString().slice(0, 10);
/** Business days are Pakistan days, same as Reports and the statement. */
const TZ = "Asia/Karachi";
const dayStart = (param: string) => `(${param}::date::timestamp AT TIME ZONE '${TZ}')`;
const karachiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/** "lahore " and "Lahore" are the same city. */
const city = (column: string) => `INITCAP(TRIM(${column}))`;
const parse = (value: string) => new Date(`${value}T00:00:00Z`);

/*
 * Trip profit = kiraya (shipments.freight_amount) minus trip expenses (trip_expenses.amount).
 * All queries take the same 3 parameters: $1 org, $2 range start (inclusive date), $3 range end (exclusive date).
 * Everywhere: cancelled shipments, cancelled loads and rejected expenses are ignored.
 * Each query returns one row per group with: id, name, detail, truck, driver, origin_city, destination_city,
 * status, date, trips, shipments, kiraya, expenses.
 */

// By trip: loads dated COALESCE(completed_at, departed_at, created_at) in range.
// Kiraya = freight of the load's shipments. An expense belongs to exactly one trip — its own load_id,
// otherwise the trip of its shipment — so an expense carrying both links is never counted twice.
const tripSql = `WITH lo AS (
  SELECT l.id, l.load_number, l.status, ${city("l.origin_city")} AS origin_city, ${city("l.destination_city")} AS destination_city, l.vehicle_id, l.driver_id,
         COALESCE(l.completed_at, l.departed_at, l.created_at) AS trip_date
  FROM loads l
  WHERE l.organization_id = $1 AND l.status <> 'cancelled'
    AND COALESCE(l.completed_at, l.departed_at, l.created_at) >= ${dayStart("$2")}
    AND COALESCE(l.completed_at, l.departed_at, l.created_at) < ${dayStart("$3")}
),
r AS (
  SELECT s.load_id, SUM(s.freight_amount) AS kiraya, COUNT(*)::int AS shipments
  FROM shipments s
  WHERE s.organization_id = $1 AND s.status <> 'cancelled' AND s.load_id IN (SELECT id FROM lo)
  GROUP BY 1
),
x AS (
  SELECT COALESCE(e.load_id, s.load_id) AS load_id, SUM(e.amount) AS expenses
  FROM trip_expenses e
  LEFT JOIN shipments s ON s.id = e.shipment_id AND s.organization_id = $1 AND s.status <> 'cancelled'
  WHERE e.organization_id = $1 AND e.status <> 'rejected'
    AND COALESCE(e.load_id, s.load_id) IN (SELECT id FROM lo)
  GROUP BY 1
)
SELECT lo.id::text AS id, lo.load_number AS name, NULL::text AS detail, v.registration_number AS truck, d.name AS driver,
       lo.origin_city, lo.destination_city, lo.status::text AS status, lo.trip_date AS date,
       NULL::int AS trips, COALESCE(r.shipments, 0) AS shipments,
       COALESCE(r.kiraya, 0) AS kiraya, COALESCE(x.expenses, 0) AS expenses
FROM lo
LEFT JOIN r ON r.load_id = lo.id
LEFT JOIN x ON x.load_id = lo.id
LEFT JOIN vehicles v ON v.id = lo.vehicle_id
LEFT JOIN drivers d ON d.id = lo.driver_id`;

// By customer / route: shipments delivered in range (by delivery date), the same income as Reports.
// Each shipment carries its own expenses (shipment_id) plus a share of its trip's trip-level expenses
// (load_id set, shipment_id empty), split by the shipment's share of the trip's freight
// (equal split when the trip has no freight). The shares of one trip add back up to its trip-level total.
const perShipmentCte = `sh AS (
  SELECT s.id, s.client_id, s.load_id, ${city("s.origin_city")} AS origin_city, ${city("s.destination_city")} AS destination_city, s.freight_amount
  FROM shipments s
  WHERE s.organization_id = $1 AND s.status = 'delivered' AND s.delivered_at IS NOT NULL
    AND s.delivered_at >= ${dayStart("$2")} AND s.delivered_at < ${dayStart("$3")}
),
own AS (
  SELECT e.shipment_id, SUM(e.amount) AS amount
  FROM trip_expenses e
  WHERE e.organization_id = $1 AND e.status <> 'rejected' AND e.shipment_id IN (SELECT id FROM sh)
  GROUP BY 1
),
trip_level AS (
  SELECT e.load_id, SUM(e.amount) AS amount
  FROM trip_expenses e JOIN loads l ON l.id = e.load_id AND l.status <> 'cancelled'
  WHERE e.organization_id = $1 AND e.status <> 'rejected' AND e.shipment_id IS NULL
    AND e.load_id IN (SELECT load_id FROM sh)
  GROUP BY 1
),
load_freight AS (
  -- All of the trip's live shipments (also those dated outside the range), so shares stay correct.
  SELECT s.load_id, SUM(s.freight_amount) AS freight, COUNT(*) AS n
  FROM shipments s
  WHERE s.organization_id = $1 AND s.status <> 'cancelled' AND s.load_id IN (SELECT load_id FROM sh)
  GROUP BY 1
),
per AS (
  SELECT sh.*, COALESCE(own.amount, 0)
         + COALESCE(tl.amount * CASE WHEN lf.freight > 0 THEN sh.freight_amount / lf.freight ELSE 1.0 / lf.n END, 0) AS expenses
  FROM sh
  LEFT JOIN own ON own.shipment_id = sh.id
  LEFT JOIN trip_level tl ON tl.load_id = sh.load_id
  LEFT JOIN load_freight lf ON lf.load_id = sh.load_id
)`;

const clientSql = `WITH ${perShipmentCte}
SELECT c.id::text AS id, c.name, c.code AS detail, NULL::text AS truck, NULL::text AS driver,
       NULL::text AS origin_city, NULL::text AS destination_city, NULL::text AS status, NULL::timestamptz AS date,
       COUNT(DISTINCT per.load_id)::int AS trips, COUNT(*)::int AS shipments,
       SUM(per.freight_amount) AS kiraya, ROUND(SUM(per.expenses), 2) AS expenses
FROM per JOIN clients c ON c.id = per.client_id
GROUP BY c.id, c.name, c.code`;

const routeSql = `WITH ${perShipmentCte}
SELECT per.origin_city || ' → ' || per.destination_city AS id, per.origin_city || ' → ' || per.destination_city AS name,
       NULL::text AS detail, NULL::text AS truck, NULL::text AS driver,
       per.origin_city, per.destination_city, NULL::text AS status, NULL::timestamptz AS date,
       COUNT(DISTINCT per.load_id)::int AS trips, COUNT(*)::int AS shipments,
       SUM(per.freight_amount) AS kiraya, ROUND(SUM(per.expenses), 2) AS expenses
FROM per
GROUP BY per.origin_city, per.destination_city`;

// By truck: kiraya of shipments delivered in range (as above) by vehicle; expenses = ALL of the truck's expenses
// with incurred_at in range (diesel, toll, maintenance / job cards…). An expense without vehicle_id
// falls back to the truck of its trip, then of its shipment.
const expenseVehicle = "COALESCE(e.vehicle_id, l.vehicle_id, s.vehicle_id)";
const vehicleSql = `WITH sh AS (
  SELECT s.vehicle_id, s.load_id, s.freight_amount
  FROM shipments s
  WHERE s.organization_id = $1 AND s.status = 'delivered' AND s.vehicle_id IS NOT NULL AND s.delivered_at IS NOT NULL
    AND s.delivered_at >= ${dayStart("$2")} AND s.delivered_at < ${dayStart("$3")}
),
r AS (
  SELECT vehicle_id, SUM(freight_amount) AS kiraya, COUNT(*)::int AS shipments, COUNT(DISTINCT load_id)::int AS trips
  FROM sh GROUP BY 1
),
x AS (
  SELECT ${expenseVehicle} AS vehicle_id, SUM(e.amount) AS expenses
  FROM trip_expenses e
  LEFT JOIN loads l ON l.id = e.load_id
  LEFT JOIN shipments s ON s.id = e.shipment_id
  WHERE e.organization_id = $1 AND e.status <> 'rejected'
    AND e.incurred_at >= ${dayStart("$2")} AND e.incurred_at < ${dayStart("$3")}
    AND ${expenseVehicle} IS NOT NULL
  GROUP BY 1
)
SELECT v.id::text AS id, v.registration_number AS name, TRIM(v.make || ' ' || v.model) AS detail,
       v.vehicle_type AS truck, NULL::text AS driver, NULL::text AS origin_city, NULL::text AS destination_city,
       NULL::text AS status, NULL::timestamptz AS date,
       COALESCE(r.trips, 0) AS trips, COALESCE(r.shipments, 0) AS shipments,
       COALESCE(r.kiraya, 0) AS kiraya, COALESCE(x.expenses, 0) AS expenses
FROM vehicles v
LEFT JOIN r ON r.vehicle_id = v.id
LEFT JOIN x ON x.vehicle_id = v.id
WHERE v.organization_id = $1 AND (r.vehicle_id IS NOT NULL OR x.vehicle_id IS NOT NULL)`;

const groupSql = { trip: tripSql, vehicle: vehicleSql, route: routeSql, client: clientSql } as const;

// Wrap any group query: profit per row and totals over ALL rows (window sums run before LIMIT).
// A trip that is still planned / on the road is listed but kept out of the totals: its costs are not all in yet.
const FINAL = "(g.status IS NULL OR g.status = 'completed')";
const OPEN = "(g.status IN ('planned', 'in_transit'))";
const wrap = (inner: string, order: string) => `SELECT g.*, g.kiraya - g.expenses AS profit,
  COUNT(*) OVER ()::int AS total_rows,
  COALESCE(SUM(g.kiraya) FILTER (WHERE ${FINAL}) OVER (), 0) AS total_kiraya,
  COALESCE(SUM(g.expenses) FILTER (WHERE ${FINAL}) OVER (), 0) AS total_expenses,
  COUNT(*) FILTER (WHERE ${OPEN}) OVER ()::int AS open_rows,
  COALESCE(SUM(g.kiraya) FILTER (WHERE ${OPEN}) OVER (), 0) AS open_kiraya,
  COUNT(*) FILTER (WHERE ${FINAL} AND g.kiraya > 0 AND g.expenses = 0) OVER ()::int AS no_expense_rows
FROM (${inner}) g
ORDER BY ${order}
LIMIT ${ROW_LIMIT}`;
// Trips: newest first (like the trip list). Other views: best profit first.
const ORDER = { trip: "g.date DESC NULLS LAST, g.name", vehicle: "profit DESC, g.name", route: "profit DESC, g.name", client: "profit DESC, g.name" } as const;

// Expenses in range (by incurred_at) that the chosen view cannot place, so totals reconcile with Fuel & expenses.
// Trip / route / customer: no trip and no shipment. Truck: no truck found at all.
const otherSql = (group: keyof typeof groupSql) => `SELECT COALESCE(SUM(e.amount), 0) AS amount, COUNT(*)::int AS count
FROM trip_expenses e
LEFT JOIN loads l ON l.id = e.load_id
LEFT JOIN shipments s ON s.id = e.shipment_id
WHERE e.organization_id = $1 AND e.status <> 'rejected'
  AND e.incurred_at >= ${dayStart("$2")} AND e.incurred_at < ${dayStart("$3")}
  AND ${group === "vehicle" ? `${expenseVehicle} IS NULL` : "e.load_id IS NULL AND e.shipment_id IS NULL"}`;

type Row = {
  id: string; name: string; detail: string | null; truck: string | null; driver: string | null;
  origin_city: string | null; destination_city: string | null; status: string | null; date: string | null;
  trips: number | null; shipments: number; kiraya: string; expenses: string; profit: string;
  total_rows: number; total_kiraya: string; total_expenses: string; open_rows: number; open_kiraya: string; no_expense_rows: number;
};

const margin = (profit: number, kiraya: number) => (kiraya ? Math.round((profit / kiraya) * 1000) / 10 : 0);

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.profit")).organizationId;
    const url = new URL(request.url);
    const input = querySchema.parse(Object.fromEntries([...url.searchParams].filter(([, value]) => value !== "")));

    // Default range: the current month up to today.
    const to = input.to ?? karachiToday();
    const from = input.from ?? `${to.slice(0, 7)}-01`;
    const days = Math.round((parse(to).getTime() - parse(from).getTime()) / DAY) + 1;
    if (days < 1) throw new HttpError("'from' must be on or before 'to'", 422);
    if (days > 1500) throw new HttpError("Date range is too large (max ~4 years)", 422);
    const endExclusive = toIso(new Date(parse(to).getTime() + DAY));
    const params = [orgId, from, endExclusive];

    const [result, other] = await Promise.all([
      db().query<Row>(wrap(groupSql[input.group], ORDER[input.group]), params),
      db().query<{ amount: string; count: number }>(otherSql(input.group), params),
    ]);

    const first = result.rows[0];
    const kiraya = Number(first?.total_kiraya ?? 0);
    const expenses = Number(first?.total_expenses ?? 0);
    const rows = result.rows.map((row) => {
      const rowKiraya = Number(row.kiraya), rowExpenses = Number(row.expenses), profit = Number(row.profit);
      return {
        id: row.id, name: row.name, detail: row.detail, truck: row.truck, driver: row.driver,
        origin_city: row.origin_city, destination_city: row.destination_city, status: row.status, date: row.date,
        trips: row.trips, shipments: row.shipments,
        kiraya: rowKiraya, expenses: rowExpenses, profit, margin: margin(profit, rowKiraya),
      };
    });

    return ok({
      range: { from, to, group: input.group },
      summary: {
        kiraya, expenses, profit: kiraya - expenses, margin: margin(kiraya - expenses, kiraya),
        other_expenses: Number(other.rows[0].amount), other_count: other.rows[0].count,
        rows: first?.total_rows ?? 0,
        open_trips: first?.open_rows ?? 0, open_kiraya: Number(first?.open_kiraya ?? 0),
        no_expense_rows: first?.no_expense_rows ?? 0,
      },
      rows,
      truncated: (first?.total_rows ?? 0) > rows.length,
    });
  } catch (error) {
    return apiError(error);
  }
}
