-- Company Admin roles get "Review workshop MRERs" (workshop.approve).
-- 0001_workshop granted it only to the hidden application-owner role, so a company admin
-- could submit MRER bills but nobody in the company could approve them.
INSERT INTO role_permissions (role_id, permission_id, active, set_by_level)
SELECT r.id, p.id, true, 0
FROM roles r
JOIN permissions p ON p.code = 'workshop.approve'
WHERE r.code = 'admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;
