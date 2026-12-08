import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { pgConnection } from "./db-ssl.mjs";

const root = resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile?.(resolve(root, ".env.local"));
} catch {
  // DATABASE_URL can be supplied by the shell or deployment environment.
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Configure it in .env.local or the environment.");
  process.exit(1);
}

const migrationDirectory = resolve(root, "database/migrations");
const files = (await readdir(migrationDirectory))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const invalid = files.find((name) => !/^\d{4}_[a-z0-9_-]+\.sql$/.test(name));
if (invalid) {
  throw new Error(`Invalid migration filename: ${invalid}. Use 0002_description.sql.`);
}
const migrations = [
  { name: "0001_workshop.sql", path: resolve(root, "database/workshop.sql") },
  ...files.map((name) => ({ name, path: resolve(migrationDirectory, name) })),
];

if (new Set(migrations.map(({ name }) => name)).size !== migrations.length) {
  throw new Error("Migration filenames must be unique. Start new files at 0002.");
}

const pool = new Pool({
  ...pgConnection(process.env.DATABASE_URL),
  connectionTimeoutMillis: 10000,
});
let client;
try {
  client = await pool.connect();
  await client.query("BEGIN");
  // One migrator per database at a time, including when two deployments start together.
  await client.query("SELECT pg_advisory_xact_lock(648102, 2026)");
  const baseline = await client.query("SELECT to_regclass('public.organizations') AS table_name");
  if (!baseline.rows[0].table_name) {
    throw new Error("Base schema is missing. Run npm run db:setup once for a new database.");
  }

  await client.query(`
    CREATE TABLE IF NOT EXISTS tms_schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const result = await client.query("SELECT name, checksum FROM tms_schema_migrations");
  const applied = new Map(result.rows.map((row) => [row.name, row.checksum]));
  let newCount = 0;

  for (const migration of migrations) {
    const sql = await readFile(migration.path, "utf8");
    // Git may check out SQL as CRLF on Windows. Hash canonical LF so the same
    // migration keeps its identity across operating systems; accept old raw hashes.
    const checksum = createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
    const legacyChecksum = createHash("sha256").update(sql).digest("hex");
    const previous = applied.get(migration.name);
    if (previous) {
      if (previous !== checksum && previous !== legacyChecksum) {
        throw new Error(`${migration.name} was changed after it was applied. Add a new migration file instead.`);
      }
      console.log(`Already applied: ${migration.name}`);
      continue;
    }
    await client.query(sql);
    await client.query(
      "INSERT INTO tms_schema_migrations (name, checksum) VALUES ($1, $2)",
      [migration.name, checksum],
    );
    newCount++;
    console.log(`Applied: ${migration.name}`);
  }
  await client.query("COMMIT");
  console.log(`TMS migrations complete. ${newCount} new migration(s).`);
} catch (error) {
  if (client) await client.query("ROLLBACK");
  console.error("TMS migration failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  client?.release();
  await pool.end();
}
