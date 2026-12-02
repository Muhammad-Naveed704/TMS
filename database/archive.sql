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
