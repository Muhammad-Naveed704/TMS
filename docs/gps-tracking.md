# GPS tracking (Traccar)

FleetPulse uses Traccar for protocol decoding. The web app stores only registered device mappings and received positions. It never generates simulated GPS fixes.

**No tracker yet?** Leave the GPS section closed when adding vehicles. Bookings, CRM, reports and the tracking map with saved vehicle coordinates continue working. `npm run gps:sync` exits cleanly when both Traccar settings are absent; start it only after a server and tracker are ready.

## Verified starter models

The initial catalog in `database/migrations/0006_gps_tracking.sql` follows [Traccar's supported-device list](https://www.traccar.org/devices/): Teltonika FMC920 → `teltonika:5027`; Concox GT06N and Jimi JM01 → `gt06:5023`; Concox GT02 → `gt02:5022`; Queclink GV300 → `gl200:5004`; Meitrack T333L → `meitrack:5020`. The list has additional verified models. **Jimi JC181 appears under both GT06 and JT808** in Traccar's list; choose the actual firmware protocol, not only the case label. Imported/clone devices must be identified by their real protocol before onboarding.

## Start services

1. Set `TRACCAR_DB_PASSWORD` in the shell or a Compose `.env` file, then run `docker compose up -d traccar`. The Compose stack uses a separate PostgreSQL database for Traccar and publishes the documented TCP protocol ports. Keep port `8082` private; expose only the needed tracker port(s) to devices. In production, use TLS/reverse proxy for Traccar's web/API endpoint and rotate the default database credentials.
2. Open `http://localhost:8082` locally and create the Traccar administrator account. Generate an account token in Traccar.
3. Add these **server-only** values to `.env.local` (do not use `NEXT_PUBLIC_`):

   ```env
   TRACCAR_URL=http://localhost:8082
   TRACCAR_TOKEN=your-traccar-account-token
   TRACCAR_DEVICE_HOST=gps.your-public-domain.example
   ```

   `TRACCAR_DEVICE_HOST` is the public DNS name or IP that the physical tracker can reach; it is usually **not** `localhost`. Configure the device's SIM/APN, server address, TCP protocol port, reporting interval and identifier according to its manual. The IMEI/device identifier in FleetPulse must match the identifier transmitted by that tracker.
4. Run `npm run tms:migrate` and start `npm run gps:sync` as a supervised long-running process, alongside `npm run dev` or `npm run start`. The worker authenticates with a Traccar session cookie and consumes `/api/socket`. It reconciles last known positions through Traccar REST once a minute. Restart it automatically after failure in production (systemd, Docker, PM2, or equivalent).
5. In **Vehicles**, add a vehicle with its tracker brand/model/identifier, or open an existing vehicle and use **GPS tracker**. A registered device remains `unknown` until it actually communicates. In **Live tracking**, select it to see status, speed, ignition (when reported by that model), last fix and 24-hour/7-day recorded route.

Traccar retains full history in its own PostgreSQL database; FleetPulse caches WebSocket positions with tenant identifiers. The history API verifies organization ownership before querying Traccar. Do not expose Traccar's administrator token to browser code. A company can see only its own mapped devices in FleetPulse.

## Adding a new brand

An administrator can add a manufacturer/model/protocol/port and a supporting HTTPS documentation URL from the **GPS tracker** panel on an existing vehicle. This updates `gps_tracker_models` without changing the application. Check the [Traccar protocol list](https://www.traccar.org/protocols/) and actual device firmware first, then publish the corresponding TCP port in Compose and the firewall. Device commands, ignition signals, and identifier formats vary by firmware; do not assume they exist merely because a protocol family is supported.

## Operational notes

- The repository has a Next.js backend; it does not currently contain a NestJS service. The integration uses its existing route handlers and PostgreSQL auth/tenant model.
- `TRACCAR_URL` is reachable from the **Next.js process and GPS worker**. If those processes run in another container, use `http://traccar:8082` inside the Compose network instead of `localhost`.
- The map may still show older manually stored vehicle coordinates for vehicles without a device. Device status and last fix distinguish those from live GPS positions.
- Hardware data is only verified after a physical unit is configured and sends a position. Check Traccar logs, device status, and the FleetPulse last-fix timestamp; a configured device alone is not proof of a live feed.
