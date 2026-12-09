import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";

const querySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  compare: z.enum(["previous", "last_year", "last_month"]).default("previous"),
  origin: z.string().trim().max(100).optional(),
  corridor: z.string().trim().max(210).optional(), // "Karachi>Lahore"
  vehicle_type: z.string().trim().max(80).optional(),
  client_id: z.uuid().optional(),
  driver_id: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["pending", "assigned", "in_transit", "delivered", "cancelled", "delayed"]).optional(),
});

const iso = (date: Date) => date.toISOString().slice(0, 10);
/** Business days are Pakistan days (same as Reports, Trip profit and the statement). */
const TZ = "Asia/Karachi";
const dayStart = (param: string) => `(${param}::date::timestamp AT TIME ZONE '${TZ}')`;
const dayEnd = (param: string) => `((${param}::date + 1)::timestamp AT TIME ZONE '${TZ}')`;
const TODAY = `(now() AT TIME ZONE '${TZ}')::date`;
const karachiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const shiftDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

/** Builds the shared shipment filter (alias s, vehicle alias v) starting at parameter index `start`. */
function shipmentFilter(input: z.infer<typeof querySchema>, values: unknown[]) {
  const where: string[] = [];
  const add = (sql: string, value: unknown) => { values.push(value); where.push(sql.replaceAll("?", `$${values.length}`)); };
  if (input.origin) add("s.origin_city = ?", input.origin);
  if (input.corridor) {
    const [origin, destination] = input.corridor.split(">");
    add("s.origin_city = ?", origin);
    if (destination) add("s.destination_city = ?", destination);
  }
  if (input.vehicle_type) add("v.vehicle_type = ?", input.vehicle_type);
  if (input.client_id) add("s.client_id = ?", input.client_id);
  if (input.driver_id) add("s.driver_id = ?", input.driver_id);
  return where;
}

/*
 * Same definitions as the Reports page:
 *  - Shipments booked: bookings made in the period (booking date).
 *  - Income: kiraya of bookings DELIVERED in the period (delivery date) — money is earned on delivery.
 *  - Delivered / on-time: deliveries made in the period.
 *  - Expenses: expenses spent in the period (not rejected), narrowed by the same filters.
 */
async function kpis(orgId: string, input: z.infer<typeof querySchema>, from: string, to: string) {
  const values: unknown[] = [orgId, from, to];
  const filters = shipmentFilter(input, values);
  const filterSql = filters.map((f) => ` AND ${f}`).join("");
  const base = `FROM shipments s LEFT JOIN vehicles v ON v.id = s.vehicle_id WHERE s.organization_id = $1${filterSql}`;
  const hasShipmentFilter = Boolean(input.origin || input.corridor || input.client_id || input.driver_id);
  const expenseFilters: string[] = [];
  if (input.vehicle_type) {
    values.push(input.vehicle_type);
    expenseFilters.push(`ev.vehicle_type = $${values.length}`);
  }
  if (hasShipmentFilter) {
    // Client / route / driver: the expense must belong to a matching booking or to that booking's trip.
    const shipmentOnly = filters.filter((f) => !f.startsWith("v.vehicle_type"));
    const matching = `SELECT s.id, s.load_id FROM shipments s WHERE s.organization_id = $1${shipmentOnly.map((f) => ` AND ${f}`).join("")}`;
    expenseFilters.push(`(e.shipment_id IN (SELECT id FROM (${matching}) m) OR e.load_id IN (SELECT load_id FROM (${matching}) m WHERE load_id IS NOT NULL))`);
  }
  const expenseScope = expenseFilters.map((f) => ` AND ${f}`).join("");
  const result = await db().query(
    `WITH booked AS (
       SELECT s.* ${base} AND s.status <> 'cancelled' AND s.created_at >= ${dayStart("$2")} AND s.created_at < ${dayEnd("$3")}
     ), delivered AS (
       SELECT s.* ${base} AND s.status = 'delivered' AND s.delivered_at >= ${dayStart("$2")} AND s.delivered_at < ${dayEnd("$3")}
     )
     SELECT
       (SELECT COALESCE(SUM(freight_amount), 0) FROM delivered) AS revenue,
       (SELECT COUNT(*)::int FROM booked) AS shipments,
       (SELECT COALESCE(SUM(freight_amount), 0) FROM booked) AS booked_value,
       (SELECT COUNT(*)::int FROM delivered) AS delivered,
       (SELECT COUNT(*)::int ${base} AND s.status = 'cancelled' AND s.created_at >= ${dayStart("$2")} AND s.created_at < ${dayEnd("$3")}) AS cancelled,
       (SELECT COALESCE(SUM(cargo_weight_tons), 0) FROM delivered) AS tonnage,
       (SELECT COALESCE(ROUND(100.0 * COUNT(*) FILTER (WHERE delivered_at <= eta) / NULLIF(COUNT(*) FILTER (WHERE eta IS NOT NULL), 0), 1), 0) FROM delivered) AS on_time_rate,
       (SELECT COUNT(*) FILTER (WHERE eta IS NOT NULL)::int FROM delivered) AS on_time_measured,
       (SELECT COALESCE(SUM(e.amount), 0) FROM trip_expenses e LEFT JOIN vehicles ev ON ev.id = e.vehicle_id
          WHERE e.organization_id = $1 AND e.status <> 'rejected' AND e.incurred_at >= ${dayStart("$2")} AND e.incurred_at < ${dayEnd("$3")}${expenseScope}) AS expenses`,
    values,
  );
  const row = result.rows[0];
  const revenue = Number(row.revenue), expenses = Number(row.expenses);
  return {
    ...row, revenue, expenses, booked_value: Number(row.booked_value), tonnage: Number(row.tonnage), on_time_rate: Number(row.on_time_rate),
    profit: revenue - expenses, margin: revenue ? Math.round(((revenue - expenses) / revenue) * 1000) / 10 : 0,
  };
}

export async function GET(request: Request) {
  try {
    const orgId = (await requirePermission("nav.control_tower")).organizationId;
    const url = new URL(request.url);
    const input = querySchema.parse(Object.fromEntries([...url.searchParams].filter(([key, value]) => value !== "" && key !== "page" && key !== "pageSize")));
    const paging = readPaging(url, 10) ?? { page: 1, pageSize: 10, limit: 10, offset: 0 };

    const toDate = new Date(`${input.to ?? karachiToday()}T00:00:00Z`);
    const fromDate = input.from ? new Date(`${input.from}T00:00:00Z`) : shiftDays(toDate, -89);
    const spanDays = Math.max(1, Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000) + 1);
    let compareFrom: Date, compareTo: Date;
    if (input.compare === "last_year") { compareFrom = new Date(fromDate); compareFrom.setUTCFullYear(fromDate.getUTCFullYear() - 1); compareTo = new Date(toDate); compareTo.setUTCFullYear(toDate.getUTCFullYear() - 1); }
    else if (input.compare === "last_month") { compareFrom = new Date(fromDate); compareFrom.setUTCMonth(fromDate.getUTCMonth() - 1); compareTo = new Date(toDate); compareTo.setUTCMonth(toDate.getUTCMonth() - 1); }
    else { compareTo = shiftDays(fromDate, -1); compareFrom = shiftDays(compareTo, -(spanDays - 1)); }
    const from = iso(fromDate), to = iso(toDate);

    // live snapshot (not date-bound) follows hub/corridor/client/driver/truck filters
    const snapValues: unknown[] = [orgId];
    const snapFilters = shipmentFilter(input, snapValues);
    const snapWhere = ["s.organization_id = $1", ...snapFilters].join(" AND ");

    const trendValues: unknown[] = [orgId, from, to];
    const trendFilters = shipmentFilter(input, trendValues);

    const listValues: unknown[] = [orgId, from, to];
    const listFilters = shipmentFilter(input, listValues);
    if (input.q) { listValues.push(`%${input.q}%`); listFilters.push(`(s.shipment_number ILIKE $${listValues.length} OR s.consignment_number ILIKE $${listValues.length} OR c.name ILIKE $${listValues.length} OR s.origin_city ILIKE $${listValues.length} OR s.destination_city ILIKE $${listValues.length} OR v.registration_number ILIKE $${listValues.length} OR d.name ILIKE $${listValues.length})`); }
    if (input.status) { listValues.push(input.status); listFilters.push(`s.status = $${listValues.length}`); }
    const listWhere = ["s.organization_id = $1", `s.created_at >= ${dayStart("$2")}`, `s.created_at < ${dayEnd("$3")}`, ...listFilters].join(" AND ");

    const [current, previous, snapshot, fleet, drivers, receivables, trend, list, alerts, options] = await Promise.all([
      kpis(orgId, input, from, to),
      kpis(orgId, input, iso(compareFrom), iso(compareTo)),
      db().query(
        `SELECT COUNT(*) FILTER (WHERE s.status NOT IN ('delivered','cancelled'))::int AS active_shipments,
           COUNT(*) FILTER (WHERE s.status = 'in_transit')::int AS in_transit,
           COUNT(*) FILTER (WHERE s.status = 'pending')::int AS pending,
           COUNT(*) FILTER (WHERE s.status = 'delayed' OR (s.status = 'in_transit' AND s.eta < now()))::int AS exceptions,
           COUNT(*) FILTER (WHERE s.status = 'delivered' AND (s.delivered_at AT TIME ZONE '${TZ}')::date = ${TODAY})::int AS delivered_today
         FROM shipments s LEFT JOIN vehicles v ON v.id = s.vehicle_id WHERE ${snapWhere}`,
        snapValues,
      ),
      db().query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'on_route')::int AS on_route, COUNT(*) FILTER (WHERE status = 'available')::int AS available,
           COUNT(*) FILTER (WHERE status = 'maintenance')::int AS maintenance, COUNT(*) FILTER (WHERE status = 'offline')::int AS offline,
           -- busy % = on trip out of trucks that can work (out-of-service trucks are not counted)
           COALESCE(ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'on_route') / NULLIF(COUNT(*) FILTER (WHERE status <> 'offline'), 0), 1), 0) AS utilization
         FROM vehicles WHERE organization_id = $1 AND ($2::text IS NULL OR vehicle_type = $2)`,
        [orgId, input.vehicle_type ?? null],
      ),
      db().query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'available')::int AS available, COALESCE(ROUND(AVG(safety_score), 1), 0) AS average_score,
           COUNT(*) FILTER (WHERE current_hours >= 7)::int AS hours_alerts FROM drivers WHERE organization_id = $1`,
        [orgId],
      ),
      db().query(
        // A part-paid invoice stays "sent" with amount_paid > 0 (invoice_status has no 'partial' value).
        `SELECT COALESCE(SUM(total_amount - amount_paid) FILTER (WHERE status IN ('sent','overdue')), 0) AS receivables,
           COALESCE(SUM(total_amount - amount_paid) FILTER (WHERE status = 'overdue' OR (status = 'sent' AND due_on < ${TODAY})), 0) AS overdue
         FROM invoices WHERE organization_id = $1 AND ($2::uuid IS NULL OR client_id = $2)`,
        [orgId, input.client_id ?? null],
      ),
      db().query(
        `WITH f AS (
           SELECT s.status, s.freight_amount, (s.created_at AT TIME ZONE '${TZ}')::date AS booked_day, (s.delivered_at AT TIME ZONE '${TZ}')::date AS delivered_day
           FROM shipments s LEFT JOIN vehicles v ON v.id = s.vehicle_id
           WHERE s.organization_id = $1 ${trendFilters.length ? `AND ${trendFilters.join(" AND ")}` : ""}
         )
         SELECT calendar.day::date AS date, to_char(calendar.day, 'Mon DD') AS day,
           COALESCE(i.revenue, 0) AS revenue, COALESCE(i.delivered, 0)::int AS delivered, COALESCE(b.loads, 0)::int AS loads
         FROM generate_series($2::date, $3::date, interval '1 day') AS calendar(day)
         LEFT JOIN (SELECT booked_day, COUNT(*) AS loads FROM f WHERE status <> 'cancelled' GROUP BY 1) b ON b.booked_day = calendar.day::date
         LEFT JOIN (SELECT delivered_day, SUM(freight_amount) AS revenue, COUNT(*) AS delivered FROM f WHERE status = 'delivered' AND delivered_day IS NOT NULL GROUP BY 1) i ON i.delivered_day = calendar.day::date
         ORDER BY calendar.day`,
        trendValues,
      ),
      db().query(
        `SELECT s.id, s.shipment_number, s.consignment_number, s.origin_city, s.destination_city, s.status, s.progress, s.eta, s.freight_amount, s.created_at,
           s.client_id, s.vehicle_id, s.load_id, s.shipment_group_id, s.payment_mode, l.load_number,
           (SELECT ii.invoice_id FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE ii.shipment_id = s.id AND i.status <> 'void' LIMIT 1) AS invoice_id,
           c.name AS client_name, d.name AS driver_name, v.registration_number, COUNT(*) OVER()::int AS total_count
         FROM shipments s JOIN clients c ON c.id = s.client_id LEFT JOIN drivers d ON d.id = s.driver_id LEFT JOIN vehicles v ON v.id = s.vehicle_id LEFT JOIN loads l ON l.id = s.load_id
         WHERE ${listWhere} ORDER BY s.created_at DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`,
        listValues,
      ),
      db().query(
        `SELECT * FROM (
           SELECT 'license' AS type, name || ' licence ' || CASE WHEN license_expires_on < ${TODAY} THEN 'expired' ELSE 'expires soon' END AS title, license_expires_on::text AS due FROM drivers WHERE organization_id = $1 AND license_expires_on <= ${TODAY} + 30
           UNION ALL SELECT 'service', registration_number || ' service ' || CASE WHEN next_service_on < ${TODAY} THEN 'overdue' ELSE 'due' END, next_service_on::text FROM vehicles WHERE organization_id = $1 AND next_service_on <= ${TODAY} + 14
           UNION ALL SELECT 'insurance', registration_number || ' insurance ' || CASE WHEN insurance_expires_on < ${TODAY} THEN 'expired' ELSE 'expiring' END, insurance_expires_on::text FROM vehicles WHERE organization_id = $1 AND insurance_expires_on <= ${TODAY} + 30
         ) a ORDER BY due LIMIT 8`,
        [orgId],
      ),
      db().query(
        `SELECT
           (SELECT COALESCE(json_agg(x ORDER BY x), '[]') FROM (SELECT DISTINCT origin_city AS x FROM shipments WHERE organization_id = $1) a) AS hubs,
           (SELECT COALESCE(json_agg(x ORDER BY x), '[]') FROM (SELECT DISTINCT origin_city || '>' || destination_city AS x FROM shipments WHERE organization_id = $1) b) AS corridors,
           (SELECT COALESCE(json_agg(x ORDER BY x), '[]') FROM (SELECT DISTINCT vehicle_type AS x FROM vehicles WHERE organization_id = $1) c) AS vehicle_types,
           (SELECT COALESCE(json_agg(json_build_object('id', id, 'name', name) ORDER BY name), '[]') FROM clients WHERE organization_id = $1) AS clients,
           (SELECT COALESCE(json_agg(json_build_object('id', id, 'name', name) ORDER BY name), '[]') FROM drivers WHERE organization_id = $1) AS drivers`,
        [orgId],
      ),
    ]);

    const pct = (a: number, b: number) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : a ? 100 : 0);
    const change = {
      revenue: pct(current.revenue, previous.revenue),
      shipments: pct(current.shipments, previous.shipments),
      delivered: pct(current.delivered, previous.delivered),
      on_time_rate: Math.round((current.on_time_rate - previous.on_time_rate) * 10) / 10,
      expenses: pct(current.expenses, previous.expenses),
      profit: pct(current.profit, previous.profit),
      margin: Math.round((current.margin - previous.margin) * 10) / 10,
    };
    const snap = snapshot.rows[0];

    return ok({
      period: { from, to, compareFrom: iso(compareFrom), compareTo: iso(compareTo), compare: input.compare },
      current, previous, change,
      shipments: { ...snap, on_time_rate: current.on_time_rate },
      fleet: fleet.rows[0],
      finance: { revenue: current.revenue, expenses: current.expenses, ...receivables.rows[0] },
      drivers: drivers.rows[0],
      trend: trend.rows,
      recentShipments: list.rows.map((row) => { const { total_count: _ignored, ...rest } = row; void _ignored; return rest; }),
      recentTotal: list.rows[0]?.total_count ?? 0,
      page: paging.page, pageSize: paging.pageSize,
      alerts: alerts.rows,
      options: options.rows[0],
    });
  } catch (error) {
    return apiError(error);
  }
}
