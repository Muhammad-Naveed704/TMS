import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ConnectionOptions } from "node:tls";

/**
 * Connection settings for node-postgres (keep in sync with scripts/db-ssl.mjs).
 * - Hosted databases (sslmode in the URL, or Supabase / Neon hosts) use TLS.
 * - With a CA certificate the server is fully verified: DATABASE_CA_CERT (PEM text — use this on Vercel)
 *   or the file at DATABASE_CA_CERT_PATH (default: cert/prod-ca-2021.crt, Supabase's root CA).
 * - sslmode is removed from the URL because newer pg versions let it override the ssl object
 *   (sslmode=require now means "verify", which fails against Supabase without its CA).
 */
export function pgConnection(url: string): { connectionString: string; ssl?: ConnectionOptions } {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return { connectionString: url }; }
  const mode = parsed.searchParams.get("sslmode");
  parsed.searchParams.delete("sslmode");
  const hosted = /supabase\.(co|com)$|neon\.tech$/.test(parsed.hostname);
  if (mode === "disable" || (!mode && !hosted)) return { connectionString: url };
  const ca = readCa();
  if (!ca) console.warn("[db] TLS without certificate verification — add cert/prod-ca-2021.crt or DATABASE_CA_CERT to verify the server.");
  return { connectionString: parsed.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false } };
}

function readCa() {
  if (process.env.DATABASE_CA_CERT) return process.env.DATABASE_CA_CERT.replace(/\\n/g, "\n");
  const file = join(process.cwd(), process.env.DATABASE_CA_CERT_PATH ?? "cert/prod-ca-2021.crt");
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}
