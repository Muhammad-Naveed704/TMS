# FleetPulse Transport Management System

Enterprise transport control tower and CRM built with Next.js App Router, React, TypeScript, PostgreSQL, Tailwind CSS, Radix UI, Motion and Recharts.

---

## Developer Setup Guide (Run Locally)

The Android and iOS owner companion is in [mobile](mobile/README.md).

### Workshop operations

Open **Maintenance → Workshop operations** for job cards, Maintenance Repair & Expense Requests (MRER), and the preventive service queue.

- **Existing databases:** run `npm run tms:migrate` with the intended `.env.local`. It applies the Workshop migration and future numbered migrations without running the demo seed. New databases get the base schema through `npm run db:setup`.
- **Access:** assign **Manage maintenance** to workshop staff. Assign **Review workshop MRERs** to reviewers who also have maintenance access. Existing system Super Admin roles receive the new review permission when it is introduced. A reviewer cannot decide a request they submitted.
- **Workflow:** plan a job, start it, submit requests for parts/labor/services, and close it with a work summary and actual cost. Pending requests must be decided or withdrawn first. Actual cost is capped by approved MRERs. A positive final cost creates one linked **pending** maintenance expense for Finance.
- **Preventive service:** the queue shows overdue vehicles and those due within 30 days. Each vehicle can have one open preventive job. When completing it, set the next service date to update the vehicle record.

The workshop is a module within the existing Next.js application. The workspace uses shared types and UI components, the API validates commands and checks organization access, and the server service owns workflow transitions. PostgreSQL transactions commit the job, finance entry, service date change and audit events together. Existing Maintenance work orders remain on their current screen. Use one workflow per repair to avoid recording it twice.

Follow these steps to run the project on a new machine:

### 1. Prerequisites
- **Node.js** `v20+` (and `npm`)
- **Docker Desktop** (for PostgreSQL) or a local/hosted PostgreSQL `15+` instance

### 2. Clone & Install Dependencies
```bash
git clone <your-github-repo-url>
cd transport-management-system
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
# Windows (PowerShell)
Copy-Item .env.example .env.local

# macOS / Linux
cp .env.example .env.local
```
Default `.env.local` values match `docker-compose.yml`:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/fleetpulse"
NEXT_PUBLIC_ORGANIZATION_ID="10000000-0000-4000-8000-000000000001"
```

### 4. Start PostgreSQL via Docker
```bash
docker compose up -d
```
Wait a few seconds for PostgreSQL to become ready on port `5432`.

### 5. Initialize Database Schema & Seed Data
Run the built-in setup script (creates all tables from `database/schema.sql` and inserts starter data from `database/seed.sql`):
```bash
npm run db:setup
npm run tms:migrate
```

### 6. Start the Development Server
```bash
npm run dev
```
Open `http://localhost:3000` (or the port printed in terminal, e.g. `3002`).

### Tracking map and road routing

For real multi-brand GPS devices, Traccar setup and onboarding are documented in [GPS tracking](docs/gps-tracking.md). Apply `npm run tms:migrate`, configure the three server-only Traccar variables, and run `npm run gps:sync` as a separate process.

The tracking map displays the coordinates stored for each vehicle. Registered trackers update those coordinates through the Traccar WebSocket worker; vehicles without a tracker can still display manually stored coordinates.

For planned road lines and estimated travel distance and duration, point the app at an OSRM instance with Pakistan road data. Add these server-only variables to `.env.local` and restart the dev server:

```env
OSRM_BASE_URL=http://localhost:5000
OSRM_PROFILE=driving
```

Use an OSRM profile built for your fleet's vehicle restrictions when needed. The routing request contains only approximate pickup/drop coordinates and uses the stop order shown by the workspace's route logic (pickups, then drops). Without an available router, the map still shows vehicles and stop pins.

---

## Sharing Your Exact Live Docker Database Data (Optional)

`npm run db:setup` creates all tables and default demo data automatically.  
If you have added **new users, shipments, clients, vehicles, or expenses** in your local Docker PostgreSQL and want the other developer to have **your exact current data**:

### Export from your Docker container:
1. Find your running Postgres container name:
   ```bash
   docker ps
   ```
2. Dump the database into `database/backup.sql`:
   ```bash
   docker exec -t <your-container-name> pg_dump -U postgres -d fleetpulse --clean --if-exists > database/backup.sql
   ```
   *(You can commit `database/backup.sql` to GitHub or send it directly to the other developer if it contains private data.)*

### Import on the other developer's machine:
After running `docker compose up -d`, restore `database/backup.sql`:
```bash
# PowerShell
Get-Content database/backup.sql | docker exec -i fleetpulse-postgres psql -U postgres -d fleetpulse

# macOS / Linux / Git Bash
docker exec -i fleetpulse-postgres psql -U postgres -d fleetpulse < database/backup.sql
```

Then bring the restored database up to the latest schema (safe to run any number of times; adds newer tables such as `loads`):
```bash
# PowerShell
Get-Content database/schema.sql | docker exec -i fleetpulse-postgres psql -U postgres -d fleetpulse

# macOS / Linux / Git Bash
docker exec -i fleetpulse-postgres psql -U postgres -d fleetpulse < database/schema.sql
```

---

## Default Login Credentials

- **Email:** `admin@fleetpulse.local`
- **Password:** `Admin@123`

User accounts, roles, module permissions, and audit logs can be managed from **Settings → Team & roles / Security**.

### Email (password reset) and security settings
Add these to `.env.local` locally and to the Vercel project's environment variables in production:

| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` | API key from [resend.com](https://resend.com) used to send password-reset emails. Without it (local dev) the reset link is printed in the server console. **Required in production.** |
| `MAIL_FROM` | Sender, e.g. `FleetPulse <no-reply@yourdomain.com>` (the domain must be verified in Resend). |
| `APP_URL` | Public base URL used in emailed links, e.g. `https://app.yourdomain.com`. |
| `DATABASE_CA_CERT` | *(optional)* PEM text of the database's root CA (Supabase: Project Settings → Database → SSL certificate). Used to **verify** the TLS connection. If not set, the app reads `cert/prod-ca-2021.crt`. Without either, TLS is used but the server is not verified. |

Built-in protections: 5 failed sign-ins per email (20 per IP) in 15 minutes triggers a temporary block; reset links are single-use and expire in 30 minutes; sessions end after 24 hours of inactivity (7 days max); passwords need 10+ characters with upper, lower and a number.

### Platform (application owner) console
Open `http://localhost:3000/platform` — separate from company users.

- **Email:** `owner@fleetpulse.local`
- **Password:** `Owner@12345` (change it under *My account* after the first sign-in)

From here you create companies (each gets its own starter roles and a Level 0 Super Admin with a one-time password), suspend / reactivate companies, reset company admin passwords, manage the platform team and review the platform activity log.

---

## Included Modules

- Control tower dashboard with live KPIs and charts
- Shipment booking and tracking workspace
- Transaction-safe driver and vehicle dispatch
- Live fleet map
- Route planning and dispatch board
- Fleet, driver, client, invoice, and maintenance PostgreSQL CRUD
- Fuel and expense analytics
- Network analytics & safety compliance
- PostgreSQL-backed users, RBAC roles/permissions, sessions, and audit logs
