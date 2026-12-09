// One-off: turn old maintenance work orders (WO-…) into workshop job cards (JC-…) with an
// itemised MRER bill, then delete the old rows. Development data only: lines are dummy items
// that add up exactly to the old cost.
//
//   node scripts/convert-maintenance-to-workshop.mjs            # dry run, rolls back
//   node scripts/convert-maintenance-to-workshop.mjs --apply    # writes
//
// Expenses: a completed job keeps exactly one maintenance expense. The old linked expense
// (maintenance_id) or, failing that, the matching unlinked demo expense of the same truck/date
// is re-linked to the job card (workshop_job_id) and set to the job cost; otherwise one is added.
import { resolve } from "node:path";
import { Pool } from "pg";
import { pgConnection } from "./db-ssl.mjs";

const root = resolve(import.meta.dirname, "..");
try { process.loadEnvFile?.(resolve(root, ".env.local")); } catch { /* env from shell */ }
const APPLY = process.argv.includes("--apply");

// ---------- dummy content ----------
const int = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const WORKSHOPS = ["Own workshop", "Prime Workshop", "Karachi Fleet Care", "Hino Pak Service", "Lahore Truck Clinic", "Al-Madina Motors"];
const MECHANICS = ["Ustad Rafiq", "Ustad Aslam", "Imran Mechanic", "Shahid Auto", "Ustad Bashir", "Kashif Electric"];
const REPORTERS = ["Driver", "Fleet supervisor", "Yard in-charge", "Dispatcher"];

// category -> system + material lines [type, description, partNoPrefix, unit, qty, weight] + labour text
const TEMPLATES = {
  oil_service: { system: "service", systems: ["service", "engine"], scope: "Periodic service: change engine oil, oil, fuel and air filters; grease all points; check belts and coolant.",
    lines: [["consumable", "Engine oil 15W-40", "OIL", "ltr", 20, 45], ["part", "Oil filter", "OF", "pcs", 1, 15], ["part", "Fuel filter", "FF", "pcs", 2, 20], ["part", "Air filter element", "AF", "pcs", 1, 20]],
    labour: "Oil & filter service labour" },
  tyres: { system: "tyres", systems: ["tyres"], scope: "Replace worn tyres, fit, balance and align wheels; check air pressure of all tyres.",
    lines: [["tyre", "Tyre 11R22.5 (16 PR)", "TY", "pcs", 2, 85], ["outside", "Wheel alignment & balancing", "", "job", 1, 15]],
    labour: "Tyre fitting labour" },
  brakes: { system: "brakes", systems: ["brakes"], scope: "Brakes weak: replace brake liners, skim drums, bleed and refill brake fluid, adjust slack.",
    lines: [["part", "Brake liner set", "BL", "set", 1, 55], ["outside", "Brake drum skimming", "", "job", 1, 30], ["consumable", "Brake fluid DOT-3", "BF", "ltr", 2, 15]],
    labour: "Brake overhaul labour" },
  engine: { system: "engine", systems: ["engine", "cooling"], scope: "Engine missing and smoke: check injectors, replace gasket kit, top-up coolant and test drive.",
    lines: [["part", "Injector nozzle", "INJ", "pcs", 2, 50], ["part", "Head gasket kit", "GK", "set", 1, 35], ["consumable", "Coolant", "CL", "ltr", 10, 15]],
    labour: "Engine repair labour" },
  electrical: { system: "electrical", systems: ["electrical"], scope: "Starting problem: replace battery, check alternator charging and wiring.",
    lines: [["part", "Battery 12V 200Ah", "BAT", "pcs", 1, 75], ["part", "Alternator brush set", "ALT", "set", 1, 25]],
    labour: "Electrical work labour" },
  suspension: { system: "suspension", systems: ["suspension", "steering"], scope: "Truck pulling and noise: replace leaf spring and shock absorbers, tighten U-bolts.",
    lines: [["part", "Leaf spring (main)", "LS", "pcs", 1, 50], ["part", "Shock absorber", "SA", "pcs", 2, 35], ["part", "U-bolt set", "UB", "set", 1, 15]],
    labour: "Suspension repair labour" },
  body: { system: "body", systems: ["body", "cabin"], scope: "Body damage: denting of side panel, putty and paint; fix cabin door lock.",
    lines: [["outside", "Denting & paint job", "", "job", 1, 60], ["consumable", "Paint & putty", "PNT", "ltr", 4, 25], ["part", "Door lock assembly", "DL", "pcs", 1, 15]],
    labour: "Body work labour" },
  inspection: { system: "other", systems: ["brakes", "suspension", "electrical"], scope: "General inspection: check brakes, suspension, lights and leaks; grease and minor adjustments.",
    lines: [["consumable", "Grease & lubricants", "GR", "kg", 2, 100]],
    labour: "Inspection labour" },
  other: { system: "other", systems: ["other"], scope: "General repair as reported by the driver.",
    lines: [["part", "Spare parts", "SP", "lot", 1, 100]],
    labour: "Repair labour" },
};
function categoryOf(row) {
  if (row.category && TEMPLATES[row.category]) return row.category;
  const t = String(row.title).toLowerCase();
  if (/oil|filter|service/.test(t)) return "oil_service";
  if (/tyre|tire|wheel|alignment/.test(t)) return "tyres";
  if (/brake/.test(t)) return "brakes";
  if (/engine|injector|gasket|radiator|cool/.test(t)) return "engine";
  if (/battery|electric|alternator|light/.test(t)) return "electrical";
  if (/suspension|spring|shock/.test(t)) return "suspension";
  if (/body|paint|dent/.test(t)) return "body";
  if (/inspect|check|fitness/.test(t)) return "inspection";
  return "other";
}
const LINE_CATEGORY = { part: "parts", labour: "labor", outside: "external_service", consumable: "parts", tyre: "parts", other: "other" };
const TYPE_LABEL = { part: "Parts", labour: "Labour", outside: "Outside work", consumable: "Oil & consumables", tyre: "Tyres", other: "Other" };

/** Bill lines (integer rupees) that add up exactly to `total`. */
function billLines(row, template, total) {
  let labour = row.labor_cost != null ? Math.round(Number(row.labor_cost)) : Math.round(total * (0.25 + Math.random() * 0.15));
  labour = Math.max(0, Math.min(labour, total));
  let material = total - labour;
  const lines = [];
  const weights = template.lines.reduce((s, l) => s + l[5], 0);
  template.lines.forEach(([type, description, prefix, unit, qty, weight], index) => {
    if (material <= 0) return;
    const last = index === template.lines.length - 1;
    const share = last ? material : Math.round((total - labour) * weight / weights);
    if (share <= 0) return;
    let q = qty, price = Math.floor(share / q);
    if (price <= 0) { q = 1; price = share; }
    let amount = q * price;
    if (last && amount !== share) { q = 1; price = share; amount = share; }
    if (amount > material) { q = 1; price = material; amount = material; }
    lines.push({ type, system: template.system, description, part: prefix ? `${prefix}-${int(1000, 9999)}` : null, qty: q, unit, price });
    material -= amount;
  });
  if (material > 0) lines.push({ type: "part", system: template.system, description: "Misc. parts & hardware", part: null, qty: 1, unit: "lot", price: material });
  if (labour > 0) lines.push({ type: "labour", system: template.system, description: template.labour, part: null, qty: 1, unit: "job", price: labour });
  return lines;
}

// ---------- run ----------
const pool = new Pool({ ...pgConnection(process.env.DATABASE_URL), connectionTimeoutMillis: 10000 });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const ready = await client.query(`SELECT to_regclass('public.workshop_request_lines') AS lines,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='workshop_requests' AND column_name='self_approved') AS self_col,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='trip_expenses' AND column_name='maintenance_id') AS mid_col`);
  if (!ready.rows[0].lines || !ready.rows[0].self_col) throw new Error("Run npm run tms:migrate first (needs 0011 and 0013).");
  const hasMaintenanceId = ready.rows[0].mid_col;

  const orders = (await client.query(`SELECT *, scheduled_on::text AS s_on, completed_on::text AS c_on FROM maintenance_work_orders ORDER BY organization_id, scheduled_on, work_order_number`)).rows;
  const summary = { orders: orders.length, jobs: 0, bills: 0, lines: 0, expensesRelinked: 0, expensesAdded: 0, expensesRemoved: 0 };
  const people = new Map();
  const openPreventive = new Set((await client.query(`SELECT organization_id || ':' || vehicle_id AS k FROM workshop_jobs
    WHERE kind='preventive' AND status IN ('planned','in_progress')`)).rows.map((r) => r.k));

  for (const wo of orders) {
    const org = wo.organization_id;
    if (!people.has(org)) {
      // Requester: the company's top user (not the hidden app owner). Reviewer: another approver if any.
      const users = (await client.query(`SELECT u.id, COALESCE(MIN(r.level), 5) AS level,
          bool_or(p.code = 'workshop.approve') AS approver
        FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
        LEFT JOIN role_permissions rp ON rp.role_id = r.id AND rp.active LEFT JOIN permissions p ON p.id = rp.permission_id
        WHERE u.organization_id = $1 AND u.status = 'active' AND u.platform_admin_id IS NULL
        GROUP BY u.id ORDER BY 2, u.created_at`, [org])).rows;
      const requester = users[0]?.id ?? null;
      const reviewer = users.find((u) => u.approver && u.id !== requester)?.id ?? requester;
      people.set(org, { requester, reviewer });
    }
    const { requester, reviewer } = people.get(org);
    const category = categoryOf(wo);
    const template = TEMPLATES[category];
    const status = { scheduled: "planned", in_progress: "in_progress", completed: "completed", cancelled: "cancelled" }[wo.status];
    let kind = category === "oil_service" || category === "inspection" ? "preventive" : "corrective";
    const key = `${org}:${wo.vehicle_id}`;
    if (kind === "preventive" && (status === "planned" || status === "in_progress")) {
      if (openPreventive.has(key)) kind = "corrective"; else openPreventive.add(key);
    }
    // Dates as text: a pg date turned into a JS Date can shift a day with the machine's time zone.
    const day = (text) => new Date(`${text}T00:00:00+05:00`);
    const scheduled = day(wo.s_on);
    const at = (base, days, hour) => new Date(base.getTime() + days * 86400000 + hour * 3600000);
    const createdAt = at(scheduled, -int(1, 4), 10);
    const startedAt = status === "in_progress" || status === "completed" ? at(scheduled, 0, 9) : null;
    const closedAt = status === "completed" ? (wo.c_on ? at(day(wo.c_on), 0, 17) : at(scheduled, int(0, 2), 17))
      : status === "cancelled" ? at(scheduled, 0, 12) : null;
    const workshop = wo.workshop || pick(WORKSHOPS);
    const mechanic = wo.mechanic || pick(MECHANICS);
    const odoIn = wo.odometer_km ?? null;
    const odoOut = status === "completed" && odoIn != null ? odoIn + int(3, 25) : null;
    const scope = wo.notes?.trim().length >= 5 ? wo.notes.trim() : template.scope;
    const cost = status === "completed" ? Math.round(Number(wo.actual_cost ?? wo.estimated_cost ?? 0)) : null;
    const notes = status === "completed" ? `Work done as per job card. ${wo.title} completed and road tested.` : status === "cancelled" ? "Cancelled: work not needed after inspection." : null;

    const job = (await client.query(`INSERT INTO workshop_jobs (organization_id, vehicle_id, created_by, title, scope, kind, priority, status, scheduled_on,
        completion_notes, actual_cost, closed_at, created_at, updated_at, workshop_name, mechanic, reported_by, odometer_in, odometer_out, systems, started_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id, number`,
    [org, wo.vehicle_id, requester, wo.title, scope, kind, wo.priority, status, wo.s_on, notes, cost, closedAt, createdAt,
      workshop, mechanic, pick(REPORTERS), odoIn, odoOut, template.systems, startedAt])).rows[0];
    summary.jobs++;
    const reference = `JC-${String(job.number).padStart(5, "0")}`;
    const audit = (action, when, metadata = {}) => client.query(`INSERT INTO audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
      VALUES ($1,$2,$3,'workshop_job',$4,$5,$6)`, [org, requester, action, job.id, JSON.stringify({ ...metadata, converted_from: wo.work_order_number }), when]);
    await audit("job.created", createdAt);
    if (startedAt) await audit("job.started", startedAt);

    // MRER bill: approved for completed jobs, waiting for in-progress ones.
    const billTotal = status === "completed" ? cost : status === "in_progress" ? Math.round(Number(wo.estimated_cost ?? 0)) : 0;
    if (billTotal > 0) {
      const lines = billLines(wo, template, billTotal);
      const byType = new Map();
      lines.forEach((l) => byType.set(l.type, (byType.get(l.type) ?? 0) + l.qty * l.price));
      const main = [...byType.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const approved = status === "completed";
      const billDate = (closedAt ?? startedAt ?? scheduled).toISOString().slice(0, 10);
      const submittedAt = at(startedAt ?? scheduled, 0, 3);
      const decidedAt = approved ? at(submittedAt, 0, 2) : null;
      const self = approved && reviewer === requester;
      const bill = (await client.query(`INSERT INTO workshop_requests (job_id, requested_by, reviewed_by, category, description, vendor, amount, status,
          decision_note, decided_at, created_at, subtotal, tax_amount, discount_amount, bill_number, bill_date, self_approved)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$7,0,0,$12,$13,$14) RETURNING id, number`,
      [job.id, requester, approved ? reviewer : null, LINE_CATEGORY[main], lines.map((l) => l.description).join(", ").slice(0, 2000), workshop, billTotal,
        approved ? "approved" : "pending", approved ? "Checked with the workshop bill." : null, decidedAt, submittedAt, `B-${int(1000, 99999)}`, billDate, self])).rows[0];
      summary.bills++;
      for (const [index, l] of lines.entries()) {
        await client.query(`INSERT INTO workshop_request_lines (request_id, line_no, line_type, system, description, part_number, quantity, unit, unit_price)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [bill.id, index + 1, l.type, l.system, l.description, l.part, l.qty, l.unit, l.price]);
        summary.lines++;
      }
      await audit("mrer.submitted", submittedAt, { number: bill.number, amount: billTotal });
      if (approved) await audit("mrer.approved", decidedAt, { number: bill.number, ...(self && { self_approved: true }) });

      if (approved) {
        const split = [...byType.entries()].sort((a, b) => b[1] - a[1]).map(([t, v]) => `${TYPE_LABEL[t]} Rs ${v.toLocaleString("en-PK")}`).join(", ");
        const expenseNotes = `Job card ${reference} · ${split}`;
        // Re-use the old expense of this work order, else the demo expense of the same truck around that date.
        const linked = hasMaintenanceId ? (await client.query(`SELECT id FROM trip_expenses WHERE maintenance_id = $1 LIMIT 1`, [wo.id])).rows[0] : undefined;
        const match = linked ?? (await client.query(`SELECT id FROM trip_expenses
          WHERE organization_id=$1 AND vehicle_id=$2 AND category='maintenance' AND workshop_job_id IS NULL
            ${hasMaintenanceId ? "AND maintenance_id IS NULL" : ""}
            AND incurred_at BETWEEN $3::timestamptz - interval '2 days' AND $4::timestamptz + interval '2 days'
          ORDER BY abs(extract(epoch FROM incurred_at - $3::timestamptz)) LIMIT 1`, [org, wo.vehicle_id, scheduled, closedAt])).rows[0];
        if (match) {
          await client.query(`UPDATE trip_expenses SET workshop_job_id=$2, ${hasMaintenanceId ? "maintenance_id=NULL," : ""} amount=$3, vendor=$4,
              receipt_number=$5, notes=$6, incurred_at=$7 WHERE id=$1`, [match.id, job.id, cost, workshop, reference, expenseNotes, closedAt]);
          summary.expensesRelinked++;
        } else {
          await client.query(`INSERT INTO trip_expenses (organization_id, expense_number, vehicle_id, category, vendor, amount, status, incurred_at, receipt_number, notes, workshop_job_id)
            VALUES ($1,$2,$3,'maintenance',$4,$5,'paid',$6,$7,$8,$9)`, [org, `EXP-${reference}`, wo.vehicle_id, workshop, cost, closedAt, reference, expenseNotes, job.id]);
          summary.expensesAdded++;
        }
        await audit("job.expense_recorded", closedAt);
      }
    }
    if (status === "completed" || status === "cancelled") await audit(`job.${status}`, closedAt, { actual_cost: cost });
    // An old expense of a work order that did not end up completed is dropped with it.
    if (hasMaintenanceId && status !== "completed") {
      summary.expensesRemoved += (await client.query(`DELETE FROM trip_expenses WHERE maintenance_id = $1`, [wo.id])).rowCount;
    }
  }

  await client.query("DELETE FROM maintenance_work_orders WHERE id = ANY($1::uuid[])", [orders.map((o) => o.id)]);
  console.table(summary);
  if (APPLY) { await client.query("COMMIT"); console.log("Converted and saved."); }
  else { await client.query("ROLLBACK"); console.log("Dry run only: nothing saved. Re-run with --apply to write."); }
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
