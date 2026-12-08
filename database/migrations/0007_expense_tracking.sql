-- Who entered, edited and approved each trip expense, and when.
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS updated_at timestamptz;
-- Set when the status is decided (paid or rejected); cleared if it goes back to pending.
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS approved_at timestamptz;

-- Photos / PDFs of fuel slips, toll tickets and bills. Kept out of trip_expenses so lists and audit
-- snapshots never carry the file bytes. Archived and restored together with their expense.
CREATE TABLE IF NOT EXISTS trip_expense_slips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  expense_id uuid NOT NULL REFERENCES trip_expenses(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  file_data bytea NOT NULL,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_expense_slips_expense_idx ON trip_expense_slips (expense_id);
