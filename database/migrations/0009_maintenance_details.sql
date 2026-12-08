-- Job card details: what kind of work, who did it, and the cost split into parts and labour.
ALTER TABLE maintenance_work_orders ADD COLUMN IF NOT EXISTS category text;
DO $$ BEGIN
  ALTER TABLE maintenance_work_orders ADD CONSTRAINT maintenance_work_orders_category_check
    CHECK (category IS NULL OR category IN ('oil_service', 'tyres', 'brakes', 'engine', 'electrical', 'suspension', 'body', 'inspection', 'other'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE maintenance_work_orders ADD COLUMN IF NOT EXISTS workshop text;
ALTER TABLE maintenance_work_orders ADD COLUMN IF NOT EXISTS mechanic text;
ALTER TABLE maintenance_work_orders ADD COLUMN IF NOT EXISTS parts_cost numeric(14,2);
ALTER TABLE maintenance_work_orders ADD COLUMN IF NOT EXISTS labor_cost numeric(14,2);
DO $$ BEGIN
  ALTER TABLE maintenance_work_orders ADD CONSTRAINT maintenance_work_orders_split_cost_check
    CHECK ((parts_cost IS NULL OR parts_cost >= 0) AND (labor_cost IS NULL OR labor_cost >= 0));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
