import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { label } from "@/lib/labels";

type Item = { id: string; type: string; severity: "info" | "warning" | "danger"; title: string; detail: string; href: string; at: string | null };

/**
 * Live alerts for the topbar bell + sidebar badge counts.
 * Each alert family respects its toggle in Settings → Notifications / Tracking (default on)
 * and the viewer's module permissions.
 */
export async function GET() {
  try {
    const user = await requireUser();
    const orgId = user.organizationId;
    const can = (permission: string) => user.permissions.includes(permission);
    const settingsRow = await db().query("SELECT settings FROM organizations WHERE id = $1", [orgId]);
    const settings = (settingsRow.rows[0]?.settings ?? {}) as Record<string, unknown>;
    const on = (key: string) => settings[key] !== false;

    const [counts, late, pending, service, documents, overdue, incidents, hours] = await Promise.all([
      db().query(
        `SELECT
           (SELECT COUNT(*) FROM shipments WHERE organization_id = $1 AND status NOT IN ('delivered','cancelled'))::int AS active_shipments,
           (SELECT COUNT(*) FROM shipments WHERE organization_id = $1 AND status = 'pending' AND load_id IS NULL)::int AS unassigned,
           (SELECT COUNT(*) FROM invoices WHERE organization_id = $1 AND (status = 'overdue' OR (status = 'sent' AND due_on < CURRENT_DATE)))::int AS overdue_invoices,
           (SELECT COUNT(*) FROM maintenance_work_orders WHERE organization_id = $1 AND status IN ('scheduled','in_progress') AND scheduled_on <= CURRENT_DATE + 7)::int AS maintenance_due,
           (SELECT COUNT(*) FROM compliance_incidents WHERE organization_id = $1 AND status <> 'resolved')::int AS open_incidents`,
        [orgId],
      ),
      db().query(`SELECT id, shipment_number, origin_city, destination_city, eta FROM shipments WHERE organization_id = $1 AND (status = 'delayed' OR (status = 'in_transit' AND eta < now())) ORDER BY eta LIMIT 5`, [orgId]),
      db().query(`SELECT COUNT(*)::int AS n, MIN(created_at) AS oldest FROM shipments WHERE organization_id = $1 AND status = 'pending' AND load_id IS NULL`, [orgId]),
      db().query(`SELECT id, registration_number, next_service_on FROM vehicles WHERE organization_id = $1 AND next_service_on <= CURRENT_DATE + 7 ORDER BY next_service_on LIMIT 5`, [orgId]),
      db().query(
        `SELECT * FROM (
           SELECT id, 'Driver licence' AS doc, name AS who, license_expires_on AS due FROM drivers WHERE organization_id = $1 AND license_expires_on <= CURRENT_DATE + 30
           UNION ALL SELECT id, 'Insurance', registration_number, insurance_expires_on FROM vehicles WHERE organization_id = $1 AND insurance_expires_on <= CURRENT_DATE + 30
           UNION ALL SELECT id, 'Fitness certificate', registration_number, fitness_expires_on FROM vehicles WHERE organization_id = $1 AND fitness_expires_on <= CURRENT_DATE + 30
         ) d ORDER BY due LIMIT 6`,
        [orgId],
      ),
      db().query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount - amount_paid), 0) AS amount FROM invoices WHERE organization_id = $1 AND (status = 'overdue' OR (status = 'sent' AND due_on < CURRENT_DATE))`, [orgId]),
      db().query(`SELECT id, incident_number, incident_type, severity, location, occurred_at FROM compliance_incidents WHERE organization_id = $1 AND status <> 'resolved' AND severity IN ('high','critical') ORDER BY occurred_at DESC LIMIT 4`, [orgId]),
      db().query(`SELECT id, name, current_hours FROM drivers WHERE organization_id = $1 AND current_hours >= 7 ORDER BY current_hours DESC LIMIT 4`, [orgId]),
    ]);

    const items: Item[] = [];
    if (on("dispatch_alerts") && (can("nav.shipments") || can("nav.routes"))) {
      for (const s of late.rows) items.push({ id: `late-${s.id}`, type: "dispatch", severity: "danger", title: `${s.shipment_number} is running late`, detail: `${s.origin_city} → ${s.destination_city} · Expected arrival was ${new Date(s.eta).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" })}`, href: `/shipments?q=${encodeURIComponent(s.shipment_number)}`, at: s.eta });
      if (pending.rows[0].n) items.push({ id: `pending-${pending.rows[0].n}`, type: "dispatch", severity: "warning", title: `${pending.rows[0].n} shipment(s) waiting for a truck`, detail: "Put them on a truck in Trip planning", href: "/routes", at: pending.rows[0].oldest });
    }
    if (on("maintenance_alerts") && (can("nav.maintenance") || can("nav.fleet"))) {
      for (const v of service.rows) items.push({ id: `service-${v.id}`, type: "maintenance", severity: v.next_service_on < new Date().toISOString().slice(0, 10) ? "danger" : "warning", title: `${v.registration_number} service ${v.next_service_on < new Date().toISOString().slice(0, 10) ? "overdue" : "due"}`, detail: `Service date ${v.next_service_on}`, href: `/maintenance?q=${encodeURIComponent(v.registration_number)}`, at: v.next_service_on });
    }
    if (on("maintenance_alerts") && (can("nav.compliance") || can("nav.fleet") || can("nav.drivers"))) {
      for (const d of documents.rows) {
        const expired = d.due < new Date().toISOString().slice(0, 10);
        items.push({ id: `doc-${d.doc}-${d.id}`, type: "compliance", severity: expired ? "danger" : "warning", title: `${d.doc} ${expired ? "expired" : "expiring"} · ${d.who}`, detail: `${expired ? "Expired on" : "Expires on"} ${d.due}`, href: "/compliance", at: d.due });
      }
    }
    if (on("invoice_alerts") && can("nav.invoices") && overdue.rows[0].n) {
      items.push({ id: `overdue-${overdue.rows[0].n}`, type: "finance", severity: "warning", title: `${overdue.rows[0].n} overdue invoice(s)`, detail: `PKR ${Math.round(Number(overdue.rows[0].amount)).toLocaleString("en-PK")} unpaid after due date`, href: "/invoices?status=overdue", at: null });
    }
    if (on("email_alerts") && can("nav.compliance")) {
      for (const x of incidents.rows) items.push({ id: `inc-${x.id}`, type: "incident", severity: x.severity === "critical" ? "danger" : "warning", title: `${x.incident_number}: ${label("incidentType", x.incident_type)} (${label("severity", x.severity)})`, detail: x.location ?? "Open problem", href: "/compliance", at: x.occurred_at });
    }
    if (on("driver_hours_alerts") && can("nav.drivers")) {
      for (const d of hours.rows) items.push({ id: `hours-${d.id}`, type: "drivers", severity: Number(d.current_hours) >= 9 ? "danger" : "warning", title: `${d.name} close to driving-hours limit`, detail: `${d.current_hours} driving hours today`, href: `/drivers?q=${encodeURIComponent(d.name)}`, at: null });
    }

    const c = counts.rows[0];
    return ok({
      items,
      counts: {
        "/shipments": can("nav.shipments") ? c.active_shipments : 0,
        "/routes": can("nav.routes") ? c.unassigned : 0,
        "/invoices": can("nav.invoices") ? c.overdue_invoices : 0,
        "/maintenance": can("nav.maintenance") ? c.maintenance_due : 0,
        "/compliance": can("nav.compliance") ? c.open_incidents : 0,
      },
    });
  } catch (error) { return apiError(error); }
}
