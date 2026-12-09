import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  categoryLineType, jobKinds, jobNumber, jobPriorities, jobStatuses, lineTypes, vehicleSystems,
  type CostBreakdown, type LineType, type WorkshopJob,
} from "@/lib/workshop";
import { HttpError } from "./api";
import { type AuthUser } from "./auth";
import { AuthError } from "./auth-errors";
import { db, transaction } from "./db";

const money = z.number().min(0).max(100_000_000).multipleOf(0.01);
const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || null);
const odometer = z.number().int().min(0).max(9_999_999).optional().nullable();
const jobFields = {
  title: z.string().trim().min(3).max(140),
  scope: z.string().trim().min(5).max(3000),
  kind: z.enum(jobKinds),
  priority: z.enum(jobPriorities),
  scheduled_on: z.iso.date(),
  workshop_name: optionalText(140),
  mechanic: optionalText(140),
  reported_by: optionalText(140),
  odometer_in: odometer,
  systems: z.array(z.enum(vehicleSystems)).max(vehicleSystems.length).default([]),
};
const jobId = z.uuid();
const lineSchema = z.object({
  line_type: z.enum(lineTypes),
  system: z.enum(vehicleSystems).default("other"),
  description: z.string().trim().min(2).max(300),
  part_number: optionalText(80),
  quantity: z.number().positive().max(100_000).multipleOf(0.01),
  unit: optionalText(20),
  unit_price: money,
});
export const indexQuery = z.object({
  q: z.string().trim().max(120).optional(),
  filter: z.enum(["all", "review", ...jobStatuses]).default("all"),
  before: z.coerce.number().int().positive().optional(),
});
export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), vehicle_id: z.uuid(), ...jobFields }),
  z.object({ action: z.literal("edit"), job_id: jobId, ...jobFields }),
  z.object({ action: z.literal("start"), job_id: jobId, odometer_in: odometer, mechanic: optionalText(140) }),
  z.object({ action: z.literal("cancel"), job_id: jobId, note: z.string().trim().min(5).max(1000) }),
  z.object({
    action: z.literal("complete"), job_id: jobId, note: z.string().trim().min(5).max(3000),
    actual_cost: money.optional(), odometer_out: odometer, next_service_on: z.iso.date().optional(),
  }),
  z.object({
    action: z.literal("request"), job_id: jobId,
    vendor: optionalText(140), bill_number: optionalText(60), bill_date: z.iso.date().optional().nullable(),
    description: z.string().trim().max(2000).optional(),
    tax_amount: money.default(0), discount_amount: money.default(0),
    lines: z.array(lineSchema).min(1).max(60),
  }),
  z.object({ action: z.literal("decide"), job_id: jobId, request_id: z.uuid(), decision: z.enum(["approved", "rejected", "withdrawn"]), note: z.string().trim().max(1000).optional() }),
]);
type Command = z.infer<typeof commandSchema>;

const jobSelect = `
  SELECT j.*, v.registration_number, TRIM(COALESCE(v.make, '') || ' ' || COALESCE(v.model, '')) AS vehicle_model,
         spend.approved, spend.pending, spend.pending_amount, spend.requests_count
  FROM workshop_jobs j
  JOIN vehicles v ON v.id = j.vehicle_id AND v.organization_id = j.organization_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0) AS approved,
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
           COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS pending_amount,
           COUNT(*) FILTER (WHERE status <> 'withdrawn')::int AS requests_count
    FROM workshop_requests r WHERE r.job_id = j.id
  ) spend`;

export async function listWorkshop(actor: AuthUser, query: z.infer<typeof indexQuery>) {
  const params: unknown[] = [actor.organizationId];
  const filters = ["j.organization_id = $1"];
  if (query.before) {
    params.push(query.before);
    filters.push(`j.number < $${params.length}`);
  }
  if (query.q) {
    params.push(`%${query.q}%`);
    const term = `$${params.length}`;
    filters.push(`(j.title ILIKE ${term} OR v.registration_number ILIKE ${term} OR j.workshop_name ILIKE ${term} OR j.mechanic ILIKE ${term} OR ('JC-' || lpad(j.number::text, GREATEST(5, length(j.number::text)), '0')) ILIKE ${term})`);
  }
  if (query.filter === "review") filters.push("spend.pending > 0");
  else if (query.filter !== "all") {
    params.push(query.filter);
    filters.push(`j.status = $${params.length}`);
  }
  const [page, counts] = await Promise.all([
    db().query<WorkshopJob>(`${jobSelect} WHERE ${filters.join(" AND ")} ORDER BY j.number DESC LIMIT 26`, params),
    db().query(`SELECT
      COUNT(*) FILTER (WHERE status = 'planned')::int AS planned,
      COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
      COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
      COALESCE(SUM(actual_cost) FILTER (WHERE status = 'completed'
        AND date_trunc('month', closed_at AT TIME ZONE 'Asia/Karachi') = date_trunc('month', now() AT TIME ZONE 'Asia/Karachi')), 0) AS month_cost,
      (SELECT COUNT(*)::int FROM workshop_requests r JOIN workshop_jobs j ON j.id = r.job_id
        WHERE j.organization_id = $1 AND r.status = 'pending') AS review
      FROM workshop_jobs WHERE organization_id = $1`, [actor.organizationId]),
  ]);
  const jobs = page.rows.slice(0, 25);
  return { jobs, next: page.rows.length > 25 ? jobs[24].number : null, counts: counts.rows[0] };
}

export async function serviceVehicles(actor: AuthUser) {
  // Preventive-maintenance queue: next service date per truck, its open preventive job (if any)
  // and the last completed preventive job (date, cost, km) for context.
  const result = await db().query(`SELECT v.id, v.registration_number, v.make, v.model, v.next_service_on::text AS next_service_on, v.odometer_km,
      (v.next_service_on - (now() AT TIME ZONE 'Asia/Karachi')::date)::int AS due_in,
      open_job.id IS NOT NULL AS open_preventive, open_job.id AS open_job_id, open_job.number AS open_job_number, open_job.status AS open_job_status,
      open_job.scheduled_on::text AS open_job_on,
      last_job.closed_at AS last_service_at, last_job.actual_cost AS last_service_cost, last_job.odometer_out AS last_service_km
    FROM vehicles v
    LEFT JOIN LATERAL (SELECT j.id, j.number, j.status, j.scheduled_on FROM workshop_jobs j
      WHERE j.organization_id = v.organization_id AND j.vehicle_id = v.id AND j.kind = 'preventive' AND j.status IN ('planned','in_progress')
      ORDER BY j.scheduled_on LIMIT 1) open_job ON true
    LEFT JOIN LATERAL (SELECT j.closed_at, j.actual_cost, j.odometer_out FROM workshop_jobs j
      WHERE j.organization_id = v.organization_id AND j.vehicle_id = v.id AND j.kind = 'preventive' AND j.status = 'completed'
      ORDER BY j.closed_at DESC NULLS LAST LIMIT 1) last_job ON true
    WHERE v.organization_id = $1
    ORDER BY v.next_service_on NULLS LAST, v.registration_number`, [actor.organizationId]);
  return result.rows;
}

type RequestRow = {
  status: string; category: string; amount: string; tax_amount: string; discount_amount: string;
  lines: { line_type: LineType; system: string; amount: string }[];
};

/** Approved spend by line type and by system. An old single-amount MRER counts under its category, system "other". */
function breakdown(requests: RequestRow[]): CostBreakdown {
  const costs: CostBreakdown = { by_type: {}, by_system: {}, approved: 0, pending: 0, tax: 0, discount: 0 };
  for (const request of requests) {
    if (request.status === "pending") costs.pending += Number(request.amount);
    if (request.status !== "approved") continue;
    costs.approved += Number(request.amount);
    costs.tax += Number(request.tax_amount);
    costs.discount += Number(request.discount_amount);
    if (request.lines.length) {
      for (const line of request.lines) {
        costs.by_type[line.line_type] = (costs.by_type[line.line_type] ?? 0) + Number(line.amount);
        costs.by_system[line.system] = (costs.by_system[line.system] ?? 0) + Number(line.amount);
      }
    } else {
      const type = categoryLineType[request.category] ?? "other";
      const net = Number(request.amount);
      costs.by_type[type] = (costs.by_type[type] ?? 0) + net;
      costs.by_system.other = (costs.by_system.other ?? 0) + net;
    }
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  costs.approved = round(costs.approved); costs.pending = round(costs.pending);
  return costs;
}

/** Active users, other than `userId`, who hold workshop.approve (roles minus personal overrides). */
async function otherApprovers(client: Pick<PoolClient, "query">, orgId: string, userId: string) {
  const result = await client.query<{ count: number }>(`SELECT COUNT(DISTINCT u.id)::int AS count
    FROM users u JOIN user_roles ur ON ur.user_id = u.id
    JOIN role_permissions rp ON rp.role_id = ur.role_id AND rp.active
    JOIN permissions p ON p.id = rp.permission_id AND p.code = 'workshop.approve'
    WHERE u.organization_id = $1 AND u.status = 'active' AND u.id <> $2 AND u.platform_admin_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM user_permission_overrides upo WHERE upo.user_id = u.id AND upo.permission_id = p.id)`, [orgId, userId]);
  return result.rows[0]?.count ?? 0;
}

export async function workshopDetail(actor: AuthUser, id: string) {
  const params = [actor.organizationId, id];
  const [job, requests, history, company, approvers] = await Promise.all([
    db().query(`${jobSelect} WHERE j.organization_id = $1 AND j.id = $2`, params),
    db().query(`SELECT r.*, sender.name AS requester, reviewer.name AS reviewer,
        COALESCE((SELECT json_agg(json_build_object('id', l.id, 'line_no', l.line_no, 'line_type', l.line_type, 'system', l.system,
            'description', l.description, 'part_number', l.part_number, 'quantity', l.quantity, 'unit', l.unit,
            'unit_price', l.unit_price, 'amount', l.amount) ORDER BY l.line_no)
          FROM workshop_request_lines l WHERE l.request_id = r.id), '[]'::json) AS lines
      FROM workshop_requests r JOIN workshop_jobs j ON j.id = r.job_id
      LEFT JOIN users sender ON sender.id = r.requested_by AND sender.organization_id = j.organization_id
      LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by AND reviewer.organization_id = j.organization_id
      WHERE j.organization_id = $1 AND j.id = $2 ORDER BY r.number DESC`, params),
    db().query(`SELECT a.id, a.action, a.created_at, a.metadata, u.name AS actor
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id AND u.organization_id = a.organization_id
      WHERE a.organization_id = $1 AND a.entity_id = $2 AND a.entity_type = 'workshop_job'
      ORDER BY a.created_at DESC, a.id DESC`, params),
    db().query("SELECT name, address, phone FROM organizations WHERE id = $1", [actor.organizationId]),
    otherApprovers(db(), actor.organizationId, actor.id),
  ]);
  if (!job.rowCount) throw new HttpError("Job card not found", 404);
  return { job: job.rows[0], requests: requests.rows, costs: breakdown(requests.rows as RequestRow[]), history: history.rows,
    company: company.rows[0] ?? { name: "", address: null, phone: null }, other_approvers: approvers };
}

async function recordEvent(client: PoolClient, actor: AuthUser, id: string, action: string, metadata = {}) {
  await client.query(`INSERT INTO audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
    VALUES ($1,$2,$3,'workshop_job',$4,$5)`, [actor.organizationId, actor.id, action, id, JSON.stringify(metadata)]);
}

async function checkPreventiveJob(client: PoolClient, orgId: string, vehicleId: string, exceptId: string | null) {
  // Serialize preventive scheduling on the vehicle, including two concurrent create requests.
  const vehicle = await client.query("SELECT id FROM vehicles WHERE id=$1 AND organization_id=$2 FOR NO KEY UPDATE", [vehicleId, orgId]);
  if (!vehicle.rowCount) throw new HttpError("Vehicle not found", 404);
  const existing = await client.query(`SELECT 1 FROM workshop_jobs WHERE organization_id=$1 AND vehicle_id=$2
    AND kind='preventive' AND status IN ('planned','in_progress') AND id IS DISTINCT FROM $3::uuid LIMIT 1`, [orgId, vehicleId, exceptId]);
  if (existing.rowCount) throw new HttpError("This vehicle already has an open preventive job");
}

const LINE_CATEGORY: Record<LineType, string> = { part: "parts", labour: "labor", outside: "external_service", consumable: "parts", tyre: "parts", other: "other" };
const TYPE_LABEL: Record<string, string> = { part: "Parts", labour: "Labour", outside: "Outside work", consumable: "Oil & consumables", tyre: "Tyres", other: "Other" };

export async function runWorkshopCommand(actor: AuthUser, command: Command) {
  return transaction(async (client) => {
    if (command.action === "create") {
      if (command.kind === "preventive") await checkPreventiveJob(client, actor.organizationId, command.vehicle_id, null);
      const result = await client.query<{ id: string }>(`INSERT INTO workshop_jobs
        (organization_id, vehicle_id, created_by, title, scope, kind, priority, scheduled_on, workshop_name, mechanic, reported_by, odometer_in, systems)
        SELECT $1, v.id, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13 FROM vehicles v WHERE v.id=$2 AND v.organization_id=$1 RETURNING id`,
      [actor.organizationId, command.vehicle_id, actor.id, command.title, command.scope, command.kind, command.priority, command.scheduled_on,
        command.workshop_name, command.mechanic, command.reported_by, command.odometer_in ?? null, command.systems]);
      if (!result.rowCount) throw new HttpError("Vehicle not found", 404);
      const { id } = result.rows[0];
      await recordEvent(client, actor, id, "job.created");
      return { id };
    }

    const id = command.job_id;
    const result = await client.query<Pick<WorkshopJob, "status" | "vehicle_id" | "kind" | "number" | "odometer_in" | "workshop_name">>(
      "SELECT status, vehicle_id, kind, number, odometer_in, workshop_name FROM workshop_jobs WHERE organization_id=$1 AND id=$2 FOR NO KEY UPDATE",
      [actor.organizationId, id],
    );
    if (!result.rowCount) throw new HttpError("Job card not found", 404);
    const job = result.rows[0];
    if (job.status === "completed" || job.status === "cancelled") throw new HttpError("This job card is closed");

    switch (command.action) {
      case "edit":
        // Details can be corrected while the job is open; only the plan (type / date) is locked once work starts.
        if (command.kind === "preventive" && job.kind !== "preventive") await checkPreventiveJob(client, actor.organizationId, job.vehicle_id, id);
        await client.query(`UPDATE workshop_jobs SET title=$1, scope=$2, kind=$3, priority=$4, scheduled_on=$5,
            workshop_name=$6, mechanic=$7, reported_by=$8, odometer_in=$9, systems=$10, updated_at=now()
          WHERE id=$11`, [command.title, command.scope, command.kind, command.priority, command.scheduled_on,
          command.workshop_name, command.mechanic, command.reported_by, command.odometer_in ?? null, command.systems, id]);
        await recordEvent(client, actor, id, "job.edited");
        break;
      case "start":
        if (job.status !== "planned") throw new HttpError("Only planned job cards can be started");
        await client.query(`UPDATE workshop_jobs SET status='in_progress', started_at=now(),
            odometer_in=COALESCE($2, odometer_in), mechanic=COALESCE($3, mechanic), updated_at=now() WHERE id=$1`,
        [id, command.odometer_in ?? null, command.mechanic]);
        await recordEvent(client, actor, id, "job.started");
        break;
      case "request": {
        const subtotal = Math.round(command.lines.reduce((sum, line) => sum + Math.round(line.quantity * line.unit_price * 100) / 100, 0) * 100) / 100;
        const total = Math.round((subtotal + command.tax_amount - command.discount_amount) * 100) / 100;
        if (total <= 0) throw new HttpError("The MRER total must be more than zero", 422);
        // The biggest line type decides the old category column (kept for older reports).
        const byType = new Map<LineType, number>();
        command.lines.forEach((line) => byType.set(line.line_type, (byType.get(line.line_type) ?? 0) + line.quantity * line.unit_price));
        const main = [...byType.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const summary = command.description || command.lines.map((line) => line.description).join(", ").slice(0, 2000);
        const inserted = await client.query<{ id: string; number: number }>(`INSERT INTO workshop_requests
          (job_id, requested_by, category, description, vendor, amount, subtotal, tax_amount, discount_amount, bill_number, bill_date)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, number`,
        [id, actor.id, LINE_CATEGORY[main], summary.length >= 5 ? summary : `${summary} (MRER)`, command.vendor, total, subtotal,
          command.tax_amount, command.discount_amount, command.bill_number, command.bill_date ?? null]);
        const request = inserted.rows[0];
        for (const [index, line] of command.lines.entries()) {
          await client.query(`INSERT INTO workshop_request_lines
            (request_id, line_no, line_type, system, description, part_number, quantity, unit, unit_price)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [request.id, index + 1, line.line_type, line.system, line.description, line.part_number, line.quantity, line.unit, line.unit_price]);
        }
        await recordEvent(client, actor, id, "mrer.submitted", { number: request.number, amount: total });
        break;
      }
      case "decide": {
        const request = await client.query<{ number: number; requested_by: string | null; status: string }>(
          "SELECT number, requested_by, status FROM workshop_requests WHERE job_id=$1 AND id=$2", [id, command.request_id],
        );
        const pending = request.rows[0];
        if (!pending) throw new HttpError("MRER not found", 404);
        if (pending.status !== "pending") throw new HttpError("This MRER has already been decided");
        const withdrawing = command.decision === "withdrawn";
        let selfApproved = false;
        if (withdrawing) {
          if (pending.requested_by !== actor.id) throw new AuthError("Only the requester can withdraw this MRER", 403);
        } else {
          if (!actor.permissions.includes("workshop.approve")) throw new AuthError("Workshop approval permission is required", 403);
          if (pending.requested_by === actor.id) {
            // Four-eyes rule: when someone else can approve, they must. A company with a single approver
            // may self-approve; it is flagged on the bill and in the history.
            if (await otherApprovers(client, actor.organizationId, actor.id)) throw new AuthError("Another reviewer must decide your MRER", 403);
            selfApproved = true;
          }
        }
        if (command.decision === "rejected" && !command.note) throw new HttpError("Enter a reason for rejecting the MRER", 422);
        await client.query(`UPDATE workshop_requests SET status=$1, reviewed_by=$2, decision_note=$3, decided_at=now(), self_approved=$5
          WHERE id=$4`, [command.decision, withdrawing ? null : actor.id, command.note || null, command.request_id, selfApproved]);
        await recordEvent(client, actor, id, `mrer.${command.decision}`, { number: pending.number, note: command.note, ...(selfApproved && { self_approved: true }) });
        break;
      }
      case "cancel":
      case "complete": {
        if (command.action === "complete" && job.status !== "in_progress") throw new HttpError("Start the job before completing it");
        const totals = await client.query<{ pending: boolean; approved: string }>(`SELECT
          COALESCE(bool_or(status='pending'),false) AS pending,
          COALESCE(SUM(amount) FILTER (WHERE status='approved'),0) AS approved
          FROM workshop_requests WHERE job_id=$1`, [id]);
        if (totals.rows[0].pending) throw new HttpError("Resolve or withdraw every pending MRER before closing this job");
        const approved = Number(totals.rows[0].approved);
        // The MRER book is the bill of the job: by default the actual cost is the approved total.
        const cost = command.action === "complete" ? (command.actual_cost ?? approved) : 0;
        if (cost > approved + 0.001) throw new HttpError("Actual cost is more than the approved MRERs. Add an MRER for the extra amount first.", 422);
        if (command.action === "complete" && command.odometer_out != null && job.odometer_in != null && command.odometer_out < job.odometer_in) {
          throw new HttpError("Odometer out cannot be less than odometer in", 422);
        }
        if (command.action === "complete" && command.odometer_out != null && job.odometer_in != null && command.odometer_out - job.odometer_in > 2000) {
          throw new HttpError(`Odometer out is ${command.odometer_out - job.odometer_in} km more than odometer in. Check the reading (a workshop visit is usually a short road test).`, 422);
        }
        if (command.action === "complete" && command.next_service_on) {
          if (job.kind !== "preventive") throw new HttpError("Only preventive jobs can set the next service date", 422);
          const rescheduled = await client.query(`UPDATE vehicles SET next_service_on=$1::date
            WHERE id=$2 AND organization_id=$3 AND $1::date > (now() AT TIME ZONE 'Asia/Karachi')::date`,
          [command.next_service_on, job.vehicle_id, actor.organizationId]);
          if (!rescheduled.rowCount) throw new HttpError("Next service date must be in the future", 422);
        }
        const status = command.action === "complete" ? "completed" : "cancelled";
        await client.query(`UPDATE workshop_jobs SET status=$1, actual_cost=$2, completion_notes=$3, closed_at=now(), updated_at=now(),
            odometer_out=COALESCE($5, odometer_out)
          WHERE id=$4`, [status, status === "completed" ? cost : null, command.note, id, command.action === "complete" ? command.odometer_out ?? null : null]);
        if (status === "completed" && cost > 0) {
          const reference = jobNumber(job.number);
          // One maintenance expense for the job; the note keeps the MRER split (parts / labour / ...).
          const split = await client.query<{ line_type: string; amount: string }>(`SELECT l.line_type, SUM(l.amount) AS amount
            FROM workshop_request_lines l JOIN workshop_requests r ON r.id = l.request_id
            WHERE r.job_id = $1 AND r.status = 'approved' GROUP BY 1 ORDER BY 2 DESC`, [id]);
          const parts = split.rows.map((row) => `${TYPE_LABEL[row.line_type] ?? row.line_type} Rs ${Math.round(Number(row.amount)).toLocaleString("en-PK")}`).join(", ");
          await client.query(`INSERT INTO trip_expenses
            (organization_id, expense_number, vehicle_id, category, vendor, amount, status, receipt_number, notes, workshop_job_id)
            VALUES ($1,$2,$3,'maintenance',$4,$5,'pending',$6,$7,$8)`,
          [actor.organizationId, `EXP-${reference}`, job.vehicle_id, job.workshop_name || "Workshop", cost, reference,
            [`Job card ${reference}`, parts, command.note].filter(Boolean).join(" · ").slice(0, 2000), id]);
          await recordEvent(client, actor, id, "job.expense_recorded");
        }
        await recordEvent(client, actor, id, `job.${status}`, { note: command.note, actual_cost: status === "completed" ? cost : null });
        break;
      }
    }
    return { id };
  });
}
