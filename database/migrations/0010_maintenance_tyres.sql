-- Tyres fitted / replaced / repaired on a job card: one entry per tyre with its serial number,
-- position, brand, size, warranty dates and price. Stored with the job card it belongs to.
ALTER TABLE maintenance_work_orders ADD COLUMN IF NOT EXISTS tyres jsonb;
DO $$ BEGIN
  ALTER TABLE maintenance_work_orders ADD CONSTRAINT maintenance_work_orders_tyres_check
    CHECK (tyres IS NULL OR jsonb_typeof(tyres) = 'array');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Find a tyre by its serial number across job cards (warranty claims).
CREATE INDEX IF NOT EXISTS maintenance_work_orders_tyres_idx ON maintenance_work_orders USING gin (tyres jsonb_path_ops);
