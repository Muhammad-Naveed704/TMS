
import "server-only";
import { Pool, type PoolClient, types } from "pg";
import fs from "node:fs";
import path from "node:path";

types.setTypeParser(1700, (value: string) => Number(value));
types.setTypeParser(20, (value: string) => Number(value));

// Keep DATE columns as plain YYYY-MM-DD strings.
types.setTypeParser(1082, (value: string) => value);

declare global {
  // eslint-disable-next-line no-var
  var fleetpulsePool: Pool | undefined;
}

function createPool() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local."
    );
  }

  const needsSsl =
    connectionString.includes("sslmode=require") ||
    connectionString.includes("supabase.co") ||
    connectionString.includes("supabase.com");

  const normalizedConnectionString = needsSsl
    ? connectionString
        .replace(
          /([?&])sslmode=[^&]+(&|$)/i,
          (_, sep, end) => (sep === "?" && end ? "?" : end ? sep : "")
        )
        .replace(/\?$/, "")
    : connectionString;

  let ssl: { ca: string; rejectUnauthorized: boolean } | undefined;

  if (needsSsl) {
    const certificatePath = path.join(
      process.cwd(),
      "certs",
      "prod-ca-2021.crt"
    );

    if (!fs.existsSync(certificatePath)) {
      throw new Error(
        `Supabase SSL certificate not found: ${certificatePath}`
      );
    }

    ssl = {
      ca: fs.readFileSync(certificatePath, "utf8"),
      rejectUnauthorized: true,
    };
  }

  return new Pool({
    connectionString: normalizedConnectionString,
    max: process.env.NODE_ENV === "production" ? 20 : 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    ssl,
  });
}

export function db() {
  if (!global.fleetpulsePool) {
    global.fleetpulsePool = createPool();
  }

  return global.fleetpulsePool;
}

export async function transaction<T>(
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await db().connect();

  try {
    await client.query("BEGIN");

    const result = await work(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
