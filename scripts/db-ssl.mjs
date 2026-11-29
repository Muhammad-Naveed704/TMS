// Shared Postgres connection settings for the app and the scripts (keep in sync with lib/server/db-ssl.ts).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Returns { connectionString, ssl } for node-postgres.
 * - Hosted databases (sslmode in the URL, or Supabase / Neon hosts) use TLS.
 * - With a CA certificate the server is fully verified: DATABASE_CA_CERT (PEM text, for Vercel)
 *   or the file at DATABASE_CA_CERT_PATH (default: cert/prod-ca-2021.crt, Supabase's root CA).
 * - sslmode is removed from the URL because newer pg versions let it override the ssl object.
 */
export function pgConnection(url) {
  if (!url) throw new Error("DATABASE_URL is missing (.env.local)");
  let parsed;
  try { parsed = new URL(url); } catch { return { connectionString: url, ssl: undefined }; }
  const mode = parsed.searchParams.get("sslmode");
  parsed.searchParams.delete("sslmode");
  const hosted = /supabase\.(co|com)$|neon\.tech$/.test(parsed.hostname);
  if (mode === "disable" || (!mode && !hosted)) return { connectionString: url, ssl: undefined };
  const ca = readCa();
  return { connectionString: parsed.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false } };
}

function readCa() {
  if (process.env.DATABASE_CA_CERT) return process.env.DATABASE_CA_CERT.replace(/\\n/g, "\n");
  const file = resolve(process.cwd(), process.env.DATABASE_CA_CERT_PATH ?? "cert/prod-ca-2021.crt");
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}
