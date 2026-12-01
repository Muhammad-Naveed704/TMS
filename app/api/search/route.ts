import { apiError, ok } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { label } from "@/lib/labels";
import { invoiceDisplayStatusSql } from "@/lib/server/invoices";
import { requireUser } from "@/lib/server/auth";

type Hit = { group: string; label: string; sub: string; href: string };

/** Global search for the topbar (⌘K). Only searches modules the viewer may open. */
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    if (q.length < 2) return ok([]);
    const like = `%${q}%`;
    const org = user.organizationId;
    const can = (p: string) => user.permissions.includes(p);
    const jobs: Promise<Hit[]>[] = [];
    const run = (permission: string, sql: string, map: (row: Record<string, string>) => Hit) => {
      if (can(permission)) jobs.push(db().query(sql, [org, like]).then((r) => r.rows.map(map)));
    };
    run("nav.shipments", `SELECT s.shipment_number, s.consignment_number, s.status, s.origin_city, s.destination_city, c.name AS client FROM shipments s JOIN clients c ON c.id = s.client_id
      WHERE s.organization_id = $1 AND (s.shipment_number ILIKE $2 OR s.consignment_number ILIKE $2 OR c.name ILIKE $2) ORDER BY s.created_at DESC LIMIT 5`,
      (r) => ({ group: "Shipments", label: `${r.shipment_number} · ${r.client}`, sub: `${r.origin_city} → ${r.destination_city} · ${label("shipment", r.status)}`, href: `/shipments?q=${encodeURIComponent(r.shipment_number)}` }));
    run("nav.routes", `SELECT l.load_number, l.status, l.origin_city, l.destination_city, v.registration_number FROM loads l JOIN vehicles v ON v.id = l.vehicle_id
      WHERE l.organization_id = $1 AND (l.load_number ILIKE $2 OR v.registration_number ILIKE $2) ORDER BY l.created_at DESC LIMIT 4`,
      (r) => ({ group: "Loads", label: `${r.load_number} · ${r.registration_number}`, sub: `${r.origin_city} → ${r.destination_city} · ${label("load", r.status)}`, href: "/routes" }));
    run("nav.clients", `SELECT name, code, contact_name FROM clients WHERE organization_id = $1 AND (name ILIKE $2 OR code ILIKE $2 OR contact_name ILIKE $2) ORDER BY name LIMIT 4`,
      (r) => ({ group: "Clients", label: r.name, sub: `${r.code}${r.contact_name ? ` · ${r.contact_name}` : ""}`, href: `/clients?q=${encodeURIComponent(r.name)}` }));
    run("nav.fleet", `SELECT registration_number, make, model, status FROM vehicles WHERE organization_id = $1 AND (registration_number ILIKE $2 OR make ILIKE $2 OR model ILIKE $2) ORDER BY registration_number LIMIT 4`,
      (r) => ({ group: "Vehicles", label: r.registration_number, sub: `${r.make} ${r.model} · ${label("vehicle", r.status)}`, href: `/fleet?q=${encodeURIComponent(r.registration_number)}` }));
    run("nav.drivers", `SELECT name, employee_code, status FROM drivers WHERE organization_id = $1 AND (name ILIKE $2 OR employee_code ILIKE $2 OR phone ILIKE $2) ORDER BY name LIMIT 4`,
      (r) => ({ group: "Drivers", label: r.name, sub: `${r.employee_code} · ${label("driver", r.status)}`, href: `/drivers?q=${encodeURIComponent(r.name)}` }));
    run("nav.invoices", `SELECT i.invoice_number, ${invoiceDisplayStatusSql("i")} AS status, c.name AS client FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.organization_id = $1 AND i.invoice_number ILIKE $2 ORDER BY i.issued_on DESC LIMIT 4`,
      (r) => ({ group: "Invoices", label: r.invoice_number, sub: `${r.client} · ${label("invoice", r.status)}`, href: `/invoices?q=${encodeURIComponent(r.invoice_number)}` }));
    return ok((await Promise.all(jobs)).flat());
  } catch (error) { return apiError(error); }
}
