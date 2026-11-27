BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE shipment_status AS ENUM ('pending', 'assigned', 'in_transit', 'delivered', 'cancelled', 'delayed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vehicle_status AS ENUM ('available', 'on_route', 'maintenance', 'offline');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE driver_status AS ENUM ('available', 'driving', 'off_duty', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_status AS ENUM ('draft', 'sent', 'paid', 'overdue', 'void');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  timezone text NOT NULL DEFAULT 'Asia/Karachi',
  currency char(3) NOT NULL DEFAULT 'PKR',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE organizations ADD COLUMN IF NOT EXISTS business_id text;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS operations_email text;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS distance_unit text NOT NULL DEFAULT 'km';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  phone text,
  job_title text,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  force_password_change boolean NOT NULL DEFAULT false,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_org_email ON users (organization_id, lower(email));

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  color text NOT NULL DEFAULT '#0f5448',
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  module text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_expiry ON auth_sessions (user_id, expires_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_org_created ON audit_logs (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  contact_name text,
  email text,
  phone text,
  credit_limit numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  outstanding numeric(14,2) NOT NULL DEFAULT 0 CHECK (outstanding >= 0),
  payment_terms_days integer NOT NULL DEFAULT 30 CHECK (payment_terms_days BETWEEN 0 AND 365),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  employee_code text NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  cnic text,
  license_number text NOT NULL,
  license_type text NOT NULL DEFAULT 'HTV',
  license_expires_on date,
  safety_score numeric(5,2) NOT NULL DEFAULT 100 CHECK (safety_score BETWEEN 0 AND 100),
  status driver_status NOT NULL DEFAULT 'available',
  current_hours numeric(5,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, employee_code),
  UNIQUE (organization_id, license_number)
);

CREATE TABLE IF NOT EXISTS vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  registration_number text NOT NULL,
  make text NOT NULL,
  model text NOT NULL,
  vehicle_type text NOT NULL,
  capacity_tons numeric(7,2) NOT NULL CHECK (capacity_tons > 0),
  status vehicle_status NOT NULL DEFAULT 'available',
  odometer_km integer NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  fuel_level numeric(5,2) NOT NULL DEFAULT 100 CHECK (fuel_level BETWEEN 0 AND 100),
  latitude numeric(10,7),
  longitude numeric(10,7),
  current_location text,
  next_service_on date,
  insurance_expires_on date,
  fitness_expires_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, registration_number)
);

CREATE TABLE IF NOT EXISTS shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  shipment_number text NOT NULL,
  consignment_number text NOT NULL,
  client_id uuid NOT NULL REFERENCES clients(id),
  driver_id uuid REFERENCES drivers(id),
  vehicle_id uuid REFERENCES vehicles(id),
  origin_city text NOT NULL,
  origin_address text,
  destination_city text NOT NULL,
  destination_address text,
  cargo_description text NOT NULL,
  cargo_weight_tons numeric(8,2) NOT NULL CHECK (cargo_weight_tons > 0),
  freight_amount numeric(14,2) NOT NULL CHECK (freight_amount >= 0),
  status shipment_status NOT NULL DEFAULT 'pending',
  progress smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  pickup_at timestamptz,
  eta timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, shipment_number),
  UNIQUE (organization_id, consignment_number)
);

CREATE TABLE IF NOT EXISTS shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  title text NOT NULL,
  description text,
  latitude numeric(10,7),
  longitude numeric(10,7),
  location text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_number text NOT NULL,
  shipment_id uuid NOT NULL REFERENCES shipments(id),
  client_id uuid NOT NULL REFERENCES clients(id),
  subtotal numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount numeric(14,2) GENERATED ALWAYS AS (subtotal + tax_amount) STORED,
  status invoice_status NOT NULL DEFAULT 'draft',
  issued_on date NOT NULL DEFAULT CURRENT_DATE,
  due_on date NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, invoice_number),
  UNIQUE (shipment_id)
);

CREATE TABLE IF NOT EXISTS trip_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  expense_number text,
  shipment_id uuid REFERENCES shipments(id) ON DELETE SET NULL,
  vehicle_id uuid REFERENCES vehicles(id) ON DELETE SET NULL,
  category text NOT NULL,
  vendor text,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'rejected')),
  liters numeric(10,2) CHECK (liters IS NULL OR liters > 0),
  incurred_at timestamptz NOT NULL DEFAULT now(),
  receipt_number text,
  receipt_url text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS expense_number text;
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid';
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS liters numeric(10,2);
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS receipt_number text;
UPDATE trip_expenses SET expense_number = 'EXP-' || upper(substr(replace(id::text, '-', ''), 1, 8)) WHERE expense_number IS NULL;
ALTER TABLE trip_expenses ALTER COLUMN expense_number SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_org_number ON trip_expenses (organization_id, expense_number);

CREATE TABLE IF NOT EXISTS maintenance_work_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  work_order_number text NOT NULL,
  title text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'critical')),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  scheduled_on date NOT NULL,
  completed_on date,
  estimated_cost numeric(14,2) NOT NULL DEFAULT 0,
  actual_cost numeric(14,2),
  odometer_km integer,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, work_order_number)
);

CREATE INDEX IF NOT EXISTS idx_shipments_org_status ON shipments (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_shipments_eta ON shipments (eta) WHERE status NOT IN ('delivered', 'cancelled');
CREATE INDEX IF NOT EXISTS idx_vehicles_org_status ON vehicles (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_drivers_org_status ON drivers (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_org_status_due ON invoices (organization_id, status, due_on);
CREATE INDEX IF NOT EXISTS idx_events_shipment_time ON shipment_events (shipment_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_org_date ON trip_expenses (organization_id, incurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_org_category_status ON trip_expenses (organization_id, category, status);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['organizations','users','roles','clients','drivers','vehicles','shipments','invoices','maintenance_work_orders']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', table_name, table_name);
  END LOOP;
END $$;

COMMIT;
