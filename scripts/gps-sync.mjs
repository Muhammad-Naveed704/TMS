/** One long-running Traccar WebSocket consumer for the whole installation. */
import { resolve } from "node:path";
import { Pool } from "pg";
import WebSocket from "ws";
import { pgConnection } from "./db-ssl.mjs";

try { process.loadEnvFile?.(resolve(import.meta.dirname, "../.env.local")); } catch { /* deployment env */ }
const base = process.env.TRACCAR_URL?.replace(/\/$/, "");
const token = process.env.TRACCAR_TOKEN;
if (!process.env.DATABASE_URL) {
  console.error("GPS sync needs DATABASE_URL. Configure the main database first.");
  process.exit(1);
}
if (!base && !token) {
  console.log("GPS tracking is not configured yet. FleetPulse works without a tracker; start this worker after setting TRACCAR_URL and TRACCAR_TOKEN.");
  process.exit(0);
}
if (!base || !token) {
  console.error(`GPS sync configuration is incomplete: ${!base ? "TRACCAR_URL" : "TRACCAR_TOKEN"} is missing.`);
  process.exit(1);
}
const pool = new Pool({ ...pgConnection(process.env.DATABASE_URL), max: 5 });
const auth = { Authorization: `Bearer ${token}` };
let stopped = false;
let socket;
let timer;
let reconnectDelay = 1000;
const wait = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms));

async function api(path) {
  const response = await fetch(`${base}/api${path}`, { headers: auth, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Traccar ${path}: HTTP ${response.status}`);
  return response.json();
}

async function savePosition(position) {
  if (!Number.isSafeInteger(position.id) || !Number.isSafeInteger(position.deviceId) ||
      !Number.isFinite(position.latitude) || !Number.isFinite(position.longitude) ||
      Math.abs(position.latitude) > 90 || Math.abs(position.longitude) > 180 ||
      !Number.isFinite(Date.parse(position.fixTime))) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mapping = await client.query("SELECT id, organization_id, vehicle_id, last_position_at FROM gps_devices WHERE traccar_device_id = $1 FOR UPDATE", [position.deviceId]);
    if (!mapping.rowCount) { await client.query("ROLLBACK"); return; }
    const device = mapping.rows[0];
    const attributes = position.attributes && typeof position.attributes === "object" && !Array.isArray(position.attributes) ? position.attributes : {};
    const speed = Number.isFinite(position.speed) ? Math.round(position.speed * 1.852 * 100) / 100 : null; // Traccar knots -> km/h
    await client.query(`INSERT INTO gps_positions (traccar_position_id, organization_id, vehicle_id, device_id, fix_time, latitude, longitude, speed_kmh, course, ignition, valid, attributes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (traccar_position_id) DO NOTHING`, [position.id, device.organization_id, device.vehicle_id, device.id,
      position.fixTime, position.latitude, position.longitude, speed, Number.isFinite(position.course) ? position.course : null,
      typeof attributes.ignition === "boolean" ? attributes.ignition : null, position.valid !== false, JSON.stringify(attributes)]);
    if (position.valid !== false && (!device.last_position_at || new Date(position.fixTime) >= new Date(device.last_position_at))) {
      await client.query("UPDATE gps_devices SET last_position_at = $1, updated_at = now() WHERE id = $2", [position.fixTime, device.id]);
      await client.query("UPDATE vehicles SET latitude = $1, longitude = $2, updated_at = now() WHERE id = $3 AND organization_id = $4", [position.latitude, position.longitude, device.vehicle_id, device.organization_id]);
    }
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

async function saveStatus(device) {
  if (!Number.isSafeInteger(device.id)) return;
  const status = ["online", "offline", "unknown"].includes(device.status) ? device.status : "unknown";
  await pool.query("UPDATE gps_devices SET status = $1, updated_at = now() WHERE traccar_device_id = $2", [status, device.id]);
}

async function ingest(message) {
  for (const device of message.devices ?? []) await saveStatus(device);
  for (const position of message.positions ?? []) await savePosition(position);
}

async function reconcile() {
  const registered = await pool.query("SELECT traccar_device_id FROM gps_devices");
  const ids = new Set(registered.rows.map((row) => Number(row.traccar_device_id)));
  if (!ids.size) return;
  const positionIds = [];
  for (let offset = 0; ; offset += 1000) {
    const devices = await api(`/devices?limit=1000&offset=${offset}`);
    for (const device of devices) if (ids.has(device.id)) {
      await saveStatus(device);
      if (Number.isSafeInteger(device.positionId) && device.positionId > 0) positionIds.push(device.positionId);
    }
    if (devices.length < 1000) break;
  }
  for (let index = 0; index < positionIds.length; index += 100) {
    const query = new URLSearchParams();
    for (const id of positionIds.slice(index, index + 100)) query.append("id", String(id));
    const positions = await api(`/positions?${query}`);
    for (const position of positions) if (ids.has(position.deviceId)) await savePosition(position);
  }
}

async function connect() {
  // Traccar's WebSocket accepts the JSESSIONID session cookie, not a bearer header.
  const response = await fetch(`${base}/api/session?token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Traccar session: HTTP ${response.status}`);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (!cookie?.startsWith("JSESSIONID=")) throw new Error("Traccar did not issue a JSESSIONID cookie");
  const url = new URL(`${base}/api/socket`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  socket = new WebSocket(url, { headers: { Cookie: cookie } });
  socket.on("open", () => { reconnectDelay = 1000; console.log("Traccar WebSocket connected"); });
  socket.on("message", (bytes) => {
    try { const message = JSON.parse(bytes.toString()); ingest(message).catch((error) => console.error("GPS ingest error", error)); }
    catch (error) { console.error("Invalid Traccar message", error); }
  });
  socket.on("error", (error) => console.error("Traccar WebSocket error", error.message));
  socket.on("close", () => { if (!stopped) scheduleReconnect(); });
}

function scheduleReconnect() {
  if (stopped || timer) return;
  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  timer = setTimeout(() => { timer = null; connect().catch((error) => { console.error(error); scheduleReconnect(); }); }, delay);
}

async function shutdown() {
  stopped = true; if (timer) clearTimeout(timer); socket?.close(); await pool.end();
}
process.on("SIGINT", () => { shutdown().then(() => process.exit(0)); });
process.on("SIGTERM", () => { shutdown().then(() => process.exit(0)); });
await pool.query("SELECT 1 FROM gps_devices LIMIT 1"); // Fail early until migration has run.
connect().catch((error) => { console.error(error); scheduleReconnect(); });
while (!stopped) {
  try { await reconcile(); } catch (error) { console.error("GPS reconcile error", error); }
  await wait(60000);
}
