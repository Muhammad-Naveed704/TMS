-- Explicit, load-specific capacity override approved by the booking user.
-- The limit is the approved weight, so future assignments cannot grow it silently.
ALTER TABLE loads ADD COLUMN IF NOT EXISTS capacity_override_limit_tons numeric(16,6)
  CHECK (capacity_override_limit_tons IS NULL OR capacity_override_limit_tons > 0);
ALTER TABLE loads ADD COLUMN IF NOT EXISTS capacity_override_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE loads ADD COLUMN IF NOT EXISTS capacity_override_at timestamptz;
