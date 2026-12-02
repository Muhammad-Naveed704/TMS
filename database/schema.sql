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

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_bank_name text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payer_account_number text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payer_iban text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_reference text;

CREATE TABLE IF NOT EXISTS invoice_payment_receipts (
  invoice_id uuid PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  file_data bytea NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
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

-- Company details printed on bilty / invoice.
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ntn text;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS strn text;

-- Bilty (consignment note) details.
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS consignee_name text;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS consignee_phone text;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS packages integer CHECK (packages IS NULL OR packages >= 0);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'on_account';
DO $$ BEGIN
  ALTER TABLE shipments ADD CONSTRAINT shipments_payment_mode_check CHECK (payment_mode IN ('to_pay', 'paid', 'on_account'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Forgot-password links: only a hash of the token is stored; single use, short expiry.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  requested_ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens (user_id, created_at DESC);

-- Sign-in / reset attempts for rate limiting (works across serverless instances).
CREATE TABLE IF NOT EXISTS auth_attempts (
  id bigserial PRIMARY KEY,
  scope text NOT NULL,
  key text NOT NULL,
  ip text,
  success boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_lookup ON auth_attempts (scope, key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip ON auth_attempts (scope, ip, created_at DESC);

-- ===== Platform (application owner) layer: manages companies (tenants). Separate from tenant users. =====
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
DO $$ BEGIN
  ALTER TABLE organizations ADD CONSTRAINT organizations_status_check CHECK (status IN ('active', 'suspended'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'standard';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE IF NOT EXISTS platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_admins_email ON platform_admins (lower(email));

CREATE TABLE IF NOT EXISTS platform_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES platform_admins(id) ON DELETE SET NULL,
  action text NOT NULL,
  organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_audit_time ON platform_audit_logs (created_at DESC);

-- Role hierarchy: 0 = Super Admin (application owner, above every client tier),
-- 1 = top management, 2 = middle management, 3 = lower management, 4 = workers / staff.
-- A user may only manage roles and users at a lower tier (higher number) than their own.
ALTER TABLE roles ADD COLUMN IF NOT EXISTS level smallint NOT NULL DEFAULT 4;
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_level_check;
DO $$ BEGIN
  ALTER TABLE roles ADD CONSTRAINT roles_level_range CHECK (level BETWEEN 0 AND 4);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- A granted right can be switched off without being taken away. `set_by_level` is the level of whoever last
-- granted / switched it, so a lower manager can re-enable what they switched off but not what a superior switched off.
ALTER TABLE role_permissions ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE role_permissions ADD COLUMN IF NOT EXISTS set_by_level smallint NOT NULL DEFAULT 0;
UPDATE roles SET level = CASE code WHEN 'super_admin' THEN 0 WHEN 'viewer' THEN 1 WHEN 'dispatcher' THEN 2 WHEN 'accountant' THEN 4 ELSE level END WHERE is_system;

-- Loads (trips): one vehicle + driver movement that can carry many shipments.
DO $$ BEGIN
  CREATE TYPE load_status AS ENUM ('planned', 'in_transit', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS loads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  load_number text NOT NULL,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  origin_city text NOT NULL,
  destination_city text NOT NULL,
  status load_status NOT NULL DEFAULT 'planned',
  planned_departure_at timestamptz,
  departed_at timestamptz,
  completed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, load_number)
);

ALTER TABLE shipments ADD COLUMN IF NOT EXISTS load_id uuid REFERENCES loads(id) ON DELETE SET NULL;
ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS load_id uuid REFERENCES loads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_loads_org_status ON loads (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_shipments_load ON shipments (load_id);
CREATE INDEX IF NOT EXISTS idx_expenses_load ON trip_expenses (load_id);
-- A vehicle or driver can be on only one open (planned / in-transit) load at a time.
CREATE UNIQUE INDEX IF NOT EXISTS idx_loads_open_vehicle ON loads (vehicle_id) WHERE status IN ('planned', 'in_transit');
CREATE UNIQUE INDEX IF NOT EXISTS idx_loads_open_driver ON loads (driver_id) WHERE status IN ('planned', 'in_transit');

-- Backfill: give every already-dispatched shipment that has no load its own single-shipment load.
INSERT INTO loads (organization_id, load_number, vehicle_id, driver_id, origin_city, destination_city, status, planned_departure_at, departed_at)
SELECT s.organization_id, 'LD-' || s.shipment_number, s.vehicle_id, s.driver_id, s.origin_city, s.destination_city,
  CASE WHEN s.status = 'assigned' THEN 'planned' ELSE 'in_transit' END::load_status,
  s.pickup_at, CASE WHEN s.status = 'assigned' THEN NULL ELSE COALESCE(s.pickup_at, s.updated_at) END
FROM shipments s
WHERE s.load_id IS NULL AND s.vehicle_id IS NOT NULL AND s.driver_id IS NOT NULL
  AND s.status IN ('assigned', 'in_transit', 'delayed')
ON CONFLICT DO NOTHING;
UPDATE shipments s SET load_id = l.id
FROM loads l
WHERE s.load_id IS NULL AND l.organization_id = s.organization_id AND l.load_number = 'LD-' || s.shipment_number;

-- Safety & compliance incidents (accidents, breakdowns, violations, cargo damage...).
CREATE TABLE IF NOT EXISTS compliance_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  incident_number text NOT NULL,
  incident_type text NOT NULL CHECK (incident_type IN ('accident', 'breakdown', 'traffic_violation', 'cargo_damage', 'theft', 'other')),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved')),
  vehicle_id uuid REFERENCES vehicles(id) ON DELETE SET NULL,
  driver_id uuid REFERENCES drivers(id) ON DELETE SET NULL,
  shipment_id uuid REFERENCES shipments(id) ON DELETE SET NULL,
  location text,
  description text NOT NULL,
  cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, incident_number)
);
CREATE INDEX IF NOT EXISTS idx_incidents_org_time ON compliance_incidents (organization_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_shipments_org_created ON shipments (organization_id, created_at DESC);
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
  FOREACH table_name IN ARRAY ARRAY['organizations','users','roles','clients','drivers','vehicles','shipments','loads','invoices','maintenance_work_orders','compliance_incidents']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', table_name, table_name);
  END LOOP;
END $$;

COMMIT;

-- Part payments (qiston mein ada'igi): an invoice can be paid in several instalments.
-- Safe to run more than once. Only adds things; existing data is copied, never changed or deleted.

CREATE TABLE IF NOT EXISTS invoice_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id),
  receipt_number text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL,
  method text CHECK (method IS NULL OR method IN ('cash', 'bank', 'cheque', 'online')),
  bank_name text,
  account_number text,
  iban text,
  reference text,
  notes text,
  proof_file_name text,
  proof_mime_type text CHECK (proof_mime_type IS NULL OR proof_mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  proof_data bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, receipt_number)
);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice ON invoice_payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_client ON invoice_payments (organization_id, client_id, paid_at);

-- Money received so far on the invoice (kept equal to the sum of its payments by the app).
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_paid numeric(14,2) NOT NULL DEFAULT 0;

-- Backfill: every invoice already marked paid gets one payment for its full total,
-- with the bank details and proof file that were saved on the invoice.
INSERT INTO invoice_payments (organization_id, invoice_id, client_id, receipt_number, amount, paid_at, method,
  bank_name, account_number, iban, reference, proof_file_name, proof_mime_type, proof_data)
SELECT i.organization_id, i.id, i.client_id, 'RCPT-' || i.invoice_number, i.total_amount, COALESCE(i.paid_at, i.updated_at),
  CASE WHEN COALESCE(i.payment_bank_name, i.payer_account_number, i.payer_iban) IS NOT NULL THEN 'bank' END,
  i.payment_bank_name, i.payer_account_number, i.payer_iban, i.payment_reference, r.file_name, r.mime_type, r.file_data
FROM invoices i
LEFT JOIN invoice_payment_receipts r ON r.invoice_id = i.id
WHERE i.status = 'paid' AND i.total_amount > 0
  AND NOT EXISTS (SELECT 1 FROM invoice_payments p WHERE p.invoice_id = i.id)
ON CONFLICT (organization_id, receipt_number) DO NOTHING;

UPDATE invoices i SET amount_paid = x.paid
FROM (SELECT inv.id, COALESCE(SUM(p.amount), 0) AS paid FROM invoices inv LEFT JOIN invoice_payments p ON p.invoice_id = inv.id GROUP BY inv.id) x
WHERE x.id = i.id AND i.amount_paid IS DISTINCT FROM x.paid;

-- Security & error logging (additive, safe to run more than once).

-- Every failed API request: what was called, what went wrong, who and from where.
CREATE TABLE IF NOT EXISTS error_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text,                                   -- shown to the user as "Error ID" so a report can be matched
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  method text,
  path text,
  status integer NOT NULL,
  level text NOT NULL DEFAULT 'error' CHECK (level IN ('error', 'warning')),
  message text NOT NULL,                             -- message sent to the user
  error_code text,                                   -- e.g. Postgres code 23505, ZodError, AuthError
  details jsonb,                                     -- validation details, constraint name, internal cause
  stack text,                                        -- server errors (5xx) only; never sent to the browser
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_logs_org_created ON error_logs (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_logs_status ON error_logs (status, created_at DESC);

-- Audit trail: where each change came from.
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address inet;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent text;
CREATE INDEX IF NOT EXISTS idx_audit_org_entity ON audit_logs (organization_id, entity_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_org_actor ON audit_logs (organization_id, actor_user_id, created_at DESC);

-- Login sessions list per user.
CREATE INDEX IF NOT EXISTS idx_sessions_user_seen ON auth_sessions (user_id, last_seen_at DESC);

-- "Trip profit" gets its own right (it used to ride on "View reports").
-- Everyone who can see reports today keeps seeing Trip profit; after this it can be switched off per role / user.
INSERT INTO permissions (code, name, description, module, sort_order)
VALUES ('nav.profit', 'View trip profit', 'Profit and loss per trip, truck, route and customer', 'Reports', 115)
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, active, set_by_level)
SELECT rp.role_id, profit.id, rp.active, rp.set_by_level
FROM role_permissions rp
JOIN permissions reports ON reports.id = rp.permission_id AND reports.code = 'nav.analytics'
CROSS JOIN permissions profit
WHERE profit.code = 'nav.profit'
ON CONFLICT DO NOTHING;

-- A user whose reports page was turned off personally does not suddenly get Trip profit.
INSERT INTO user_permission_overrides (user_id, permission_id, set_by_level, set_by_user_id)
SELECT upo.user_id, profit.id, upo.set_by_level, upo.set_by_user_id
FROM user_permission_overrides upo
JOIN permissions reports ON reports.id = upo.permission_id AND reports.code = 'nav.analytics'
CROSS JOIN permissions profit
WHERE profit.code = 'nav.profit'
ON CONFLICT DO NOTHING;

-- Archive (recycle bin): a deleted record is moved here with everything deleted along with it,
-- and can be restored for 30 days. Additive, safe to run more than once.
CREATE TABLE IF NOT EXISTS archived_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL,              -- client, driver, vehicle, invoice, maintenance, shipment, expense
  entity_id uuid NOT NULL,
  label text NOT NULL,                    -- what the user sees: "Ali Traders (CL-0012)", "INV-2026-0045"
  data jsonb NOT NULL,                    -- the record itself
  children jsonb NOT NULL DEFAULT '{}'::jsonb,  -- rows deleted with it (invoice items, payments, booking history …)
  links jsonb NOT NULL DEFAULT '{}'::jsonb,     -- rows that pointed to it and were cleared (expense → truck …), re-linked on restore
  archived_by uuid REFERENCES users(id) ON DELETE SET NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX IF NOT EXISTS idx_archived_org_time ON archived_records (organization_id, archived_at DESC);
CREATE INDEX IF NOT EXISTS idx_archived_expiry ON archived_records (expires_at);

-- Right to open Settings → Archive and to delete forever. Given to roles that can manage settings.
INSERT INTO permissions (code, name, description, module, sort_order)
VALUES ('archive.manage', 'Manage archive', 'Restore deleted records or delete them forever', 'Administration', 145)
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, active, set_by_level)
SELECT rp.role_id, archive.id, rp.active, rp.set_by_level
FROM role_permissions rp
JOIN permissions settings ON settings.id = rp.permission_id AND settings.code = 'settings.manage'
CROSS JOIN permissions archive
WHERE archive.code = 'archive.manage'
ON CONFLICT DO NOTHING;

-- Two-step login (authenticator app). Additive, safe to run more than once.
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_secret text;                 -- base32; set during setup, kept while on
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled_at timestamptz;      -- NULL = two-step login is off
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_last_step bigint;            -- last code used (a code works only once)
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_backup_codes text[] NOT NULL DEFAULT '{}'; -- sha256 of unused backup codes

-- Password was right, waiting for the 6-digit code. Lives for 5 minutes.
CREATE TABLE IF NOT EXISTS auth_login_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  attempts int NOT NULL DEFAULT 0,
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes'
);
CREATE INDEX IF NOT EXISTS idx_login_challenges_expiry ON auth_login_challenges (expires_at);

-- Company rule (organizations.settings.require_two_factor_admins = true): Super Admins must turn it on.

-- Owner access model. Safe to run more than once.
--  * The application owner (platform admin) is the hidden Level 0 user of every company and signs in to any company
--    with the platform email + password. Company users never see L0 users, the L0 role or L0 settings.
--  * A company's own administrator is Level 1 ("Company Admin"): every company right except Archive and the logs
--    (activity history / error log). The owner can grant those later.

-- Which platform admin a hidden owner user belongs to (NULL for normal company users).
ALTER TABLE users ADD COLUMN IF NOT EXISTS platform_admin_id uuid REFERENCES platform_admins(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_org_platform_admin ON users (organization_id, platform_admin_id) WHERE platform_admin_id IS NOT NULL;

UPDATE permissions SET module = 'Admin' WHERE code = 'archive.manage' AND module = 'Administration';

-- The L0 role belongs to the owner.
UPDATE roles SET name = 'Owner (FleetPulse)', description = 'Application owner: full access in every company', color = '#0f5448'
WHERE code = 'super_admin' AND is_system;

-- Company Admin (L1) in every company.
INSERT INTO roles (organization_id, code, name, description, color, is_system, level)
SELECT o.id, 'admin', 'Company Admin', 'Runs the company: all company rights', '#0f5448', true, 1 FROM organizations o
ON CONFLICT (organization_id, code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, active, set_by_level)
SELECT r.id, p.id, true, 0 FROM roles r CROSS JOIN permissions p
WHERE r.code = 'admin' AND r.is_system AND p.code NOT IN ('archive.manage', 'audit.view')
ON CONFLICT DO NOTHING;

-- Viewer moves below the Company Admin so the admin can manage it.
UPDATE roles SET level = 3 WHERE code = 'viewer' AND is_system AND level = 1;

-- Existing company administrators (L0 but not the owner) become Company Admin (L1).
INSERT INTO user_roles (user_id, role_id)
SELECT ur.user_id, a.id
FROM user_roles ur
JOIN roles s ON s.id = ur.role_id AND s.code = 'super_admin'
JOIN users u ON u.id = ur.user_id AND u.platform_admin_id IS NULL
JOIN roles a ON a.organization_id = s.organization_id AND a.code = 'admin'
ON CONFLICT DO NOTHING;

DELETE FROM user_roles ur USING roles s, users u
WHERE s.id = ur.role_id AND s.code = 'super_admin' AND u.id = ur.user_id AND u.platform_admin_id IS NULL;
