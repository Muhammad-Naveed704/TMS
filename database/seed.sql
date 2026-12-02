BEGIN;

INSERT INTO organizations (id, name, slug)
VALUES ('10000000-0000-4000-8000-000000000001', 'FleetPulse Logistics', 'fleetpulse')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

UPDATE organizations SET business_id = COALESCE(business_id, 'PK-TMS-927401'), operations_email = COALESCE(operations_email, 'ops@fleetpulse.local')
WHERE id = '10000000-0000-4000-8000-000000000001';

INSERT INTO permissions (code, name, description, module, sort_order) VALUES
('nav.control_tower', 'View control tower', 'See executive KPIs and operations dashboard', 'Operations', 10),
('nav.shipments', 'Manage shipments', 'View and manage bookings and consignments', 'Operations', 20),
('nav.tracking', 'View live tracking', 'See vehicle locations and telemetry', 'Operations', 30),
('nav.routes', 'Manage routes & dispatch', 'Plan routes and dispatch loads', 'Operations', 40),
('nav.fleet', 'Manage fleet', 'Create and update fleet assets', 'Management', 50),
('nav.drivers', 'Manage drivers', 'Create and update driver records', 'Management', 60),
('nav.clients', 'Manage customers', 'Create and update customer CRM records', 'Management', 70),
('nav.maintenance', 'Manage maintenance', 'Access work orders and service plans', 'Management', 80),
('nav.expenses', 'Manage fuel & expenses', 'Create and reconcile operating expenses', 'Finance', 90),
('nav.invoices', 'Manage accounts & billing', 'Access invoices and receivables', 'Finance', 100),
('nav.analytics', 'View analytics', 'Access performance analytics', 'Intelligence', 110),
('nav.profit', 'View trip profit', 'Profit and loss per trip, truck, route and customer', 'Intelligence', 115),
('nav.compliance', 'Manage compliance', 'Access safety and compliance records', 'Intelligence', 120),
('settings.manage', 'Manage workspace settings', 'Update organization and operational preferences', 'Administration', 130),
('users.manage', 'Manage users', 'Create, edit, suspend and delete users', 'Administration', 140),
('roles.manage', 'Manage roles & permissions', 'Create roles and assign permissions', 'Administration', 150),
('audit.view', 'View audit log', 'Review security and administration activity', 'Administration', 160),
('data.import', 'Bulk data import', 'Upload Excel templates to create or update clients, vehicles and drivers in bulk', 'Administration', 170)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, module = EXCLUDED.module, sort_order = EXCLUDED.sort_order;

INSERT INTO roles (id, organization_id, code, name, description, color, is_system, level) VALUES
('70000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'super_admin', 'Super Admin', 'Complete workspace and security access', '#ef6c3b', true, 0),
('70000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'dispatcher', 'Dispatcher', 'Bookings, dispatch, tracking, fleet and drivers', '#0f766e', true, 2),
('70000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'accountant', 'Accountant', 'Expenses, invoices and financial analytics', '#6366f1', true, 4),
('70000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'viewer', 'Executive Viewer', 'Read-oriented dashboard and analytics access', '#64748b', true, 1)
ON CONFLICT (organization_id, code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, color = EXCLUDED.color, level = EXCLUDED.level;

INSERT INTO role_permissions (role_id, permission_id)
SELECT '70000000-0000-4000-8000-000000000001', id FROM permissions
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
SELECT '70000000-0000-4000-8000-000000000002', id FROM permissions WHERE code IN ('nav.control_tower','nav.shipments','nav.tracking','nav.routes','nav.fleet','nav.drivers','nav.clients','nav.maintenance')
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
SELECT '70000000-0000-4000-8000-000000000003', id FROM permissions WHERE code IN ('nav.control_tower','nav.expenses','nav.invoices','nav.analytics','nav.profit')
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
SELECT '70000000-0000-4000-8000-000000000004', id FROM permissions WHERE code IN ('nav.control_tower','nav.tracking','nav.analytics','nav.profit','nav.compliance')
ON CONFLICT DO NOTHING;

INSERT INTO users (id, organization_id, name, email, phone, job_title, password_hash, status, force_password_change)
VALUES ('80000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Muhammad Naveed', 'admin@fleetpulse.local', '+92 300 0000000', 'Operations Admin', crypt('Admin@123', gen_salt('bf', 12)), 'active', true)
ON CONFLICT (organization_id, (lower(email))) DO UPDATE SET name = EXCLUDED.name, job_title = EXCLUDED.job_title;

INSERT INTO user_roles (user_id, role_id) VALUES
('80000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001')
ON CONFLICT DO NOTHING;

-- Platform owner (application super user). Change this password after the first login.
INSERT INTO platform_admins (name, email, password_hash)
SELECT 'Platform Owner', 'owner@fleetpulse.local', crypt('Owner@12345', gen_salt('bf', 12))
WHERE NOT EXISTS (SELECT 1 FROM platform_admins);

INSERT INTO clients (id, organization_id, code, name, contact_name, email, phone, credit_limit, outstanding, payment_terms_days) VALUES
('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'CL-001', 'Lucky Textile Mills Ltd.', 'Ahmed Raza', 'logistics@luckytextile.pk', '+92 21 3512 4488', 8000000, 2180000, 30),
('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'CL-002', 'Packages Mall Distributors', 'Sara Khan', 'supply@packages.pk', '+92 42 3577 2000', 5000000, 940000, 30),
('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'CL-003', 'Engro Polymer & Chemicals', 'Hassan Shah', 'dispatch@engro.com', '+92 21 111 411 411', 12000000, 3460000, 45)
ON CONFLICT (organization_id, code) DO NOTHING;

INSERT INTO drivers (id, organization_id, employee_code, name, phone, cnic, license_number, license_type, license_expires_on, safety_score, status, current_hours) VALUES
('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'DRV-001', 'Muhammad Tariq', '+92 300 451 7822', '42101-1234567-1', 'HTV-778812', 'HTV', '2028-04-30', 96, 'driving', 6.4),
('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'DRV-002', 'Zulfiqar Ali', '+92 321 667 1290', '35202-7654321-9', 'HTV-551904', 'HTV', '2027-11-20', 94, 'driving', 5.3),
('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'DRV-003', 'Kamran Khan', '+92 333 218 7401', '61101-1122334-3', 'HTV-442781', 'HTV', '2027-08-14', 91, 'available', 2.1),
('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'DRV-004', 'Bilal Ahmed', '+92 302 991 4705', '54400-4455667-5', 'HTV-309144', 'HTV', '2028-01-03', 89, 'available', 0)
ON CONFLICT (organization_id, employee_code) DO NOTHING;

INSERT INTO vehicles (id, organization_id, registration_number, make, model, vehicle_type, capacity_tons, status, odometer_km, fuel_level, latitude, longitude, current_location, next_service_on, insurance_expires_on, fitness_expires_on) VALUES
('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'TLA-892', 'Hino', '500', '40ft Container', 28, 'on_route', 184420, 64, 30.1575, 71.5249, 'Multan Bypass', '2026-12-12', '2027-06-30', '2027-03-15'),
('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'LES-4419', 'Isuzu', 'F-Series', '20ft Container', 16, 'on_route', 96115, 51, 32.7753, 72.7068, 'Kallar Kahar (M-2)', '2026-12-28', '2027-08-15', '2027-05-10'),
('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'KHI-9921', 'Daewoo', 'Novus', '40ft Flatbed', 30, 'available', 128036, 95, 31.4504, 73.1350, 'Faisalabad Yard', '2026-12-05', '2027-03-21', '2027-02-04'),
('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'KHI-5572', 'Master', 'Foton', 'Reefer', 22, 'maintenance', 215804, 26, 24.8607, 67.0011, 'Karachi Workshop', '2026-11-27', '2027-04-08', '2026-12-22')
ON CONFLICT (organization_id, registration_number) DO NOTHING;

INSERT INTO shipments (id, organization_id, shipment_number, consignment_number, client_id, driver_id, vehicle_id, origin_city, origin_address, destination_city, destination_address, cargo_description, cargo_weight_tons, freight_amount, status, progress, pickup_at, eta, notes) VALUES
('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'ORD-2026-1041', 'CN-KHI-88412', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Karachi', 'Port Qasim', 'Lahore', 'Sundar Industrial Estate', 'Textile export cargo', 24, 185000, 'in_transit', 72, now() - interval '12 hours', now() + interval '6 hours 20 minutes', 'Priority export consignment'),
('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'ORD-2026-1042', 'CN-LHR-88413', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Lahore', 'Kot Lakhpat', 'Islamabad', 'I-9 Sector', 'Retail distribution stock', 11, 78000, 'in_transit', 84, now() - interval '4 hours', now() + interval '2 hours 15 minutes', NULL),
('50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'ORD-2026-1043', 'CN-KHI-88414', '20000000-0000-4000-8000-000000000003', NULL, NULL, 'Karachi', 'Bin Qasim', 'Faisalabad', 'Khurrianwala', 'Polymer raw material', 28, 172000, 'pending', 0, NULL, now() + interval '1 day', 'Vehicle assignment required')
ON CONFLICT (organization_id, shipment_number) DO NOTHING;

INSERT INTO shipments (organization_id, shipment_number, consignment_number, client_id, driver_id, vehicle_id, origin_city, destination_city, cargo_description, cargo_weight_tons, freight_amount, status, progress, pickup_at, eta, delivered_at, created_at)
SELECT
  '10000000-0000-4000-8000-000000000001',
  'HIST-2026-' || lpad(n::text, 3, '0'),
  'CN-HIST-' || lpad(n::text, 3, '0'),
  '20000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000003',
  '40000000-0000-4000-8000-000000000003',
  CASE WHEN n % 3 = 0 THEN 'Karachi' WHEN n % 3 = 1 THEN 'Lahore' ELSE 'Faisalabad' END,
  CASE WHEN n % 3 = 0 THEN 'Lahore' WHEN n % 3 = 1 THEN 'Islamabad' ELSE 'Karachi' END,
  'Historical delivered freight', 18 + (n % 8), 120000 + (n % 9) * 17000,
  'delivered', 100,
  CURRENT_DATE - n * interval '1 day' - interval '10 hours',
  CURRENT_DATE - n * interval '1 day' + interval '4 hours',
  CURRENT_DATE - n * interval '1 day' + interval '3 hours',
  CURRENT_DATE - n * interval '1 day' - interval '12 hours'
FROM generate_series(1, 89) AS n
ON CONFLICT (organization_id, shipment_number) DO NOTHING;

INSERT INTO invoices (id, organization_id, invoice_number, shipment_id, client_id, subtotal, tax_amount, status, issued_on, due_on) VALUES
('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'INV-2026-0811', '50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 185000, 29600, 'sent', CURRENT_DATE - 10, CURRENT_DATE + 20),
('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'INV-2026-0812', '50000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 78000, 12480, 'paid', CURRENT_DATE - 8, CURRENT_DATE + 22)
ON CONFLICT (organization_id, invoice_number) DO NOTHING;

INSERT INTO trip_expenses (organization_id, expense_number, shipment_id, vehicle_id, category, vendor, amount, status, liters, receipt_number, incurred_at) VALUES
('10000000-0000-4000-8000-000000000001', 'EXP-2026-001', '50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'fuel', 'PSO Fleet Card', 38400, 'paid', 270, 'PSO-88412', now() - interval '6 hours'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-002', '50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'toll', 'M-Tag Motorway', 6250, 'paid', NULL, 'MT-99142', now() - interval '4 hours'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-003', '50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'fuel', 'Shell Pakistan', 24300, 'paid', 171, 'SHP-55109', now() - interval '2 hours')
ON CONFLICT (organization_id, expense_number) DO NOTHING;

INSERT INTO trip_expenses (organization_id, expense_number, vehicle_id, category, vendor, amount, status, liters, receipt_number, incurred_at) VALUES
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H01', '40000000-0000-4000-8000-000000000001', 'fuel', 'PSO Fleet Card', 91400, 'paid', 648, 'PSO-H01', now() - interval '1 month'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H02', '40000000-0000-4000-8000-000000000002', 'maintenance', 'Prime Workshop', 38800, 'paid', NULL, 'PW-H02', now() - interval '1 month 4 days'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H03', '40000000-0000-4000-8000-000000000003', 'fuel', 'Shell Pakistan', 85600, 'paid', 610, 'SHP-H03', now() - interval '2 months'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H04', '40000000-0000-4000-8000-000000000001', 'toll', 'M-Tag Motorway', 21900, 'paid', NULL, 'MT-H04', now() - interval '2 months 7 days'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H05', '40000000-0000-4000-8000-000000000002', 'fuel', 'Total Parco', 79300, 'paid', 566, 'TP-H05', now() - interval '3 months'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H06', '40000000-0000-4000-8000-000000000004', 'maintenance', 'Karachi Fleet Care', 46750, 'paid', NULL, 'KFC-H06', now() - interval '4 months'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H07', '40000000-0000-4000-8000-000000000003', 'insurance', 'EFU General', 122000, 'paid', NULL, 'EFU-H07', now() - interval '5 months'),
('10000000-0000-4000-8000-000000000001', 'EXP-2026-H08', '40000000-0000-4000-8000-000000000001', 'fuel', 'PSO Fleet Card', 73200, 'paid', 521, 'PSO-H08', now() - interval '6 months')
ON CONFLICT (organization_id, expense_number) DO NOTHING;

COMMIT;
