import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth-errors";
import { db } from "./db";
import { requestInfo } from "./request-info";

/** A business-rule failure that should reach the client with a readable message. */
export class HttpError extends Error {
  constructor(message: string, public status: 400 | 404 | 409 | 422 | 429 = 409) {
    super(message);
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, { status: 200, ...init });
}

export function created<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 });
}

type Outcome = { status: number; body: Record<string, unknown>; code: string; details?: unknown };

/** Turn any thrown value into the status + JSON the browser gets. */
function describe(error: unknown): Outcome {
  if (error instanceof ZodError) {
    const details = error.flatten();
    return { status: 422, body: { error: "Validation failed", details }, code: "ZodError", details };
  }
  if (error instanceof AuthError) return { status: error.status, body: { error: error.message }, code: "AuthError" };
  if (error instanceof HttpError) return { status: error.status, body: { error: error.message }, code: "HttpError" };
  const pgError = error as { code?: string; constraint?: string; message?: string; detail?: string };
  if (pgError.code === "23505") return { status: 409, body: { error: "A record with this value already exists", constraint: pgError.constraint }, code: "23505", details: { constraint: pgError.constraint, detail: pgError.detail } };
  if (pgError.code === "23503") return { status: 409, body: { error: "A related record does not exist or is still in use" }, code: "23503", details: { constraint: pgError.constraint, detail: pgError.detail } };
  if (pgError.code === "22P02") return { status: 400, body: { error: "Invalid identifier or value" }, code: "22P02", details: { cause: pgError.message } };
  if (pgError.message?.includes("DATABASE_URL")) return { status: 503, body: { error: pgError.message }, code: "Config" };
  // In development include the real cause so problems are quick to diagnose; never in production.
  return {
    status: 500,
    body: { error: "Unexpected server error", ...(process.env.NODE_ENV !== "production" ? { debug: pgError.message } : {}) },
    code: pgError.code ?? (error instanceof Error ? error.name : "Unknown"),
    details: { cause: pgError.message ?? String(error) },
  };
}

/**
 * Save one failed request in error_logs. Never throws: logging must not change the response.
 * "Not signed in" (401) is skipped because it happens on every expired session and would bury real problems.
 */
async function logError(error: unknown, outcome: Outcome) {
  if (outcome.status === 401) return null;
  const info = await requestInfo();
  try {
    let tokenHash: string | null = null;
    try {
      const token = (await cookies()).get("fleetpulse_session")?.value;
      tokenHash = token ? createHash("sha256").update(token).digest("hex") : null;
    } catch { /* no request scope */ }
    const serverError = outcome.status >= 500;
    await db().query(
      `INSERT INTO error_logs (request_id, organization_id, user_id, method, path, status, level, message, error_code, details, stack, ip_address, user_agent)
       SELECT $1, u.organization_id, u.id, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
       FROM (SELECT 1) one
       LEFT JOIN auth_sessions s ON s.token_hash = $2
       LEFT JOIN users u ON u.id = s.user_id`,
      [
        info.requestId, tokenHash, info.method, info.path, outcome.status, serverError ? "error" : "warning",
        String(outcome.body.error ?? "Error").slice(0, 2000), outcome.code,
        outcome.details === undefined ? null : JSON.stringify(outcome.details),
        serverError && error instanceof Error ? error.stack?.slice(0, 8000) ?? null : null,
        info.ip, info.userAgent,
      ],
    );
    // Keep the table small: drop entries older than 90 days now and then.
    if (Math.random() < 0.01) await db().query("DELETE FROM error_logs WHERE created_at < now() - interval '90 days'");
  } catch (logFailure) {
    console.error("FleetPulse could not write the error log", logFailure);
  }
  return info.requestId;
}

export async function apiError(error: unknown) {
  console.error("FleetPulse API error", error);
  const outcome = describe(error);
  const requestId = await logError(error, outcome);
  // Server errors carry an id the user can quote ("Error ID") to find the exact log entry.
  const body = outcome.status >= 500 && requestId ? { ...outcome.body, request_id: requestId } : outcome.body;
  return NextResponse.json(body, { status: outcome.status });
}
