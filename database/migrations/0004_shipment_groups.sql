-- One customer booking may produce several vehicle bilties. Keep one pending
-- shipment for the unallocated cargo so dispatch can continue after trips start.
CREATE TABLE IF NOT EXISTS shipment_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id),
  reference_number text NOT NULL,
  origin_city text NOT NULL,
  destination_city text NOT NULL,
  total_weight_tons numeric(16,6) NOT NULL CHECK (total_weight_tons >= 0),
  total_freight numeric(14,2) NOT NULL CHECK (total_freight >= 0),
  cargo_items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(cargo_items) = 'array'),
  route_stops jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(route_stops) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference_number)
);

ALTER TABLE shipments ALTER COLUMN cargo_weight_tons TYPE numeric(16,6);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS shipment_group_id uuid REFERENCES shipment_groups(id) ON DELETE SET NULL;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS cargo_manifest jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_shipments_group ON shipments (shipment_group_id) WHERE shipment_group_id IS NOT NULL;
