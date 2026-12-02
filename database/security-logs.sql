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
