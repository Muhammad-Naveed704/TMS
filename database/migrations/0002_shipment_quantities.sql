-- Keep a normalized mass for dispatch capacity and record other cargo units separately.
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS cargo_quantities jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE shipments ALTER COLUMN cargo_description SET DEFAULT '';
ALTER TABLE shipments ALTER COLUMN cargo_weight_tons SET DEFAULT 0;
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_cargo_weight_tons_check;
ALTER TABLE shipments ADD CONSTRAINT shipments_cargo_weight_tons_check CHECK (cargo_weight_tons >= 0);
ALTER TABLE shipments ALTER COLUMN cargo_weight_tons TYPE numeric(12,6);
