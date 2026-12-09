-- Workshop job card details + itemised MRER book.
-- A job card now records where / who / odometer and the vehicle systems worked on.
-- Each MRER (maintenance repair expense request) is a bill with line items:
-- type (part, labour, outside work, oil & consumables, tyre, other) x vehicle system, qty x unit price.

ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS workshop_name text;
ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS mechanic text;
ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS reported_by text;
ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS odometer_in integer CHECK (odometer_in IS NULL OR odometer_in >= 0);
ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS odometer_out integer CHECK (odometer_out IS NULL OR odometer_out >= 0);
ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS systems text[] NOT NULL DEFAULT '{}';
ALTER TABLE workshop_jobs ADD COLUMN IF NOT EXISTS started_at timestamptz;

ALTER TABLE workshop_requests ADD COLUMN IF NOT EXISTS bill_number text;
ALTER TABLE workshop_requests ADD COLUMN IF NOT EXISTS bill_date date;
ALTER TABLE workshop_requests ADD COLUMN IF NOT EXISTS subtotal numeric(14,2);
ALTER TABLE workshop_requests ADD COLUMN IF NOT EXISTS tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0);
ALTER TABLE workshop_requests ADD COLUMN IF NOT EXISTS discount_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);

CREATE TABLE IF NOT EXISTS workshop_request_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES workshop_requests(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  line_type text NOT NULL CHECK (line_type IN ('part', 'labour', 'outside', 'consumable', 'tyre', 'other')),
  system text NOT NULL DEFAULT 'other',
  description text NOT NULL,
  part_number text,
  quantity numeric(12,2) NOT NULL CHECK (quantity > 0),
  unit text,
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  amount numeric(14,2) GENERATED ALWAYS AS (round(quantity * unit_price, 2)) STORED,
  UNIQUE (request_id, line_no)
);
CREATE INDEX IF NOT EXISTS idx_workshop_request_lines_request ON workshop_request_lines (request_id);
