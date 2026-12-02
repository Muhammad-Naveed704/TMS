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
