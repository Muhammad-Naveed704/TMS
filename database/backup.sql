--
-- PostgreSQL database dump
--

\restrict 8AHm0x1nQBMadhQwUzTzwXC89ijrPXyFxiQDVrcmJz3twsEYQnE4SMSlKZgvmJq

-- Dumped from database version 18.7 (Debian 18.7-1.pgdg13+5)
-- Dumped by pg_dump version 18.7 (Debian 18.7-1.pgdg13+5)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

ALTER TABLE IF EXISTS ONLY public.vehicles DROP CONSTRAINT IF EXISTS vehicles_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.user_roles DROP CONSTRAINT IF EXISTS user_roles_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_id_fkey;
ALTER TABLE IF EXISTS ONLY public.trip_expenses DROP CONSTRAINT IF EXISTS trip_expenses_vehicle_id_fkey;
ALTER TABLE IF EXISTS ONLY public.trip_expenses DROP CONSTRAINT IF EXISTS trip_expenses_shipment_id_fkey;
ALTER TABLE IF EXISTS ONLY public.trip_expenses DROP CONSTRAINT IF EXISTS trip_expenses_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_vehicle_id_fkey;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_driver_id_fkey;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_client_id_fkey;
ALTER TABLE IF EXISTS ONLY public.shipment_events DROP CONSTRAINT IF EXISTS shipment_events_shipment_id_fkey;
ALTER TABLE IF EXISTS ONLY public.roles DROP CONSTRAINT IF EXISTS roles_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_role_id_fkey;
ALTER TABLE IF EXISTS ONLY public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_permission_id_fkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_work_orders DROP CONSTRAINT IF EXISTS maintenance_work_orders_vehicle_id_fkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_work_orders DROP CONSTRAINT IF EXISTS maintenance_work_orders_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.invoices DROP CONSTRAINT IF EXISTS invoices_shipment_id_fkey;
ALTER TABLE IF EXISTS ONLY public.invoices DROP CONSTRAINT IF EXISTS invoices_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.invoices DROP CONSTRAINT IF EXISTS invoices_client_id_fkey;
ALTER TABLE IF EXISTS ONLY public.drivers DROP CONSTRAINT IF EXISTS drivers_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.clients DROP CONSTRAINT IF EXISTS clients_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_organization_id_fkey;
ALTER TABLE IF EXISTS ONLY public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_user_id_fkey;
DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON public.vehicles;
DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
DROP TRIGGER IF EXISTS trg_shipments_updated_at ON public.shipments;
DROP TRIGGER IF EXISTS trg_roles_updated_at ON public.roles;
DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
DROP TRIGGER IF EXISTS trg_maintenance_work_orders_updated_at ON public.maintenance_work_orders;
DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.invoices;
DROP TRIGGER IF EXISTS trg_drivers_updated_at ON public.drivers;
DROP TRIGGER IF EXISTS trg_clients_updated_at ON public.clients;
DROP INDEX IF EXISTS public.idx_vehicles_org_status;
DROP INDEX IF EXISTS public.idx_users_org_email;
DROP INDEX IF EXISTS public.idx_shipments_org_status;
DROP INDEX IF EXISTS public.idx_shipments_eta;
DROP INDEX IF EXISTS public.idx_sessions_user_expiry;
DROP INDEX IF EXISTS public.idx_invoices_org_status_due;
DROP INDEX IF EXISTS public.idx_expenses_org_number;
DROP INDEX IF EXISTS public.idx_expenses_org_date;
DROP INDEX IF EXISTS public.idx_expenses_org_category_status;
DROP INDEX IF EXISTS public.idx_events_shipment_time;
DROP INDEX IF EXISTS public.idx_drivers_org_status;
DROP INDEX IF EXISTS public.idx_audit_org_created;
ALTER TABLE IF EXISTS ONLY public.vehicles DROP CONSTRAINT IF EXISTS vehicles_pkey;
ALTER TABLE IF EXISTS ONLY public.vehicles DROP CONSTRAINT IF EXISTS vehicles_organization_id_registration_number_key;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_pkey;
ALTER TABLE IF EXISTS ONLY public.user_roles DROP CONSTRAINT IF EXISTS user_roles_pkey;
ALTER TABLE IF EXISTS ONLY public.trip_expenses DROP CONSTRAINT IF EXISTS trip_expenses_pkey;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_pkey;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_organization_id_shipment_number_key;
ALTER TABLE IF EXISTS ONLY public.shipments DROP CONSTRAINT IF EXISTS shipments_organization_id_consignment_number_key;
ALTER TABLE IF EXISTS ONLY public.shipment_events DROP CONSTRAINT IF EXISTS shipment_events_pkey;
ALTER TABLE IF EXISTS ONLY public.roles DROP CONSTRAINT IF EXISTS roles_pkey;
ALTER TABLE IF EXISTS ONLY public.roles DROP CONSTRAINT IF EXISTS roles_organization_id_code_key;
ALTER TABLE IF EXISTS ONLY public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_pkey;
ALTER TABLE IF EXISTS ONLY public.permissions DROP CONSTRAINT IF EXISTS permissions_pkey;
ALTER TABLE IF EXISTS ONLY public.permissions DROP CONSTRAINT IF EXISTS permissions_code_key;
ALTER TABLE IF EXISTS ONLY public.organizations DROP CONSTRAINT IF EXISTS organizations_slug_key;
ALTER TABLE IF EXISTS ONLY public.organizations DROP CONSTRAINT IF EXISTS organizations_pkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_work_orders DROP CONSTRAINT IF EXISTS maintenance_work_orders_pkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_work_orders DROP CONSTRAINT IF EXISTS maintenance_work_orders_organization_id_work_order_number_key;
ALTER TABLE IF EXISTS ONLY public.invoices DROP CONSTRAINT IF EXISTS invoices_shipment_id_key;
ALTER TABLE IF EXISTS ONLY public.invoices DROP CONSTRAINT IF EXISTS invoices_pkey;
ALTER TABLE IF EXISTS ONLY public.invoices DROP CONSTRAINT IF EXISTS invoices_organization_id_invoice_number_key;
ALTER TABLE IF EXISTS ONLY public.drivers DROP CONSTRAINT IF EXISTS drivers_pkey;
ALTER TABLE IF EXISTS ONLY public.drivers DROP CONSTRAINT IF EXISTS drivers_organization_id_license_number_key;
ALTER TABLE IF EXISTS ONLY public.drivers DROP CONSTRAINT IF EXISTS drivers_organization_id_employee_code_key;
ALTER TABLE IF EXISTS ONLY public.clients DROP CONSTRAINT IF EXISTS clients_pkey;
ALTER TABLE IF EXISTS ONLY public.clients DROP CONSTRAINT IF EXISTS clients_organization_id_code_key;
ALTER TABLE IF EXISTS ONLY public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_token_hash_key;
ALTER TABLE IF EXISTS ONLY public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_pkey;
ALTER TABLE IF EXISTS ONLY public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_pkey;
DROP TABLE IF EXISTS public.vehicles;
DROP TABLE IF EXISTS public.users;
DROP TABLE IF EXISTS public.user_roles;
DROP TABLE IF EXISTS public.trip_expenses;
DROP TABLE IF EXISTS public.shipments;
DROP TABLE IF EXISTS public.shipment_events;
DROP TABLE IF EXISTS public.roles;
DROP TABLE IF EXISTS public.role_permissions;
DROP TABLE IF EXISTS public.permissions;
DROP TABLE IF EXISTS public.organizations;
DROP TABLE IF EXISTS public.maintenance_work_orders;
DROP TABLE IF EXISTS public.invoices;
DROP TABLE IF EXISTS public.drivers;
DROP TABLE IF EXISTS public.clients;
DROP TABLE IF EXISTS public.auth_sessions;
DROP TABLE IF EXISTS public.audit_logs;
DROP FUNCTION IF EXISTS public.set_updated_at();
DROP TYPE IF EXISTS public.vehicle_status;
DROP TYPE IF EXISTS public.shipment_status;
DROP TYPE IF EXISTS public.invoice_status;
DROP TYPE IF EXISTS public.driver_status;
DROP EXTENSION IF EXISTS pgcrypto;
--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: driver_status; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.driver_status AS ENUM (
    'available',
    'driving',
    'off_duty',
    'suspended'
);


ALTER TYPE public.driver_status OWNER TO postgres;

--
-- Name: invoice_status; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.invoice_status AS ENUM (
    'draft',
    'sent',
    'paid',
    'overdue',
    'void'
);


ALTER TYPE public.invoice_status OWNER TO postgres;

--
-- Name: shipment_status; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.shipment_status AS ENUM (
    'pending',
    'assigned',
    'in_transit',
    'delivered',
    'cancelled',
    'delayed'
);


ALTER TYPE public.shipment_status OWNER TO postgres;

--
-- Name: vehicle_status; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public.vehicle_status AS ENUM (
    'available',
    'on_route',
    'maintenance',
    'offline'
);


ALTER TYPE public.vehicle_status OWNER TO postgres;

--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION public.set_updated_at() OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    actor_user_id uuid,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.audit_logs OWNER TO postgres;

--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.auth_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    ip_address inet,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.auth_sessions OWNER TO postgres;

--
-- Name: clients; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    contact_name text,
    email text,
    phone text,
    credit_limit numeric(14,2) DEFAULT 0 NOT NULL,
    outstanding numeric(14,2) DEFAULT 0 NOT NULL,
    payment_terms_days integer DEFAULT 30 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT clients_credit_limit_check CHECK ((credit_limit >= (0)::numeric)),
    CONSTRAINT clients_outstanding_check CHECK ((outstanding >= (0)::numeric)),
    CONSTRAINT clients_payment_terms_days_check CHECK (((payment_terms_days >= 0) AND (payment_terms_days <= 365)))
);


ALTER TABLE public.clients OWNER TO postgres;

--
-- Name: drivers; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.drivers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    employee_code text NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    cnic text,
    license_number text NOT NULL,
    license_type text DEFAULT 'HTV'::text NOT NULL,
    license_expires_on date,
    safety_score numeric(5,2) DEFAULT 100 NOT NULL,
    status public.driver_status DEFAULT 'available'::public.driver_status NOT NULL,
    current_hours numeric(5,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT drivers_safety_score_check CHECK (((safety_score >= (0)::numeric) AND (safety_score <= (100)::numeric)))
);


ALTER TABLE public.drivers OWNER TO postgres;

--
-- Name: invoices; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    invoice_number text NOT NULL,
    shipment_id uuid NOT NULL,
    client_id uuid NOT NULL,
    subtotal numeric(14,2) NOT NULL,
    tax_amount numeric(14,2) DEFAULT 0 NOT NULL,
    total_amount numeric(14,2) GENERATED ALWAYS AS ((subtotal + tax_amount)) STORED,
    status public.invoice_status DEFAULT 'draft'::public.invoice_status NOT NULL,
    issued_on date DEFAULT CURRENT_DATE NOT NULL,
    due_on date NOT NULL,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invoices_subtotal_check CHECK ((subtotal >= (0)::numeric)),
    CONSTRAINT invoices_tax_amount_check CHECK ((tax_amount >= (0)::numeric))
);


ALTER TABLE public.invoices OWNER TO postgres;

--
-- Name: maintenance_work_orders; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.maintenance_work_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    work_order_number text NOT NULL,
    title text NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    status text DEFAULT 'scheduled'::text NOT NULL,
    scheduled_on date NOT NULL,
    completed_on date,
    estimated_cost numeric(14,2) DEFAULT 0 NOT NULL,
    actual_cost numeric(14,2),
    odometer_km integer,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT maintenance_work_orders_priority_check CHECK ((priority = ANY (ARRAY['normal'::text, 'high'::text, 'critical'::text]))),
    CONSTRAINT maintenance_work_orders_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text])))
);


ALTER TABLE public.maintenance_work_orders OWNER TO postgres;

--
-- Name: organizations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.organizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    timezone text DEFAULT 'Asia/Karachi'::text NOT NULL,
    currency character(3) DEFAULT 'PKR'::bpchar NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    business_id text,
    operations_email text,
    distance_unit text DEFAULT 'km'::text NOT NULL,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL
);


ALTER TABLE public.organizations OWNER TO postgres;

--
-- Name: permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    module text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


ALTER TABLE public.permissions OWNER TO postgres;

--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.role_permissions OWNER TO postgres;

--
-- Name: roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    color text DEFAULT '#0f5448'::text NOT NULL,
    is_system boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.roles OWNER TO postgres;

--
-- Name: shipment_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.shipment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_id uuid NOT NULL,
    event_type text NOT NULL,
    title text NOT NULL,
    description text,
    latitude numeric(10,7),
    longitude numeric(10,7),
    location text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL
);


ALTER TABLE public.shipment_events OWNER TO postgres;

--
-- Name: shipments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.shipments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    shipment_number text NOT NULL,
    consignment_number text NOT NULL,
    client_id uuid NOT NULL,
    driver_id uuid,
    vehicle_id uuid,
    origin_city text NOT NULL,
    origin_address text,
    destination_city text NOT NULL,
    destination_address text,
    cargo_description text NOT NULL,
    cargo_weight_tons numeric(8,2) NOT NULL,
    freight_amount numeric(14,2) NOT NULL,
    status public.shipment_status DEFAULT 'pending'::public.shipment_status NOT NULL,
    progress smallint DEFAULT 0 NOT NULL,
    pickup_at timestamp with time zone,
    eta timestamp with time zone,
    delivered_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT shipments_cargo_weight_tons_check CHECK ((cargo_weight_tons > (0)::numeric)),
    CONSTRAINT shipments_freight_amount_check CHECK ((freight_amount >= (0)::numeric)),
    CONSTRAINT shipments_progress_check CHECK (((progress >= 0) AND (progress <= 100)))
);


ALTER TABLE public.shipments OWNER TO postgres;

--
-- Name: trip_expenses; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.trip_expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    shipment_id uuid,
    vehicle_id uuid,
    category text NOT NULL,
    vendor text,
    amount numeric(14,2) NOT NULL,
    incurred_at timestamp with time zone DEFAULT now() NOT NULL,
    receipt_url text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expense_number text NOT NULL,
    status text DEFAULT 'paid'::text NOT NULL,
    liters numeric(10,2),
    receipt_number text,
    CONSTRAINT trip_expenses_amount_check CHECK ((amount > (0)::numeric))
);


ALTER TABLE public.trip_expenses OWNER TO postgres;

--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_roles (
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.user_roles OWNER TO postgres;

--
-- Name: users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    phone text,
    job_title text,
    password_hash text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    force_password_change boolean DEFAULT false NOT NULL,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_status_check CHECK ((status = ANY (ARRAY['active'::text, 'invited'::text, 'suspended'::text])))
);


ALTER TABLE public.users OWNER TO postgres;

--
-- Name: vehicles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    registration_number text NOT NULL,
    make text NOT NULL,
    model text NOT NULL,
    vehicle_type text NOT NULL,
    capacity_tons numeric(7,2) NOT NULL,
    status public.vehicle_status DEFAULT 'available'::public.vehicle_status NOT NULL,
    odometer_km integer DEFAULT 0 NOT NULL,
    fuel_level numeric(5,2) DEFAULT 100 NOT NULL,
    latitude numeric(10,7),
    longitude numeric(10,7),
    current_location text,
    next_service_on date,
    insurance_expires_on date,
    fitness_expires_on date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicles_capacity_tons_check CHECK ((capacity_tons > (0)::numeric)),
    CONSTRAINT vehicles_fuel_level_check CHECK (((fuel_level >= (0)::numeric) AND (fuel_level <= (100)::numeric))),
    CONSTRAINT vehicles_odometer_km_check CHECK ((odometer_km >= 0))
);


ALTER TABLE public.vehicles OWNER TO postgres;

--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.audit_logs (id, organization_id, actor_user_id, action, entity_type, entity_id, metadata, created_at) FROM stdin;
f8023960-3d55-42e6-be3d-2ae166eb5b31	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.created	role	426c4d61-a2f6-45d4-ae79-6ef965609b1d	{"permissions": []}	2026-11-27 19:35:58.388842+00
e8797393-5676-4a2d-83d9-097e7c22ccee	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	user.created	user	c9ecb1ed-993a-42e2-8874-0f468b093c9e	{"email": "qa-1795808157@fleetpulse.local", "roles": ["426c4d61-a2f6-45d4-ae79-6ef965609b1d"]}	2026-11-27 19:35:58.945553+00
48809613-aca4-4739-a7c0-6986b78712db	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	user.updated	user	c9ecb1ed-993a-42e2-8874-0f468b093c9e	{"fields": ["status", "role_ids"]}	2026-11-27 19:36:00.201772+00
8a74ed40-d6ad-420f-915e-56167bcb3f56	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	user.deleted	user	c9ecb1ed-993a-42e2-8874-0f468b093c9e	{"email": "qa-1795808157@fleetpulse.local"}	2026-11-27 19:36:00.245429+00
40a44585-aedb-4c9e-a98c-7ae0af642a38	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.deleted	role	426c4d61-a2f6-45d4-ae79-6ef965609b1d	{}	2026-11-27 19:36:01.570896+00
eedd738a-8e97-42e2-a156-e1a3bad8bc5b	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.created	role	58ac85ae-0ea6-4a24-81ea-0e9c92766beb	{"permissions": ["be1868da-dd72-4ed2-be1e-312dbf6ca355"]}	2026-11-27 19:38:56.967899+00
e8916d22-b948-4795-88da-bea43e31dee1	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	user.created	user	909f6c66-7640-4be3-8c23-dc23b33c34ef	{"email": "permission-1795808336@fleetpulse.local", "roles": ["58ac85ae-0ea6-4a24-81ea-0e9c92766beb"]}	2026-11-27 19:38:57.226647+00
9ced8db8-f2d3-496d-8844-1ed10cbfd9e4	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	user.deleted	user	909f6c66-7640-4be3-8c23-dc23b33c34ef	{"email": "permission-1795808336@fleetpulse.local"}	2026-11-27 19:38:57.893664+00
95a24e7c-15a4-4e03-9178-a8a752b6886c	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.deleted	role	58ac85ae-0ea6-4a24-81ea-0e9c92766beb	{}	2026-11-27 19:38:57.970186+00
e7115d34-b006-4120-8702-cf9a8a7d46ca	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.created	role	b9c8e95f-e439-4b57-8bdf-bf8b4644373d	{"permissions": []}	2026-11-27 19:45:05.00416+00
0287bc56-00ee-4914-8185-2da7dcd78959	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.updated	role	b9c8e95f-e439-4b57-8bdf-bf8b4644373d	{"fields": ["name", "description", "color"]}	2026-11-27 19:45:05.065687+00
159d3f38-0d9f-4398-9546-5ce5a2ab9560	10000000-0000-4000-8000-000000000001	80000000-0000-4000-8000-000000000001	role.deleted	role	b9c8e95f-e439-4b57-8bdf-bf8b4644373d	{}	2026-11-27 19:45:05.111771+00
\.


--
-- Data for Name: auth_sessions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.auth_sessions (id, user_id, token_hash, expires_at, ip_address, user_agent, created_at, last_seen_at) FROM stdin;
5d9c99db-061a-4243-ad64-a431ffb00560	80000000-0000-4000-8000-000000000001	c955f557f385cd81ee3dd04edab561b1060f94ef7cfa42d7574dd74f3f3f4055	2026-12-04 19:45:04.873+00	\N	Mozilla/5.0 (Windows NT 10.0; Microsoft Windows 10.0.26200; en-US) PowerShell/7.6.9	2026-11-27 19:45:04.875468+00	2026-11-27 19:45:05.103043+00
1940c21e-3e5c-41d9-bccf-8c0351a1bb72	80000000-0000-4000-8000-000000000001	241ff0e34f21e11a4af54e13bf6f15a095bd1a50d12a7cb8b20ea11d37a0812f	2026-12-04 19:35:57.897+00	\N	Mozilla/5.0 (Windows NT 10.0; Microsoft Windows 10.0.26200; en-US) PowerShell/7.6.9	2026-11-27 19:35:57.898733+00	2026-11-27 19:36:01.563458+00
fc390d0e-5bb3-482b-9b61-0360e5a243e9	80000000-0000-4000-8000-000000000001	100d27a77769fd491b8a84af8c05c3d5563fc3350db94d891104ccfed8baae36	2026-12-04 19:38:56.573+00	\N	Mozilla/5.0 (Windows NT 10.0; Microsoft Windows 10.0.26200; en-US) PowerShell/7.6.9	2026-11-27 19:38:56.575407+00	2026-11-27 19:38:57.962019+00
0ca51553-fc4e-4e79-9b9b-35dcfd8113a6	80000000-0000-4000-8000-000000000001	f172a7d67335a2e14e998a8907be0fcce07eba25c0b503f651600da29a74ed1e	2026-12-04 19:39:23.354+00	\N	Mozilla/5.0 (Windows NT 10.0; Microsoft Windows 10.0.26200; en-US) PowerShell/7.6.9	2026-11-27 19:39:23.355941+00	2026-11-27 19:39:23.420574+00
02aaf2bb-60d3-49f7-8032-058abbf91406	80000000-0000-4000-8000-000000000001	090a5f2d6c801ef45cc8b9723247b65d4a62be0842f13bc3085618c1f1fbfe1c	2026-12-04 19:32:13.109+00	\N	Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36	2026-11-27 19:32:13.111967+00	2026-11-27 20:09:36.808149+00
\.


--
-- Data for Name: clients; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.clients (id, organization_id, code, name, contact_name, email, phone, credit_limit, outstanding, payment_terms_days, active, created_at, updated_at) FROM stdin;
20000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	CL-001	Lucky Textile Mills Ltd.	Ahmed Raza	logistics@luckytextile.pk	+92 21 3512 4488	8000000.00	2180000.00	30	t	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
20000000-0000-4000-8000-000000000002	10000000-0000-4000-8000-000000000001	CL-002	Packages Mall Distributors	Sara Khan	supply@packages.pk	+92 42 3577 2000	5000000.00	940000.00	30	t	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
20000000-0000-4000-8000-000000000003	10000000-0000-4000-8000-000000000001	CL-003	Engro Polymer & Chemicals	Hassan Shah	dispatch@engro.com	+92 21 111 411 411	12000000.00	3460000.00	45	t	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
\.


--
-- Data for Name: drivers; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.drivers (id, organization_id, employee_code, name, phone, cnic, license_number, license_type, license_expires_on, safety_score, status, current_hours, created_at, updated_at) FROM stdin;
30000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	DRV-001	Muhammad Tariq	+92 300 451 7822	42101-1234567-1	HTV-778812	HTV	2028-04-30	96.00	driving	6.40	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
30000000-0000-4000-8000-000000000002	10000000-0000-4000-8000-000000000001	DRV-002	Zulfiqar Ali	+92 321 667 1290	35202-7654321-9	HTV-551904	HTV	2027-11-20	94.00	driving	5.30	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
30000000-0000-4000-8000-000000000003	10000000-0000-4000-8000-000000000001	DRV-003	Kamran Khan	+92 333 218 7401	61101-1122334-3	HTV-442781	HTV	2027-08-14	91.00	available	2.10	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
30000000-0000-4000-8000-000000000004	10000000-0000-4000-8000-000000000001	DRV-004	Bilal Ahmed	+92 302 991 4705	54400-4455667-5	HTV-309144	HTV	2028-01-03	89.00	available	0.00	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
\.


--
-- Data for Name: invoices; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.invoices (id, organization_id, invoice_number, shipment_id, client_id, subtotal, tax_amount, status, issued_on, due_on, paid_at, created_at, updated_at) FROM stdin;
60000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	INV-2026-0811	50000000-0000-4000-8000-000000000001	20000000-0000-4000-8000-000000000001	185000.00	29600.00	sent	2026-11-17	2026-12-17	\N	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
60000000-0000-4000-8000-000000000002	10000000-0000-4000-8000-000000000001	INV-2026-0812	50000000-0000-4000-8000-000000000002	20000000-0000-4000-8000-000000000002	78000.00	12480.00	paid	2026-11-19	2026-12-19	\N	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
\.


--
-- Data for Name: maintenance_work_orders; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.maintenance_work_orders (id, organization_id, vehicle_id, work_order_number, title, priority, status, scheduled_on, completed_on, estimated_cost, actual_cost, odometer_km, notes, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: organizations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.organizations (id, name, slug, timezone, currency, created_at, updated_at, business_id, operations_email, distance_unit, settings) FROM stdin;
10000000-0000-4000-8000-000000000001	FleetPulse Logistics	fleetpulse	Asia/Karachi	PKR	2026-11-27 19:01:15.587425+00	2026-11-27 19:28:52.510542+00	PK-TMS-927401	ops@fleetpulse.local	km	{}
\.


--
-- Data for Name: permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.permissions (id, code, name, description, module, sort_order) FROM stdin;
20f7c062-929e-4f51-a34b-3277d0d27249	nav.control_tower	View control tower	See executive KPIs and operations dashboard	Operations	10
a95e9a68-9f0b-4fdb-b707-aff5aa4ef625	nav.shipments	Manage shipments	View and manage bookings and consignments	Operations	20
b598ab0e-4bc3-4ca3-95da-7928d83fe609	nav.tracking	View live tracking	See vehicle locations and telemetry	Operations	30
d0727267-6258-4ed4-8228-851ff771d754	nav.routes	Manage routes & dispatch	Plan routes and dispatch loads	Operations	40
9e5c81b9-db73-4f6b-b409-8f3b9347ccfa	nav.fleet	Manage fleet	Create and update fleet assets	Management	50
379598c1-b406-4852-b437-9ccda292d84e	nav.drivers	Manage drivers	Create and update driver records	Management	60
05b60e16-ffc0-4869-a9b9-abd1b3623516	nav.clients	Manage customers	Create and update customer CRM records	Management	70
92ff1b2e-628f-4e8b-b7c4-47cc640e7094	nav.maintenance	Manage maintenance	Access work orders and service plans	Management	80
be1868da-dd72-4ed2-be1e-312dbf6ca355	nav.expenses	Manage fuel & expenses	Create and reconcile operating expenses	Finance	90
989a6b70-5fcd-48c4-b7f0-489f1a34e18c	nav.invoices	Manage accounts & billing	Access invoices and receivables	Finance	100
a3fd43cb-7801-4b4a-b48d-13b76bb79a0b	nav.analytics	View analytics	Access performance analytics	Intelligence	110
8ea2e202-aabb-4265-a94d-e1dd7db2b4b3	nav.compliance	Manage compliance	Access safety and compliance records	Intelligence	120
942cc3b8-e746-4a44-82fd-d8a590dbc907	settings.manage	Manage workspace settings	Update organization and operational preferences	Administration	130
2c0f2721-bff7-4eb3-b3d0-16f90a19c9bf	users.manage	Manage users	Create, edit, suspend and delete users	Administration	140
7e2e412b-8631-4f7d-931e-20b91ded87a4	roles.manage	Manage roles & permissions	Create roles and assign permissions	Administration	150
eeaf006f-5a8e-46b0-978e-e7f587c21f2b	audit.view	View audit log	Review security and administration activity	Administration	160
\.


--
-- Data for Name: role_permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.role_permissions (role_id, permission_id, created_at) FROM stdin;
70000000-0000-4000-8000-000000000001	20f7c062-929e-4f51-a34b-3277d0d27249	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	a95e9a68-9f0b-4fdb-b707-aff5aa4ef625	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	b598ab0e-4bc3-4ca3-95da-7928d83fe609	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	d0727267-6258-4ed4-8228-851ff771d754	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	9e5c81b9-db73-4f6b-b409-8f3b9347ccfa	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	379598c1-b406-4852-b437-9ccda292d84e	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	05b60e16-ffc0-4869-a9b9-abd1b3623516	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	92ff1b2e-628f-4e8b-b7c4-47cc640e7094	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	be1868da-dd72-4ed2-be1e-312dbf6ca355	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	989a6b70-5fcd-48c4-b7f0-489f1a34e18c	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	a3fd43cb-7801-4b4a-b48d-13b76bb79a0b	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	8ea2e202-aabb-4265-a94d-e1dd7db2b4b3	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	942cc3b8-e746-4a44-82fd-d8a590dbc907	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	2c0f2721-bff7-4eb3-b3d0-16f90a19c9bf	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	7e2e412b-8631-4f7d-931e-20b91ded87a4	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000001	eeaf006f-5a8e-46b0-978e-e7f587c21f2b	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	20f7c062-929e-4f51-a34b-3277d0d27249	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	a95e9a68-9f0b-4fdb-b707-aff5aa4ef625	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	b598ab0e-4bc3-4ca3-95da-7928d83fe609	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	d0727267-6258-4ed4-8228-851ff771d754	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	9e5c81b9-db73-4f6b-b409-8f3b9347ccfa	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	379598c1-b406-4852-b437-9ccda292d84e	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	05b60e16-ffc0-4869-a9b9-abd1b3623516	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	92ff1b2e-628f-4e8b-b7c4-47cc640e7094	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000003	20f7c062-929e-4f51-a34b-3277d0d27249	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000003	be1868da-dd72-4ed2-be1e-312dbf6ca355	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000003	989a6b70-5fcd-48c4-b7f0-489f1a34e18c	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000003	a3fd43cb-7801-4b4a-b48d-13b76bb79a0b	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000004	20f7c062-929e-4f51-a34b-3277d0d27249	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000004	b598ab0e-4bc3-4ca3-95da-7928d83fe609	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000004	a3fd43cb-7801-4b4a-b48d-13b76bb79a0b	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000004	8ea2e202-aabb-4265-a94d-e1dd7db2b4b3	2026-11-27 19:28:52.510542+00
\.


--
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.roles (id, organization_id, code, name, description, color, is_system, created_at, updated_at) FROM stdin;
70000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	super_admin	Super Admin	Complete workspace and security access	#ef6c3b	t	2026-11-27 19:28:52.510542+00	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000002	10000000-0000-4000-8000-000000000001	dispatcher	Dispatcher	Bookings, dispatch, tracking, fleet and drivers	#0f766e	t	2026-11-27 19:28:52.510542+00	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000003	10000000-0000-4000-8000-000000000001	accountant	Accountant	Expenses, invoices and financial analytics	#6366f1	t	2026-11-27 19:28:52.510542+00	2026-11-27 19:28:52.510542+00
70000000-0000-4000-8000-000000000004	10000000-0000-4000-8000-000000000001	viewer	Executive Viewer	Read-oriented dashboard and analytics access	#64748b	t	2026-11-27 19:28:52.510542+00	2026-11-27 19:28:52.510542+00
\.


--
-- Data for Name: shipment_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.shipment_events (id, shipment_id, event_type, title, description, latitude, longitude, location, occurred_at, metadata) FROM stdin;
\.


--
-- Data for Name: shipments; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.shipments (id, organization_id, shipment_number, consignment_number, client_id, driver_id, vehicle_id, origin_city, origin_address, destination_city, destination_address, cargo_description, cargo_weight_tons, freight_amount, status, progress, pickup_at, eta, delivered_at, notes, created_at, updated_at) FROM stdin;
50000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	ORD-2026-1041	CN-KHI-88412	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000001	40000000-0000-4000-8000-000000000001	Karachi	Port Qasim	Lahore	Sundar Industrial Estate	Textile export cargo	24.00	185000.00	in_transit	72	2026-11-27 07:01:15.587425+00	2026-11-28 01:21:15.587425+00	\N	Priority export consignment	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
50000000-0000-4000-8000-000000000002	10000000-0000-4000-8000-000000000001	ORD-2026-1042	CN-LHR-88413	20000000-0000-4000-8000-000000000002	30000000-0000-4000-8000-000000000002	40000000-0000-4000-8000-000000000002	Lahore	Kot Lakhpat	Islamabad	I-9 Sector	Retail distribution stock	11.00	78000.00	in_transit	84	2026-11-27 15:01:15.587425+00	2026-11-27 21:16:15.587425+00	\N	\N	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
50000000-0000-4000-8000-000000000003	10000000-0000-4000-8000-000000000001	ORD-2026-1043	CN-KHI-88414	20000000-0000-4000-8000-000000000003	\N	\N	Karachi	Bin Qasim	Faisalabad	Khurrianwala	Polymer raw material	28.00	172000.00	pending	0	\N	2026-11-28 19:01:15.587425+00	\N	Vehicle assignment required	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
06ceb360-17a8-4dd0-a951-ca30d1481b96	10000000-0000-4000-8000-000000000001	HIST-2026-001	CN-HIST-001	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	19.00	137000.00	delivered	100	2026-11-25 14:00:00+00	2026-11-26 04:00:00+00	2026-11-26 03:00:00+00	\N	2026-11-25 12:00:00+00	2026-11-27 19:28:52.510542+00
03f75ecc-51da-481e-bd32-0d9b5b70037f	10000000-0000-4000-8000-000000000001	HIST-2026-002	CN-HIST-002	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	20.00	154000.00	delivered	100	2026-11-24 14:00:00+00	2026-11-25 04:00:00+00	2026-11-25 03:00:00+00	\N	2026-11-24 12:00:00+00	2026-11-27 19:28:52.510542+00
a98ec11a-9f74-4419-bdbe-0683a54a9efa	10000000-0000-4000-8000-000000000001	HIST-2026-003	CN-HIST-003	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	21.00	171000.00	delivered	100	2026-11-23 14:00:00+00	2026-11-24 04:00:00+00	2026-11-24 03:00:00+00	\N	2026-11-23 12:00:00+00	2026-11-27 19:28:52.510542+00
6dbdbf12-c2c2-4f0d-addc-4eb56f9eb3c1	10000000-0000-4000-8000-000000000001	HIST-2026-004	CN-HIST-004	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	22.00	188000.00	delivered	100	2026-11-22 14:00:00+00	2026-11-23 04:00:00+00	2026-11-23 03:00:00+00	\N	2026-11-22 12:00:00+00	2026-11-27 19:28:52.510542+00
975cf1d6-415f-4d16-b84a-3af64123ed5a	10000000-0000-4000-8000-000000000001	HIST-2026-005	CN-HIST-005	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	23.00	205000.00	delivered	100	2026-11-21 14:00:00+00	2026-11-22 04:00:00+00	2026-11-22 03:00:00+00	\N	2026-11-21 12:00:00+00	2026-11-27 19:28:52.510542+00
37d624b3-700a-4198-8bae-87c3f567d930	10000000-0000-4000-8000-000000000001	HIST-2026-006	CN-HIST-006	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	24.00	222000.00	delivered	100	2026-11-20 14:00:00+00	2026-11-21 04:00:00+00	2026-11-21 03:00:00+00	\N	2026-11-20 12:00:00+00	2026-11-27 19:28:52.510542+00
7a7b3345-a36a-4bb2-a315-540a33c7332e	10000000-0000-4000-8000-000000000001	HIST-2026-007	CN-HIST-007	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	25.00	239000.00	delivered	100	2026-11-19 14:00:00+00	2026-11-20 04:00:00+00	2026-11-20 03:00:00+00	\N	2026-11-19 12:00:00+00	2026-11-27 19:28:52.510542+00
abe4e056-7574-4796-a9ab-1bed48dfdc57	10000000-0000-4000-8000-000000000001	HIST-2026-008	CN-HIST-008	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	18.00	256000.00	delivered	100	2026-11-18 14:00:00+00	2026-11-19 04:00:00+00	2026-11-19 03:00:00+00	\N	2026-11-18 12:00:00+00	2026-11-27 19:28:52.510542+00
193d15b8-416c-4199-80e9-0812206edf4b	10000000-0000-4000-8000-000000000001	HIST-2026-009	CN-HIST-009	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	19.00	120000.00	delivered	100	2026-11-17 14:00:00+00	2026-11-18 04:00:00+00	2026-11-18 03:00:00+00	\N	2026-11-17 12:00:00+00	2026-11-27 19:28:52.510542+00
184b881e-8f49-410a-afa5-8f6ae621d395	10000000-0000-4000-8000-000000000001	HIST-2026-010	CN-HIST-010	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	20.00	137000.00	delivered	100	2026-11-16 14:00:00+00	2026-11-17 04:00:00+00	2026-11-17 03:00:00+00	\N	2026-11-16 12:00:00+00	2026-11-27 19:28:52.510542+00
6e625b8b-9c55-462e-8b29-fa0f9a728bc4	10000000-0000-4000-8000-000000000001	HIST-2026-011	CN-HIST-011	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	21.00	154000.00	delivered	100	2026-11-15 14:00:00+00	2026-11-16 04:00:00+00	2026-11-16 03:00:00+00	\N	2026-11-15 12:00:00+00	2026-11-27 19:28:52.510542+00
b9a6d59f-27d7-426f-ab3e-86d3d1e0064a	10000000-0000-4000-8000-000000000001	HIST-2026-012	CN-HIST-012	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	22.00	171000.00	delivered	100	2026-11-14 14:00:00+00	2026-11-15 04:00:00+00	2026-11-15 03:00:00+00	\N	2026-11-14 12:00:00+00	2026-11-27 19:28:52.510542+00
d2cd2a49-88be-40d7-8414-491745b5afcb	10000000-0000-4000-8000-000000000001	HIST-2026-013	CN-HIST-013	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	23.00	188000.00	delivered	100	2026-11-13 14:00:00+00	2026-11-14 04:00:00+00	2026-11-14 03:00:00+00	\N	2026-11-13 12:00:00+00	2026-11-27 19:28:52.510542+00
7c006238-237a-46c5-980c-5e3f1158580c	10000000-0000-4000-8000-000000000001	HIST-2026-014	CN-HIST-014	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	24.00	205000.00	delivered	100	2026-11-12 14:00:00+00	2026-11-13 04:00:00+00	2026-11-13 03:00:00+00	\N	2026-11-12 12:00:00+00	2026-11-27 19:28:52.510542+00
62ee02a1-9036-4922-902b-13c93ac0cf64	10000000-0000-4000-8000-000000000001	HIST-2026-015	CN-HIST-015	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	25.00	222000.00	delivered	100	2026-11-11 14:00:00+00	2026-11-12 04:00:00+00	2026-11-12 03:00:00+00	\N	2026-11-11 12:00:00+00	2026-11-27 19:28:52.510542+00
af4b49f4-3de9-4278-9578-7177d2033d3c	10000000-0000-4000-8000-000000000001	HIST-2026-016	CN-HIST-016	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	18.00	239000.00	delivered	100	2026-11-10 14:00:00+00	2026-11-11 04:00:00+00	2026-11-11 03:00:00+00	\N	2026-11-10 12:00:00+00	2026-11-27 19:28:52.510542+00
2450aed4-eac2-4818-b440-203bd1264cdc	10000000-0000-4000-8000-000000000001	HIST-2026-017	CN-HIST-017	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	19.00	256000.00	delivered	100	2026-11-09 14:00:00+00	2026-11-10 04:00:00+00	2026-11-10 03:00:00+00	\N	2026-11-09 12:00:00+00	2026-11-27 19:28:52.510542+00
35a7d21a-f990-40d7-9171-984d949d560a	10000000-0000-4000-8000-000000000001	HIST-2026-018	CN-HIST-018	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	20.00	120000.00	delivered	100	2026-11-08 14:00:00+00	2026-11-09 04:00:00+00	2026-11-09 03:00:00+00	\N	2026-11-08 12:00:00+00	2026-11-27 19:28:52.510542+00
b94db5a3-36a4-4988-8885-ee09d26982fb	10000000-0000-4000-8000-000000000001	HIST-2026-019	CN-HIST-019	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	21.00	137000.00	delivered	100	2026-11-07 14:00:00+00	2026-11-08 04:00:00+00	2026-11-08 03:00:00+00	\N	2026-11-07 12:00:00+00	2026-11-27 19:28:52.510542+00
8bf44bd6-ba56-47a2-8cbe-3f13cdc3fb49	10000000-0000-4000-8000-000000000001	HIST-2026-020	CN-HIST-020	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	22.00	154000.00	delivered	100	2026-11-06 14:00:00+00	2026-11-07 04:00:00+00	2026-11-07 03:00:00+00	\N	2026-11-06 12:00:00+00	2026-11-27 19:28:52.510542+00
f486d5ba-172d-4f04-a82f-3c63249afd3b	10000000-0000-4000-8000-000000000001	HIST-2026-021	CN-HIST-021	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	23.00	171000.00	delivered	100	2026-11-05 14:00:00+00	2026-11-06 04:00:00+00	2026-11-06 03:00:00+00	\N	2026-11-05 12:00:00+00	2026-11-27 19:28:52.510542+00
aea44aaf-1723-466d-890d-92d63d7b17ba	10000000-0000-4000-8000-000000000001	HIST-2026-022	CN-HIST-022	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	24.00	188000.00	delivered	100	2026-11-04 14:00:00+00	2026-11-05 04:00:00+00	2026-11-05 03:00:00+00	\N	2026-11-04 12:00:00+00	2026-11-27 19:28:52.510542+00
335ab393-180b-43ed-bc8c-2ae9667bcd61	10000000-0000-4000-8000-000000000001	HIST-2026-023	CN-HIST-023	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	25.00	205000.00	delivered	100	2026-11-03 14:00:00+00	2026-11-04 04:00:00+00	2026-11-04 03:00:00+00	\N	2026-11-03 12:00:00+00	2026-11-27 19:28:52.510542+00
72e0f04e-6dda-4d67-b21c-0e46f2961b6a	10000000-0000-4000-8000-000000000001	HIST-2026-024	CN-HIST-024	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	18.00	222000.00	delivered	100	2026-11-02 14:00:00+00	2026-11-03 04:00:00+00	2026-11-03 03:00:00+00	\N	2026-11-02 12:00:00+00	2026-11-27 19:28:52.510542+00
e553db34-abf2-4f8f-b1d2-8d770f57c441	10000000-0000-4000-8000-000000000001	HIST-2026-025	CN-HIST-025	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	19.00	239000.00	delivered	100	2026-11-01 14:00:00+00	2026-11-02 04:00:00+00	2026-11-02 03:00:00+00	\N	2026-11-01 12:00:00+00	2026-11-27 19:28:52.510542+00
9a8758b8-8f32-48ea-aed0-b6edb58372d2	10000000-0000-4000-8000-000000000001	HIST-2026-026	CN-HIST-026	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	20.00	256000.00	delivered	100	2026-10-31 14:00:00+00	2026-11-01 04:00:00+00	2026-11-01 03:00:00+00	\N	2026-10-31 12:00:00+00	2026-11-27 19:28:52.510542+00
18bd78ee-9696-47c2-8372-6f69cf7ed770	10000000-0000-4000-8000-000000000001	HIST-2026-027	CN-HIST-027	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	21.00	120000.00	delivered	100	2026-10-30 14:00:00+00	2026-10-31 04:00:00+00	2026-10-31 03:00:00+00	\N	2026-10-30 12:00:00+00	2026-11-27 19:28:52.510542+00
ebb4116d-1350-4a49-954b-28d89d263c4f	10000000-0000-4000-8000-000000000001	HIST-2026-028	CN-HIST-028	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	22.00	137000.00	delivered	100	2026-10-29 14:00:00+00	2026-10-30 04:00:00+00	2026-10-30 03:00:00+00	\N	2026-10-29 12:00:00+00	2026-11-27 19:28:52.510542+00
0494b8e7-94cd-45ac-86c0-6e9bebe8c091	10000000-0000-4000-8000-000000000001	HIST-2026-029	CN-HIST-029	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	23.00	154000.00	delivered	100	2026-10-28 14:00:00+00	2026-10-29 04:00:00+00	2026-10-29 03:00:00+00	\N	2026-10-28 12:00:00+00	2026-11-27 19:28:52.510542+00
3be2f133-5dad-497d-b6d5-c94f548a4ae2	10000000-0000-4000-8000-000000000001	HIST-2026-030	CN-HIST-030	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	24.00	171000.00	delivered	100	2026-10-27 14:00:00+00	2026-10-28 04:00:00+00	2026-10-28 03:00:00+00	\N	2026-10-27 12:00:00+00	2026-11-27 19:28:52.510542+00
c6f36f8b-db92-41fa-9bf6-f3eccce65d8c	10000000-0000-4000-8000-000000000001	HIST-2026-031	CN-HIST-031	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	25.00	188000.00	delivered	100	2026-10-26 14:00:00+00	2026-10-27 04:00:00+00	2026-10-27 03:00:00+00	\N	2026-10-26 12:00:00+00	2026-11-27 19:28:52.510542+00
fb3d7f2b-a944-477a-b1ed-c8bb2c2a78b1	10000000-0000-4000-8000-000000000001	HIST-2026-032	CN-HIST-032	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	18.00	205000.00	delivered	100	2026-10-25 14:00:00+00	2026-10-26 04:00:00+00	2026-10-26 03:00:00+00	\N	2026-10-25 12:00:00+00	2026-11-27 19:28:52.510542+00
315152eb-11f0-42ca-9307-b339178b7027	10000000-0000-4000-8000-000000000001	HIST-2026-033	CN-HIST-033	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	19.00	222000.00	delivered	100	2026-10-24 14:00:00+00	2026-10-25 04:00:00+00	2026-10-25 03:00:00+00	\N	2026-10-24 12:00:00+00	2026-11-27 19:28:52.510542+00
5ebdc61e-6335-4be6-87f1-fef6e4d3800c	10000000-0000-4000-8000-000000000001	HIST-2026-034	CN-HIST-034	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	20.00	239000.00	delivered	100	2026-10-23 14:00:00+00	2026-10-24 04:00:00+00	2026-10-24 03:00:00+00	\N	2026-10-23 12:00:00+00	2026-11-27 19:28:52.510542+00
fee44265-62eb-422a-9778-041bdbbc1877	10000000-0000-4000-8000-000000000001	HIST-2026-035	CN-HIST-035	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	21.00	256000.00	delivered	100	2026-10-22 14:00:00+00	2026-10-23 04:00:00+00	2026-10-23 03:00:00+00	\N	2026-10-22 12:00:00+00	2026-11-27 19:28:52.510542+00
c297dfa2-a5c3-48f0-80b3-d1f295178382	10000000-0000-4000-8000-000000000001	HIST-2026-036	CN-HIST-036	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	22.00	120000.00	delivered	100	2026-10-21 14:00:00+00	2026-10-22 04:00:00+00	2026-10-22 03:00:00+00	\N	2026-10-21 12:00:00+00	2026-11-27 19:28:52.510542+00
c6d79c26-3204-412e-8ad6-3a80e13aec40	10000000-0000-4000-8000-000000000001	HIST-2026-037	CN-HIST-037	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	23.00	137000.00	delivered	100	2026-10-20 14:00:00+00	2026-10-21 04:00:00+00	2026-10-21 03:00:00+00	\N	2026-10-20 12:00:00+00	2026-11-27 19:28:52.510542+00
2b9e0c50-b3df-40d1-85f7-19d9e6b4c645	10000000-0000-4000-8000-000000000001	HIST-2026-038	CN-HIST-038	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	24.00	154000.00	delivered	100	2026-10-19 14:00:00+00	2026-10-20 04:00:00+00	2026-10-20 03:00:00+00	\N	2026-10-19 12:00:00+00	2026-11-27 19:28:52.510542+00
fd9d1eaa-09c0-472d-b194-f81ca01664f2	10000000-0000-4000-8000-000000000001	HIST-2026-039	CN-HIST-039	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	25.00	171000.00	delivered	100	2026-10-18 14:00:00+00	2026-10-19 04:00:00+00	2026-10-19 03:00:00+00	\N	2026-10-18 12:00:00+00	2026-11-27 19:28:52.510542+00
fe6bd608-99a9-4bbc-87b0-96c26c33de5d	10000000-0000-4000-8000-000000000001	HIST-2026-040	CN-HIST-040	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	18.00	188000.00	delivered	100	2026-10-17 14:00:00+00	2026-10-18 04:00:00+00	2026-10-18 03:00:00+00	\N	2026-10-17 12:00:00+00	2026-11-27 19:28:52.510542+00
c5750c19-c235-4e82-9589-babce5a193b7	10000000-0000-4000-8000-000000000001	HIST-2026-041	CN-HIST-041	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	19.00	205000.00	delivered	100	2026-10-16 14:00:00+00	2026-10-17 04:00:00+00	2026-10-17 03:00:00+00	\N	2026-10-16 12:00:00+00	2026-11-27 19:28:52.510542+00
a28ce98a-4f05-4803-8170-b861cb1cd378	10000000-0000-4000-8000-000000000001	HIST-2026-042	CN-HIST-042	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	20.00	222000.00	delivered	100	2026-10-15 14:00:00+00	2026-10-16 04:00:00+00	2026-10-16 03:00:00+00	\N	2026-10-15 12:00:00+00	2026-11-27 19:28:52.510542+00
2e3fe27d-f8fa-4375-b40f-6b5abc5de79f	10000000-0000-4000-8000-000000000001	HIST-2026-043	CN-HIST-043	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	21.00	239000.00	delivered	100	2026-10-14 14:00:00+00	2026-10-15 04:00:00+00	2026-10-15 03:00:00+00	\N	2026-10-14 12:00:00+00	2026-11-27 19:28:52.510542+00
abafe8d4-fd1b-49ee-892f-e53ffcca33df	10000000-0000-4000-8000-000000000001	HIST-2026-044	CN-HIST-044	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	22.00	256000.00	delivered	100	2026-10-13 14:00:00+00	2026-10-14 04:00:00+00	2026-10-14 03:00:00+00	\N	2026-10-13 12:00:00+00	2026-11-27 19:28:52.510542+00
7709454c-5e0d-4cff-9b15-fb37d41e93be	10000000-0000-4000-8000-000000000001	HIST-2026-045	CN-HIST-045	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	23.00	120000.00	delivered	100	2026-10-12 14:00:00+00	2026-10-13 04:00:00+00	2026-10-13 03:00:00+00	\N	2026-10-12 12:00:00+00	2026-11-27 19:28:52.510542+00
33e75c71-2aaa-4249-8c7f-b0f03d9dc56f	10000000-0000-4000-8000-000000000001	HIST-2026-046	CN-HIST-046	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	24.00	137000.00	delivered	100	2026-10-11 14:00:00+00	2026-10-12 04:00:00+00	2026-10-12 03:00:00+00	\N	2026-10-11 12:00:00+00	2026-11-27 19:28:52.510542+00
3d5d8716-8c7f-4419-89e1-3ffe4cdc964f	10000000-0000-4000-8000-000000000001	HIST-2026-047	CN-HIST-047	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	25.00	154000.00	delivered	100	2026-10-10 14:00:00+00	2026-10-11 04:00:00+00	2026-10-11 03:00:00+00	\N	2026-10-10 12:00:00+00	2026-11-27 19:28:52.510542+00
31555ab0-3f08-4c4a-9dbc-0a5c8ff64468	10000000-0000-4000-8000-000000000001	HIST-2026-048	CN-HIST-048	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	18.00	171000.00	delivered	100	2026-10-09 14:00:00+00	2026-10-10 04:00:00+00	2026-10-10 03:00:00+00	\N	2026-10-09 12:00:00+00	2026-11-27 19:28:52.510542+00
f135acb5-3aa5-4cf4-80b3-4a4986efa1f7	10000000-0000-4000-8000-000000000001	HIST-2026-049	CN-HIST-049	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	19.00	188000.00	delivered	100	2026-10-08 14:00:00+00	2026-10-09 04:00:00+00	2026-10-09 03:00:00+00	\N	2026-10-08 12:00:00+00	2026-11-27 19:28:52.510542+00
3a871e69-9e82-4de6-9827-41ea157991d2	10000000-0000-4000-8000-000000000001	HIST-2026-050	CN-HIST-050	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	20.00	205000.00	delivered	100	2026-10-07 14:00:00+00	2026-10-08 04:00:00+00	2026-10-08 03:00:00+00	\N	2026-10-07 12:00:00+00	2026-11-27 19:28:52.510542+00
6b4436de-cc01-42ad-82ba-9aa61ca94c76	10000000-0000-4000-8000-000000000001	HIST-2026-051	CN-HIST-051	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	21.00	222000.00	delivered	100	2026-10-06 14:00:00+00	2026-10-07 04:00:00+00	2026-10-07 03:00:00+00	\N	2026-10-06 12:00:00+00	2026-11-27 19:28:52.510542+00
0c6fa13d-4221-42f3-bc15-6f03044f5e7a	10000000-0000-4000-8000-000000000001	HIST-2026-052	CN-HIST-052	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	22.00	239000.00	delivered	100	2026-10-05 14:00:00+00	2026-10-06 04:00:00+00	2026-10-06 03:00:00+00	\N	2026-10-05 12:00:00+00	2026-11-27 19:28:52.510542+00
a8eb0e16-7727-4af6-b133-b0a7eb393ebf	10000000-0000-4000-8000-000000000001	HIST-2026-053	CN-HIST-053	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	23.00	256000.00	delivered	100	2026-10-04 14:00:00+00	2026-10-05 04:00:00+00	2026-10-05 03:00:00+00	\N	2026-10-04 12:00:00+00	2026-11-27 19:28:52.510542+00
c15f076d-ebb9-4fff-942b-73bf61449d5f	10000000-0000-4000-8000-000000000001	HIST-2026-054	CN-HIST-054	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	24.00	120000.00	delivered	100	2026-10-03 14:00:00+00	2026-10-04 04:00:00+00	2026-10-04 03:00:00+00	\N	2026-10-03 12:00:00+00	2026-11-27 19:28:52.510542+00
273fda31-e89d-4c7a-8265-325548f882cd	10000000-0000-4000-8000-000000000001	HIST-2026-055	CN-HIST-055	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	25.00	137000.00	delivered	100	2026-10-02 14:00:00+00	2026-10-03 04:00:00+00	2026-10-03 03:00:00+00	\N	2026-10-02 12:00:00+00	2026-11-27 19:28:52.510542+00
f4dd6eec-6f74-4e88-a0e0-9bc4cf59ce5d	10000000-0000-4000-8000-000000000001	HIST-2026-056	CN-HIST-056	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	18.00	154000.00	delivered	100	2026-10-01 14:00:00+00	2026-10-02 04:00:00+00	2026-10-02 03:00:00+00	\N	2026-10-01 12:00:00+00	2026-11-27 19:28:52.510542+00
242a560d-754b-4b81-b643-1757ef0774d8	10000000-0000-4000-8000-000000000001	HIST-2026-057	CN-HIST-057	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	19.00	171000.00	delivered	100	2026-09-30 14:00:00+00	2026-10-01 04:00:00+00	2026-10-01 03:00:00+00	\N	2026-09-30 12:00:00+00	2026-11-27 19:28:52.510542+00
f93704bb-2e49-4348-bdfc-d13173ff8081	10000000-0000-4000-8000-000000000001	HIST-2026-058	CN-HIST-058	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	20.00	188000.00	delivered	100	2026-09-29 14:00:00+00	2026-09-30 04:00:00+00	2026-09-30 03:00:00+00	\N	2026-09-29 12:00:00+00	2026-11-27 19:28:52.510542+00
ffa34310-47c9-4fb2-99c1-b568df332c68	10000000-0000-4000-8000-000000000001	HIST-2026-059	CN-HIST-059	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	21.00	205000.00	delivered	100	2026-09-28 14:00:00+00	2026-09-29 04:00:00+00	2026-09-29 03:00:00+00	\N	2026-09-28 12:00:00+00	2026-11-27 19:28:52.510542+00
eb15742f-2125-4ae4-82fc-e18cfdd84df1	10000000-0000-4000-8000-000000000001	HIST-2026-060	CN-HIST-060	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	22.00	222000.00	delivered	100	2026-09-27 14:00:00+00	2026-09-28 04:00:00+00	2026-09-28 03:00:00+00	\N	2026-09-27 12:00:00+00	2026-11-27 19:28:52.510542+00
92744b2e-29a0-4638-8aa7-39e27007fe02	10000000-0000-4000-8000-000000000001	HIST-2026-061	CN-HIST-061	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	23.00	239000.00	delivered	100	2026-09-26 14:00:00+00	2026-09-27 04:00:00+00	2026-09-27 03:00:00+00	\N	2026-09-26 12:00:00+00	2026-11-27 19:28:52.510542+00
5736485b-dfc5-40d9-9f6c-5d815e7506cd	10000000-0000-4000-8000-000000000001	HIST-2026-062	CN-HIST-062	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	24.00	256000.00	delivered	100	2026-09-25 14:00:00+00	2026-09-26 04:00:00+00	2026-09-26 03:00:00+00	\N	2026-09-25 12:00:00+00	2026-11-27 19:28:52.510542+00
4322a2e9-ed31-4e49-81fe-2b91414e4b81	10000000-0000-4000-8000-000000000001	HIST-2026-063	CN-HIST-063	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	25.00	120000.00	delivered	100	2026-09-24 14:00:00+00	2026-09-25 04:00:00+00	2026-09-25 03:00:00+00	\N	2026-09-24 12:00:00+00	2026-11-27 19:28:52.510542+00
ac938616-f171-4394-8577-fa651853b79d	10000000-0000-4000-8000-000000000001	HIST-2026-064	CN-HIST-064	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	18.00	137000.00	delivered	100	2026-09-23 14:00:00+00	2026-09-24 04:00:00+00	2026-09-24 03:00:00+00	\N	2026-09-23 12:00:00+00	2026-11-27 19:28:52.510542+00
637b2909-7297-41df-aa1d-49946a06e166	10000000-0000-4000-8000-000000000001	HIST-2026-065	CN-HIST-065	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	19.00	154000.00	delivered	100	2026-09-22 14:00:00+00	2026-09-23 04:00:00+00	2026-09-23 03:00:00+00	\N	2026-09-22 12:00:00+00	2026-11-27 19:28:52.510542+00
c44cc124-1873-49b4-9c90-916e18f6b289	10000000-0000-4000-8000-000000000001	HIST-2026-066	CN-HIST-066	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	20.00	171000.00	delivered	100	2026-09-21 14:00:00+00	2026-09-22 04:00:00+00	2026-09-22 03:00:00+00	\N	2026-09-21 12:00:00+00	2026-11-27 19:28:52.510542+00
389a6107-731b-441e-a24e-fe7de787adad	10000000-0000-4000-8000-000000000001	HIST-2026-067	CN-HIST-067	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	21.00	188000.00	delivered	100	2026-09-20 14:00:00+00	2026-09-21 04:00:00+00	2026-09-21 03:00:00+00	\N	2026-09-20 12:00:00+00	2026-11-27 19:28:52.510542+00
d83cceaf-7e28-4ee4-be33-3d3f9807b007	10000000-0000-4000-8000-000000000001	HIST-2026-068	CN-HIST-068	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	22.00	205000.00	delivered	100	2026-09-19 14:00:00+00	2026-09-20 04:00:00+00	2026-09-20 03:00:00+00	\N	2026-09-19 12:00:00+00	2026-11-27 19:28:52.510542+00
9e55cd20-a33f-4c79-a17b-9197d548a1ea	10000000-0000-4000-8000-000000000001	HIST-2026-069	CN-HIST-069	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	23.00	222000.00	delivered	100	2026-09-18 14:00:00+00	2026-09-19 04:00:00+00	2026-09-19 03:00:00+00	\N	2026-09-18 12:00:00+00	2026-11-27 19:28:52.510542+00
979937a9-1295-4de8-879b-ea6dea48b04c	10000000-0000-4000-8000-000000000001	HIST-2026-070	CN-HIST-070	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	24.00	239000.00	delivered	100	2026-09-17 14:00:00+00	2026-09-18 04:00:00+00	2026-09-18 03:00:00+00	\N	2026-09-17 12:00:00+00	2026-11-27 19:28:52.510542+00
47d18925-bb3c-44e5-80b0-e6f6157f7b40	10000000-0000-4000-8000-000000000001	HIST-2026-071	CN-HIST-071	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	25.00	256000.00	delivered	100	2026-09-16 14:00:00+00	2026-09-17 04:00:00+00	2026-09-17 03:00:00+00	\N	2026-09-16 12:00:00+00	2026-11-27 19:28:52.510542+00
d05ff96d-dd61-44dd-ad52-5feac666e7f8	10000000-0000-4000-8000-000000000001	HIST-2026-072	CN-HIST-072	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	18.00	120000.00	delivered	100	2026-09-15 14:00:00+00	2026-09-16 04:00:00+00	2026-09-16 03:00:00+00	\N	2026-09-15 12:00:00+00	2026-11-27 19:28:52.510542+00
3b3cf6ab-483b-4bd2-b676-be6faa528b67	10000000-0000-4000-8000-000000000001	HIST-2026-073	CN-HIST-073	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	19.00	137000.00	delivered	100	2026-09-14 14:00:00+00	2026-09-15 04:00:00+00	2026-09-15 03:00:00+00	\N	2026-09-14 12:00:00+00	2026-11-27 19:28:52.510542+00
c2c2e2c0-c484-4f9e-bbcf-b7a669475c6d	10000000-0000-4000-8000-000000000001	HIST-2026-074	CN-HIST-074	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	20.00	154000.00	delivered	100	2026-09-13 14:00:00+00	2026-09-14 04:00:00+00	2026-09-14 03:00:00+00	\N	2026-09-13 12:00:00+00	2026-11-27 19:28:52.510542+00
c85a48e4-2b85-476a-bf52-56a5f526d3b0	10000000-0000-4000-8000-000000000001	HIST-2026-075	CN-HIST-075	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	21.00	171000.00	delivered	100	2026-09-12 14:00:00+00	2026-09-13 04:00:00+00	2026-09-13 03:00:00+00	\N	2026-09-12 12:00:00+00	2026-11-27 19:28:52.510542+00
a92bb477-d956-4f9b-8f02-d9107eda1e94	10000000-0000-4000-8000-000000000001	HIST-2026-076	CN-HIST-076	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	22.00	188000.00	delivered	100	2026-09-11 14:00:00+00	2026-09-12 04:00:00+00	2026-09-12 03:00:00+00	\N	2026-09-11 12:00:00+00	2026-11-27 19:28:52.510542+00
904e6058-528f-4de9-980f-a19f3fb92fde	10000000-0000-4000-8000-000000000001	HIST-2026-077	CN-HIST-077	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	23.00	205000.00	delivered	100	2026-09-10 14:00:00+00	2026-09-11 04:00:00+00	2026-09-11 03:00:00+00	\N	2026-09-10 12:00:00+00	2026-11-27 19:28:52.510542+00
60327ddf-c875-4631-9caf-482b1b5c74f9	10000000-0000-4000-8000-000000000001	HIST-2026-078	CN-HIST-078	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	24.00	222000.00	delivered	100	2026-09-09 14:00:00+00	2026-09-10 04:00:00+00	2026-09-10 03:00:00+00	\N	2026-09-09 12:00:00+00	2026-11-27 19:28:52.510542+00
841a03cb-623f-49c5-b74e-18b36e8eb613	10000000-0000-4000-8000-000000000001	HIST-2026-079	CN-HIST-079	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	25.00	239000.00	delivered	100	2026-09-08 14:00:00+00	2026-09-09 04:00:00+00	2026-09-09 03:00:00+00	\N	2026-09-08 12:00:00+00	2026-11-27 19:28:52.510542+00
25aa7052-a88d-4548-9aee-cbfd8e7bbc58	10000000-0000-4000-8000-000000000001	HIST-2026-080	CN-HIST-080	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	18.00	256000.00	delivered	100	2026-09-07 14:00:00+00	2026-09-08 04:00:00+00	2026-09-08 03:00:00+00	\N	2026-09-07 12:00:00+00	2026-11-27 19:28:52.510542+00
5f89d1b0-1734-4562-b1ce-3e72b95ea42f	10000000-0000-4000-8000-000000000001	HIST-2026-081	CN-HIST-081	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	19.00	120000.00	delivered	100	2026-09-06 14:00:00+00	2026-09-07 04:00:00+00	2026-09-07 03:00:00+00	\N	2026-09-06 12:00:00+00	2026-11-27 19:28:52.510542+00
3ced6e2f-f79e-4035-9342-2dbdc25c68b9	10000000-0000-4000-8000-000000000001	HIST-2026-082	CN-HIST-082	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	20.00	137000.00	delivered	100	2026-09-05 14:00:00+00	2026-09-06 04:00:00+00	2026-09-06 03:00:00+00	\N	2026-09-05 12:00:00+00	2026-11-27 19:28:52.510542+00
a77541c7-42fc-4583-86a3-e8b5cc46f890	10000000-0000-4000-8000-000000000001	HIST-2026-083	CN-HIST-083	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	21.00	154000.00	delivered	100	2026-09-04 14:00:00+00	2026-09-05 04:00:00+00	2026-09-05 03:00:00+00	\N	2026-09-04 12:00:00+00	2026-11-27 19:28:52.510542+00
32026c59-15be-4c36-a694-d5a44af27749	10000000-0000-4000-8000-000000000001	HIST-2026-084	CN-HIST-084	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	22.00	171000.00	delivered	100	2026-09-03 14:00:00+00	2026-09-04 04:00:00+00	2026-09-04 03:00:00+00	\N	2026-09-03 12:00:00+00	2026-11-27 19:28:52.510542+00
5f0c62ca-4ba4-4b3a-8835-5401db20c21f	10000000-0000-4000-8000-000000000001	HIST-2026-085	CN-HIST-085	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	23.00	188000.00	delivered	100	2026-09-02 14:00:00+00	2026-09-03 04:00:00+00	2026-09-03 03:00:00+00	\N	2026-09-02 12:00:00+00	2026-11-27 19:28:52.510542+00
7ba8f691-1b80-4b56-854c-e5d865aa3254	10000000-0000-4000-8000-000000000001	HIST-2026-086	CN-HIST-086	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	24.00	205000.00	delivered	100	2026-09-01 14:00:00+00	2026-09-02 04:00:00+00	2026-09-02 03:00:00+00	\N	2026-09-01 12:00:00+00	2026-11-27 19:28:52.510542+00
a13cb074-7e41-4e57-b961-a4ba40c6d619	10000000-0000-4000-8000-000000000001	HIST-2026-087	CN-HIST-087	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Karachi	\N	Lahore	\N	Historical delivered freight	25.00	222000.00	delivered	100	2026-08-31 14:00:00+00	2026-09-01 04:00:00+00	2026-09-01 03:00:00+00	\N	2026-08-31 12:00:00+00	2026-11-27 19:28:52.510542+00
b6ba5d76-f0b0-45f6-9949-4f4db859bc1f	10000000-0000-4000-8000-000000000001	HIST-2026-088	CN-HIST-088	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Lahore	\N	Islamabad	\N	Historical delivered freight	18.00	239000.00	delivered	100	2026-08-30 14:00:00+00	2026-08-31 04:00:00+00	2026-08-31 03:00:00+00	\N	2026-08-30 12:00:00+00	2026-11-27 19:28:52.510542+00
2a302ec6-c12a-4e38-bf48-96ca101ad225	10000000-0000-4000-8000-000000000001	HIST-2026-089	CN-HIST-089	20000000-0000-4000-8000-000000000001	30000000-0000-4000-8000-000000000003	40000000-0000-4000-8000-000000000003	Faisalabad	\N	Karachi	\N	Historical delivered freight	19.00	256000.00	delivered	100	2026-08-29 14:00:00+00	2026-08-30 04:00:00+00	2026-08-30 03:00:00+00	\N	2026-08-29 12:00:00+00	2026-11-27 19:28:52.510542+00
\.


--
-- Data for Name: trip_expenses; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.trip_expenses (id, organization_id, shipment_id, vehicle_id, category, vendor, amount, incurred_at, receipt_url, notes, created_at, expense_number, status, liters, receipt_number) FROM stdin;
88311596-1fdb-413f-9ae7-29bac5707358	10000000-0000-4000-8000-000000000001	50000000-0000-4000-8000-000000000001	40000000-0000-4000-8000-000000000001	fuel	PSO Fleet Card	38400.00	2026-11-27 13:01:15.587425+00	\N	\N	2026-11-27 19:01:15.587425+00	EXP-88311596	paid	\N	\N
18270ffb-b310-42c2-9190-2847ad986b14	10000000-0000-4000-8000-000000000001	50000000-0000-4000-8000-000000000001	40000000-0000-4000-8000-000000000001	toll	M-Tag Motorway	6250.00	2026-11-27 15:01:15.587425+00	\N	\N	2026-11-27 19:01:15.587425+00	EXP-18270FFB	paid	\N	\N
8dea198c-b018-4337-8990-688f77031db4	10000000-0000-4000-8000-000000000001	50000000-0000-4000-8000-000000000002	40000000-0000-4000-8000-000000000002	fuel	Shell Pakistan	24300.00	2026-11-27 17:01:15.587425+00	\N	\N	2026-11-27 19:01:15.587425+00	EXP-8DEA198C	paid	\N	\N
e4addad9-1762-4420-aad1-253097951f2f	10000000-0000-4000-8000-000000000001	50000000-0000-4000-8000-000000000001	40000000-0000-4000-8000-000000000001	fuel	PSO Fleet Card	38400.00	2026-11-27 13:12:44.545611+00	\N	\N	2026-11-27 19:12:44.545611+00	EXP-2026-001	paid	270.00	PSO-88412
f7382cab-49df-46e6-a139-fe3c00d7fe28	10000000-0000-4000-8000-000000000001	50000000-0000-4000-8000-000000000001	40000000-0000-4000-8000-000000000001	toll	M-Tag Motorway	6250.00	2026-11-27 15:12:44.545611+00	\N	\N	2026-11-27 19:12:44.545611+00	EXP-2026-002	paid	\N	MT-99142
00710ce7-7699-40e1-bdfa-5c994067b76d	10000000-0000-4000-8000-000000000001	50000000-0000-4000-8000-000000000002	40000000-0000-4000-8000-000000000002	fuel	Shell Pakistan	24300.00	2026-11-27 17:12:44.545611+00	\N	\N	2026-11-27 19:12:44.545611+00	EXP-2026-003	paid	171.00	SHP-55109
e723ef0c-8159-412f-84f1-5118513a09fe	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000001	fuel	PSO Fleet Card	91400.00	2026-10-27 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H01	paid	648.00	PSO-H01
e8208cc5-0c93-4258-a93c-07140534c033	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000002	maintenance	Prime Workshop	38800.00	2026-10-23 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H02	paid	\N	PW-H02
b68984a1-965b-463f-b2d8-75a059878197	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000003	fuel	Shell Pakistan	85600.00	2026-09-27 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H03	paid	610.00	SHP-H03
de7f5931-e112-41db-8680-dd4f5abd10d8	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000001	toll	M-Tag Motorway	21900.00	2026-09-20 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H04	paid	\N	MT-H04
f5385fd3-4ab1-493a-b90f-afcc4a01c992	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000002	fuel	Total Parco	79300.00	2026-08-27 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H05	paid	566.00	TP-H05
46191320-97e0-4dbf-b3fb-44a3fe475255	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000004	maintenance	Karachi Fleet Care	46750.00	2026-07-27 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H06	paid	\N	KFC-H06
20ba2bc3-c32f-4604-8f6d-7c46a2ef2364	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000003	insurance	EFU General	122000.00	2026-06-27 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H07	paid	\N	EFU-H07
30e6b019-7c8e-4190-ba92-3ea24eb7e89d	10000000-0000-4000-8000-000000000001	\N	40000000-0000-4000-8000-000000000001	fuel	PSO Fleet Card	73200.00	2026-05-27 19:13:24.031448+00	\N	\N	2026-11-27 19:13:24.031448+00	EXP-2026-H08	paid	521.00	PSO-H08
\.


--
-- Data for Name: user_roles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.user_roles (user_id, role_id, created_at) FROM stdin;
80000000-0000-4000-8000-000000000001	70000000-0000-4000-8000-000000000001	2026-11-27 19:28:52.510542+00
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.users (id, organization_id, name, email, phone, job_title, password_hash, status, force_password_change, last_login_at, created_at, updated_at) FROM stdin;
80000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	Muhammad Naveed	admin@fleetpulse.local	+92 300 0000000	Operations Admin	$2a$12$rxzHQWLGDfq5Lw.N4.ZCIO7BGyBbVTLS1rGAbMjrbl3tObJ4MF.uC	active	t	2026-11-27 19:45:04.893316+00	2026-11-27 19:28:52.510542+00	2026-11-27 19:45:04.893316+00
\.


--
-- Data for Name: vehicles; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.vehicles (id, organization_id, registration_number, make, model, vehicle_type, capacity_tons, status, odometer_km, fuel_level, latitude, longitude, current_location, next_service_on, insurance_expires_on, fitness_expires_on, created_at, updated_at) FROM stdin;
40000000-0000-4000-8000-000000000001	10000000-0000-4000-8000-000000000001	TLA-892	Hino	500	40ft Container	28.00	on_route	184420	64.00	30.1575000	71.5249000	Multan Bypass	2026-12-12	2027-06-30	2027-03-15	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
40000000-0000-4000-8000-000000000002	10000000-0000-4000-8000-000000000001	LES-4419	Isuzu	F-Series	20ft Container	16.00	on_route	96115	51.00	32.7753000	72.7068000	Kallar Kahar (M-2)	2026-12-28	2027-08-15	2027-05-10	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
40000000-0000-4000-8000-000000000003	10000000-0000-4000-8000-000000000001	KHI-9921	Daewoo	Novus	40ft Flatbed	30.00	available	128036	95.00	31.4504000	73.1350000	Faisalabad Yard	2026-12-05	2027-03-21	2027-02-04	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
40000000-0000-4000-8000-000000000004	10000000-0000-4000-8000-000000000001	KHI-5572	Master	Foton	Reefer	22.00	maintenance	215804	26.00	24.8607000	67.0011000	Karachi Workshop	2026-11-27	2027-04-08	2026-12-22	2026-11-27 19:01:15.587425+00	2026-11-27 19:01:15.587425+00
\.


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: clients clients_organization_id_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_organization_id_code_key UNIQUE (organization_id, code);


--
-- Name: clients clients_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_pkey PRIMARY KEY (id);


--
-- Name: drivers drivers_organization_id_employee_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_organization_id_employee_code_key UNIQUE (organization_id, employee_code);


--
-- Name: drivers drivers_organization_id_license_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_organization_id_license_number_key UNIQUE (organization_id, license_number);


--
-- Name: drivers drivers_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_organization_id_invoice_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_organization_id_invoice_number_key UNIQUE (organization_id, invoice_number);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_shipment_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_shipment_id_key UNIQUE (shipment_id);


--
-- Name: maintenance_work_orders maintenance_work_orders_organization_id_work_order_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT maintenance_work_orders_organization_id_work_order_number_key UNIQUE (organization_id, work_order_number);


--
-- Name: maintenance_work_orders maintenance_work_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT maintenance_work_orders_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_slug_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_slug_key UNIQUE (slug);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_organization_id_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_organization_id_code_key UNIQUE (organization_id, code);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: shipment_events shipment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT shipment_events_pkey PRIMARY KEY (id);


--
-- Name: shipments shipments_organization_id_consignment_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_organization_id_consignment_number_key UNIQUE (organization_id, consignment_number);


--
-- Name: shipments shipments_organization_id_shipment_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_organization_id_shipment_number_key UNIQUE (organization_id, shipment_number);


--
-- Name: shipments shipments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (id);


--
-- Name: trip_expenses trip_expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_expenses
    ADD CONSTRAINT trip_expenses_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (user_id, role_id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_organization_id_registration_number_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_organization_id_registration_number_key UNIQUE (organization_id, registration_number);


--
-- Name: vehicles vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);


--
-- Name: idx_audit_org_created; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_audit_org_created ON public.audit_logs USING btree (organization_id, created_at DESC);


--
-- Name: idx_drivers_org_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_drivers_org_status ON public.drivers USING btree (organization_id, status);


--
-- Name: idx_events_shipment_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_events_shipment_time ON public.shipment_events USING btree (shipment_id, occurred_at DESC);


--
-- Name: idx_expenses_org_category_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_expenses_org_category_status ON public.trip_expenses USING btree (organization_id, category, status);


--
-- Name: idx_expenses_org_date; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_expenses_org_date ON public.trip_expenses USING btree (organization_id, incurred_at DESC);


--
-- Name: idx_expenses_org_number; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_expenses_org_number ON public.trip_expenses USING btree (organization_id, expense_number);


--
-- Name: idx_invoices_org_status_due; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_invoices_org_status_due ON public.invoices USING btree (organization_id, status, due_on);


--
-- Name: idx_sessions_user_expiry; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sessions_user_expiry ON public.auth_sessions USING btree (user_id, expires_at);


--
-- Name: idx_shipments_eta; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_shipments_eta ON public.shipments USING btree (eta) WHERE (status <> ALL (ARRAY['delivered'::public.shipment_status, 'cancelled'::public.shipment_status]));


--
-- Name: idx_shipments_org_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_shipments_org_status ON public.shipments USING btree (organization_id, status);


--
-- Name: idx_users_org_email; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_users_org_email ON public.users USING btree (organization_id, lower(email));


--
-- Name: idx_vehicles_org_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_vehicles_org_status ON public.vehicles USING btree (organization_id, status);


--
-- Name: clients trg_clients_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_clients_updated_at BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: drivers trg_drivers_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_drivers_updated_at BEFORE UPDATE ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: invoices trg_invoices_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: maintenance_work_orders trg_maintenance_work_orders_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_maintenance_work_orders_updated_at BEFORE UPDATE ON public.maintenance_work_orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: organizations trg_organizations_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: roles trg_roles_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: shipments trg_shipments_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_shipments_updated_at BEFORE UPDATE ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: users trg_users_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: vehicles trg_vehicles_updated_at; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER trg_vehicles_updated_at BEFORE UPDATE ON public.vehicles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: audit_logs audit_logs_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: auth_sessions auth_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: clients clients_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: drivers drivers_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: invoices invoices_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: invoices invoices_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: invoices invoices_shipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES public.shipments(id);


--
-- Name: maintenance_work_orders maintenance_work_orders_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT maintenance_work_orders_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: maintenance_work_orders maintenance_work_orders_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT maintenance_work_orders_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id);


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: roles roles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: shipment_events shipment_events_shipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT shipment_events_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES public.shipments(id) ON DELETE CASCADE;


--
-- Name: shipments shipments_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: shipments shipments_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: shipments shipments_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: shipments shipments_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id);


--
-- Name: trip_expenses trip_expenses_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_expenses
    ADD CONSTRAINT trip_expenses_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: trip_expenses trip_expenses_shipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_expenses
    ADD CONSTRAINT trip_expenses_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES public.shipments(id) ON DELETE SET NULL;


--
-- Name: trip_expenses trip_expenses_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.trip_expenses
    ADD CONSTRAINT trip_expenses_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE SET NULL;


--
-- Name: user_roles user_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: users users_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: vehicles vehicles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 8AHm0x1nQBMadhQwUzTzwXC89ijrPXyFxiQDVrcmJz3twsEYQnE4SMSlKZgvmJq

