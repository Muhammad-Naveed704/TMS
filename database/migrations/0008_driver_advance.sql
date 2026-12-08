-- Cash advance given to the driver for a trip (diesel, tolls, food on the way).
-- Settlement on the load page and expense challan: advance − trip expenses = driver returns / company pays.
ALTER TABLE loads ADD COLUMN IF NOT EXISTS driver_advance numeric(14,2) NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE loads ADD CONSTRAINT loads_driver_advance_check CHECK (driver_advance >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE loads ADD COLUMN IF NOT EXISTS driver_advance_note text;
ALTER TABLE loads ADD COLUMN IF NOT EXISTS driver_advance_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE loads ADD COLUMN IF NOT EXISTS driver_advance_at timestamptz;
