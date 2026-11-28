import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DEFAULT_ORGANIZATION_ID } from "./db";
import { AuthError } from "./auth-errors";

export function organizationId(request: Request) {
  return request.headers.get("x-organization-id") ?? DEFAULT_ORGANIZATION_ID;
}

/** A business-rule failure that should reach the client with a readable message. */
export class HttpError extends Error {
  constructor(message: string, public status: 400 | 404 | 409 | 422 = 409) {
    super(message);
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, { status: 200, ...init });
}

export function created<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 });
}

export function apiError(error: unknown) {
  console.error("FleetPulse API error", error);
  if (error instanceof ZodError) {
    return NextResponse.json({ error: "Validation failed", details: error.flatten() }, { status: 422 });
  }
  if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
  const pgError = error as { code?: string; constraint?: string; message?: string };
  if (pgError.code === "23505") return NextResponse.json({ error: "A record with this value already exists", constraint: pgError.constraint }, { status: 409 });
  if (pgError.code === "23503") return NextResponse.json({ error: "A related record does not exist or is still in use" }, { status: 409 });
  if (pgError.code === "22P02") return NextResponse.json({ error: "Invalid identifier or value" }, { status: 400 });
  if (pgError.message?.includes("DATABASE_URL")) return NextResponse.json({ error: pgError.message }, { status: 503 });
  return NextResponse.json({ error: "Unexpected server error" }, { status: 500 });
}
