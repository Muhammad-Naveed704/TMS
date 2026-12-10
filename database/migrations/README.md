# Future database migrations

Add each new database change as a numbered SQL file. The next available number is `0015_description.sql`.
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
tenant-scoped GPS device mappings and positions, and trip expense approval
tracking with uploaded slips (`0007_expense_tracking.sql`), and the per-trip driver
cash advance (`0008_driver_advance.sql`), and job card details: work type, workshop,
mechanic and parts / labour cost (`0009_maintenance_details.sql`), and the tyres
worked on per job card with serial numbers and warranty (`0010_maintenance_tyres.sql`), and the
workshop job card details (workshop, mechanic, odometer, systems) with an itemised MRER book:
line items of parts, labour, outside work, oil, tyres with qty x rate, tax and discount
(`0011_workshop_mrer_book.sql`), and Company Admins may approve MRERs (`0012_workshop_approve_admins.sql`), and a sole approver may self-approve a flagged MRER (`0013_workshop_self_approval.sql`), and a photo per driver for the ID card (`0014_driver_photos.sql`).
