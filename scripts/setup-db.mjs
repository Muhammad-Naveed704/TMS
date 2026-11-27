import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

try { process.loadEnvFile?.(resolve(process.cwd(), ".env.local")); } catch { /* DATABASE_URL may already be in the environment */ }

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Copy .env.example to .env.local and update it first.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
});

try {
  const schema = await readFile(resolve(process.cwd(), "database/schema.sql"), "utf8");
  const seed = await readFile(resolve(process.cwd(), "database/seed.sql"), "utf8");
  await pool.query(schema);
  await pool.query(seed);
  console.log("FleetPulse PostgreSQL schema and seed completed successfully.");
} catch (error) {
  console.error("Database setup failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
