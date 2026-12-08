# Future database migrations

Add each new database change as a numbered SQL file. The next available number is `0007_description.sql`.
Run `npm run tms:migrate` to apply all pending files in filename order. The command
also applies the existing `database/workshop.sql` as migration `0001_workshop.sql`.

Use additive SQL for existing installations. Once a migration has run, keep its file
unchanged and add another numbered file for further changes. Each file runs inside
the migration transaction and should not contain its own `BEGIN` or `COMMIT`.
The command records the file checksum in `tms_schema_migrations` and stops if an
already applied file changes.

For an empty database, run `npm run db:setup` once to create the base schema.
Then run `npm run tms:migrate` to apply shipment quantities, activity history,
grouped multi-vehicle shipment support, approved load capacity overrides,
and tenant-scoped GPS device mappings and positions.
