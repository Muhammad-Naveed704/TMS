-- Additive workshop migration. Safe to rerun on an existing tenant database.
CREATE TABLE IF NOT EXISTS workshop_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  title text NOT NULL,
  scope text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('corrective', 'preventive')),
  priority text NOT NULL CHECK (priority IN ('normal', 'high', 'critical')),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'cancelled')),
  scheduled_on date NOT NULL,
  completion_notes text,
  actual_cost numeric(14,2) CHECK (actual_cost >= 0),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_workshop_jobs_org_number ON workshop_jobs (organization_id, number DESC);
CREATE INDEX IF NOT EXISTS idx_workshop_jobs_vehicle ON workshop_jobs (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_workshop_jobs_org_status ON workshop_jobs (organization_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workshop_one_open_preventive ON workshop_jobs (organization_id, vehicle_id)
  WHERE kind = 'preventive' AND status IN ('planned', 'in_progress');

CREATE TABLE IF NOT EXISTS workshop_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  job_id uuid NOT NULL REFERENCES workshop_jobs(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('parts', 'labor', 'external_service', 'other')),
  description text NOT NULL,
  vendor text,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reviewed_by IS NULL OR reviewed_by IS DISTINCT FROM requested_by)
);
CREATE INDEX IF NOT EXISTS idx_workshop_requests_job_number ON workshop_requests (job_id, number DESC);
CREATE INDEX IF NOT EXISTS idx_workshop_requests_pending ON workshop_requests (job_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_workshop_audit_history ON audit_logs (organization_id, entity_id, created_at DESC, id DESC)
  WHERE entity_type = 'workshop_job';

ALTER TABLE trip_expenses ADD COLUMN IF NOT EXISTS workshop_job_id uuid REFERENCES workshop_jobs(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_workshop_job ON trip_expenses (workshop_job_id)
  WHERE workshop_job_id IS NOT NULL;

WITH added AS (
  INSERT INTO permissions (code, name, description, module, sort_order)
  VALUES ('workshop.approve', 'Review workshop MRERs',
          'Approve or reject workshop repair and expense requests submitted by other users', 'Management', 81)
  ON CONFLICT (code) DO NOTHING
  RETURNING id
)
INSERT INTO role_permissions (role_id, permission_id, active, set_by_level)
SELECT roles.id, added.id, true, 0 FROM roles CROSS JOIN added
WHERE roles.code = 'super_admin' AND roles.is_system
ON CONFLICT (role_id, permission_id) DO NOTHING;
