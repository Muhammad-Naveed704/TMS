import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { jobKinds, jobNumber, jobPriorities, jobStatuses, requestCategories, type WorkshopJob } from "@/lib/workshop";
import { HttpError } from "./api";
import { type AuthUser } from "./auth";
import { AuthError } from "./auth-errors";
import { db, transaction } from "./db";

const money = z.number().min(0).max(100_000_000).multipleOf(0.01);
const jobFields = {
  title: z.string().trim().min(3).max(140),
  scope: z.string().trim().min(5).max(3000),
  kind: z.enum(jobKinds),
  priority: z.enum(jobPriorities),
  scheduled_on: z.iso.date(),
};
const jobId = z.uuid();
export const indexQuery = z.object({
  q: z.string().trim().max(120).optional(),
  filter: z.enum(["all", "review", ...jobStatuses]).default("all"),
  before: z.coerce.number().int().positive().optional(),
});
export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), vehicle_id: z.uuid(), ...jobFields }),
  z.object({ action: z.literal("edit"), job_id: jobId, ...jobFields }),
  z.object({ action: z.literal("start"), job_id: jobId }),
  z.object({ action: z.literal("cancel"), job_id: jobId, note: z.string().trim().min(5).max(1000) }),
  z.object({ action: z.literal("complete"), job_id: jobId, note: z.string().trim().min(5).max(3000), actual_cost: money, next_service_on: z.iso.date().optional() }),
  z.object({ action: z.literal("request"), job_id: jobId, category: z.enum(requestCategories), description: z.string().trim().min(5).max(2000), vendor: z.string().trim().max(140).optional(), amount: money.positive() }),
  z.object({ action: z.literal("decide"), job_id: jobId, request_id: z.uuid(), decision: z.enum(["approved", "rejected", "withdrawn"]), note: z.string().trim().max(1000).optional() }),
]);
type Command = z.infer<typeof commandSchema>;

const jobSelect = `
  SELECT j.*, v.registration_number, spend.approved, spend.pending
  FROM workshop_jobs j
  JOIN vehicles v ON v.id = j.vehicle_id AND v.organization_id = j.organization_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0) AS approved,
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending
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
    filters.push(`(j.title ILIKE ${term} OR v.registration_number ILIKE ${term} OR ('JC-' || lpad(j.number::text, GREATEST(5, length(j.number::text)), '0')) ILIKE ${term})`);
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
      (SELECT COUNT(*)::int FROM workshop_requests r JOIN workshop_jobs j ON j.id = r.job_id
        WHERE j.organization_id = $1 AND r.status = 'pending') AS review
      FROM workshop_jobs WHERE organization_id = $1`, [actor.organizationId]),
  ]);
  const jobs = page.rows.slice(0, 25);
  return { jobs, next: page.rows.length > 25 ? jobs[24].number : null, counts: counts.rows[0] };
}

export async function serviceVehicles(actor: AuthUser) {
  const result = await db().query(`SELECT v.id, v.registration_number, v.make, v.model, v.next_service_on,
      (v.next_service_on - CURRENT_DATE)::int AS due_in,
      EXISTS (SELECT 1 FROM workshop_jobs j WHERE j.organization_id = v.organization_id AND j.vehicle_id = v.id
        AND j.kind = 'preventive' AND j.status IN ('planned','in_progress')) AS open_preventive
    FROM vehicles v WHERE v.organization_id = $1
    ORDER BY v.next_service_on NULLS LAST, v.registration_number`, [actor.organizationId]);
  return result.rows;
}

export async function workshopDetail(actor: AuthUser, id: string) {
  const params = [actor.organizationId, id];
  const [job, requests, history] = await Promise.all([
    db().query(`${jobSelect} WHERE j.organization_id = $1 AND j.id = $2`, params),
    db().query(`SELECT r.*, sender.name AS requester, reviewer.name AS reviewer
      FROM workshop_requests r JOIN workshop_jobs j ON j.id = r.job_id
      LEFT JOIN users sender ON sender.id = r.requested_by AND sender.organization_id = j.organization_id
      LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by AND reviewer.organization_id = j.organization_id
      WHERE j.organization_id = $1 AND j.id = $2 ORDER BY r.number DESC`, params),
    db().query(`SELECT a.id, a.action, a.created_at, a.metadata, u.name AS actor
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id AND u.organization_id = a.organization_id
      WHERE a.organization_id = $1 AND a.entity_id = $2 AND a.entity_type = 'workshop_job'
      ORDER BY a.created_at DESC, a.id DESC`, params),
  ]);
  if (!job.rowCount) throw new HttpError("Job card not found", 404);
  return { job: job.rows[0], requests: requests.rows, history: history.rows };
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

export async function runWorkshopCommand(actor: AuthUser, command: Command) {
  return transaction(async (client) => {
    if (command.action === "create") {
      if (command.kind === "preventive") await checkPreventiveJob(client, actor.organizationId, command.vehicle_id, null);
      const result = await client.query<{ id: string }>(`INSERT INTO workshop_jobs
        (organization_id, vehicle_id, created_by, title, scope, kind, priority, scheduled_on)
        SELECT $1, v.id, $3, $4, $5, $6, $7, $8 FROM vehicles v WHERE v.id=$2 AND v.organization_id=$1 RETURNING id`,
      [actor.organizationId, command.vehicle_id, actor.id, command.title, command.scope, command.kind, command.priority, command.scheduled_on]);
      if (!result.rowCount) throw new HttpError("Vehicle not found", 404);
      const { id } = result.rows[0];
      await recordEvent(client, actor, id, "job.created");
      return { id };
    }

    const id = command.job_id;
    const result = await client.query<Pick<WorkshopJob, "status" | "vehicle_id" | "kind" | "number">>(
      "SELECT status, vehicle_id, kind, number FROM workshop_jobs WHERE organization_id=$1 AND id=$2 FOR NO KEY UPDATE",
      [actor.organizationId, id],
    );
    if (!result.rowCount) throw new HttpError("Job card not found", 404);
    const job = result.rows[0];
    if (job.status === "completed" || job.status === "cancelled") throw new HttpError("This job card is closed");

    switch (command.action) {
      case "edit":
        if (job.status !== "planned") throw new HttpError("Only planned job cards can be edited");
        if (command.kind === "preventive" && job.kind !== "preventive") await checkPreventiveJob(client, actor.organizationId, job.vehicle_id, id);
        await client.query(`UPDATE workshop_jobs SET title=$1, scope=$2, kind=$3, priority=$4, scheduled_on=$5, updated_at=now()
          WHERE id=$6`, [command.title, command.scope, command.kind, command.priority, command.scheduled_on, id]);
        await recordEvent(client, actor, id, "job.edited");
        break;
      case "start":
        if (job.status !== "planned") throw new HttpError("Only planned job cards can be started");
        await client.query("UPDATE workshop_jobs SET status='in_progress', updated_at=now() WHERE id=$1", [id]);
        await recordEvent(client, actor, id, "job.started");
        break;
      case "request": {
        const inserted = await client.query<{ number: number }>(`INSERT INTO workshop_requests
          (job_id, requested_by, category, description, vendor, amount) VALUES ($1,$2,$3,$4,$5,$6) RETURNING number`,
        [id, actor.id, command.category, command.description, command.vendor || null, command.amount]);
        await recordEvent(client, actor, id, "mrer.submitted", { number: inserted.rows[0].number });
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
        if (withdrawing) {
          if (pending.requested_by !== actor.id) throw new AuthError("Only the requester can withdraw this MRER", 403);
        } else {
          if (!actor.permissions.includes("workshop.approve")) throw new AuthError("Workshop approval permission is required", 403);
          if (pending.requested_by === actor.id) throw new AuthError("Another reviewer must decide your MRER", 403);
        }
        if (command.decision === "rejected" && !command.note) throw new HttpError("Enter a reason for rejecting the MRER", 422);
        await client.query(`UPDATE workshop_requests SET status=$1, reviewed_by=$2, decision_note=$3, decided_at=now()
          WHERE id=$4`, [command.decision, withdrawing ? null : actor.id, command.note || null, command.request_id]);
        await recordEvent(client, actor, id, `mrer.${command.decision}`, { number: pending.number, note: command.note });
        break;
      }
      case "cancel":
      case "complete": {
        if (command.action === "complete" && job.status !== "in_progress") throw new HttpError("Start the job before completing it");
        const cost = command.action === "complete" ? command.actual_cost : 0;
        const totals = await client.query<{ pending: boolean; covered: boolean }>(`SELECT
          COALESCE(bool_or(status='pending'),false) AS pending,
          $2::numeric <= COALESCE(SUM(amount) FILTER (WHERE status='approved'),0) AS covered
          FROM workshop_requests WHERE job_id=$1`, [id, cost]);
        if (totals.rows[0].pending) throw new HttpError("Resolve or withdraw every pending MRER before closing this job");
        if (!totals.rows[0].covered) throw new HttpError("Actual cost exceeds approved MRERs");
        if (command.action === "complete" && command.next_service_on) {
          if (job.kind !== "preventive") throw new HttpError("Only preventive jobs can set the next service date", 422);
          const rescheduled = await client.query(`UPDATE vehicles SET next_service_on=$1::date
            WHERE id=$2 AND organization_id=$3 AND $1::date > CURRENT_DATE`,
          [command.next_service_on, job.vehicle_id, actor.organizationId]);
          if (!rescheduled.rowCount) throw new HttpError("Next service date must be in the future", 422);
        }
        const status = command.action === "complete" ? "completed" : "cancelled";
        await client.query(`UPDATE workshop_jobs SET status=$1, actual_cost=$2, completion_notes=$3, closed_at=now(), updated_at=now()
          WHERE id=$4`, [status, status === "completed" ? cost : null, command.note, id]);
        if (status === "completed" && cost > 0) {
          const reference = jobNumber(job.number);
          await client.query(`INSERT INTO trip_expenses
            (organization_id, expense_number, vehicle_id, category, vendor, amount, status, receipt_number, notes, workshop_job_id)
            VALUES ($1,$2,$3,'maintenance','Workshop',$4,'pending',$5,$6,$7)`,
          [actor.organizationId, `EXP-${reference}`, job.vehicle_id, cost, reference, command.note, id]);
          await recordEvent(client, actor, id, "job.expense_recorded");
        }
        await recordEvent(client, actor, id, `job.${status}`, { note: command.note, actual_cost: status === "completed" ? cost : null });
        break;
      }
    }
    return { id };
  });
}
