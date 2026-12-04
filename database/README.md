# PostgreSQL setup

Create an empty PostgreSQL database, copy `.env.example` to `.env.local`, and set `DATABASE_URL`.

```bash
psql "$DATABASE_URL" -f database/schema.sql
psql "$DATABASE_URL" -f database/seed.sql
```

The schema uses UUID keys, foreign keys, validation constraints, transactions, indexes, audit timestamps and organization scoping. The seed is repeatable for core records.

After the initial setup, run `npm run tms:migrate` to apply the Workshop module
and future numbered files in `database/migrations`. The command tracks applied
files in `tms_schema_migrations` and skips them on the next run.
