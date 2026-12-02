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
