// Restores a plain-SQL pg_dump file into DATABASE_URL without needing psql (works with Supabase / Neon).
// Usage: node scripts/restore-sql.mjs <dump.sql> [--force]
//   --force  allow restoring into a database that already has tables in the public schema.
// The whole restore runs in ONE transaction: on any error nothing is left half-written.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
import { pgConnection } from "./db-ssl.mjs";

try { process.loadEnvFile(resolve(process.cwd(), ".env.local")); } catch { /* may already be set */ }
const file = process.argv[2];
const force = process.argv.includes("--force");
if (!file) { console.error("Usage: node scripts/restore-sql.mjs <dump.sql> [--force]"); process.exit(1); }
const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is missing (.env.local)"); process.exit(1); }

const client = new pg.Client(pgConnection(url));

// COPY text format → JS values (\N = NULL, backslash escapes).
const unescape = (field) => field === "\\N" ? null : field.replace(/\\(.)/g, (_, c) => ({ t: "\t", n: "\n", r: "\r", b: "\b", f: "\f", v: "\v", "\\": "\\" })[c] ?? c);

async function insertRows(table, columns, rows) {
  if (!rows.length) return;
  const perBatch = Math.max(1, Math.floor(60000 / columns.length));
  for (let i = 0; i < rows.length; i += perBatch) {
    const chunk = rows.slice(i, i + perBatch);
    const values = [];
    const tuples = chunk.map((row) => `(${row.map((v) => { values.push(v); return `$${values.length}`; }).join(",")})`);
    await client.query(`INSERT INTO ${table} (${columns}) VALUES ${tuples.join(",")}`, values);
  }
}

const lines = readFileSync(resolve(file), "utf8").replace(/\r\n/g, "\n").split("\n");
await client.connect();
const existing = await client.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'");
if (existing.rows[0].n > 0 && !force) {
  console.error(`Target already has ${existing.rows[0].n} tables in "public". Refusing to overwrite. Re-run with --force if you really want to replace them.`);
  await client.end(); process.exit(1);
}

let statements = 0, tables = 0, rowsTotal = 0, buffer = "", inDollar = false;
try {
  await client.query("BEGIN");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!buffer) {
      if (!line.trim() || line.startsWith("--")) continue;
      if (line.startsWith("\\")) continue; // psql meta-commands such as \restrict
      const copy = line.match(/^COPY (\S+) \((.+)\) FROM stdin;$/);
      if (copy) {
        const rows = [];
        for (i++; i < lines.length && lines[i] !== "\\."; i++) rows.push(lines[i].split("\t").map(unescape));
        await insertRows(copy[1], copy[2], rows);
        tables++; rowsTotal += rows.length;
        process.stdout.write(`\r  ${copy[1].padEnd(40)} ${String(rows.length).padStart(6)} rows`);
        continue;
      }
    }
    // pg_dump clears search_path for the whole session; behind a transaction pooler (Supabase :6543) that leaks to
    // other clients sharing the connection. Make it transaction-local instead (third argument true).
    buffer += line.replace("set_config('search_path', '', false)", "set_config('search_path', '', true)") + "\n";
    if (((line.match(/\$\$/g) || []).length) % 2 === 1) inDollar = !inDollar;
    if (!inDollar && line.trimEnd().endsWith(";")) {
      // The --clean section (DROP ... / ALTER TABLE ... DROP ...) is pointless on an empty database and errors
      // when the table is missing; psql would ignore those errors. Skip it when empty, or tolerate failures with --force.
      const isCleanup = /^(DROP |ALTER TABLE (IF EXISTS )?(ONLY )?\S+ DROP )/.test(buffer.trimStart());
      if (isCleanup && !force) { buffer = ""; continue; }
      if (isCleanup) {
        await client.query("SAVEPOINT cleanup");
        try { await client.query(buffer); await client.query("RELEASE SAVEPOINT cleanup"); }
        catch { await client.query("ROLLBACK TO SAVEPOINT cleanup"); }
      } else {
        await client.query(buffer);
      }
      statements++; buffer = "";
    }
  }
  await client.query("COMMIT");
  console.log(`\nRestore complete: ${statements} statements, ${tables} tables, ${rowsTotal.toLocaleString()} rows.`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(`\nRestore failed — nothing was changed.\n${error.message}\nWhile running:\n${buffer.slice(0, 400)}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
