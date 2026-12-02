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

-- Company rule (organizations.settings.require_two_factor_admins = true): company admins (Level 1) must turn it on.
