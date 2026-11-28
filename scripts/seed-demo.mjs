// Wipes all business data and generates ~2 years of realistic, random (but reproducible) test data.
// Keeps: organization, users, roles, permissions, sessions.
// Usage: npm run db:demo
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

try { process.loadEnvFile?.(resolve(process.cwd(), ".env.local")); } catch { /* may already be set */ }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is missing (.env.local)."); process.exit(1); }

const ORG = process.env.NEXT_PUBLIC_ORGANIZATION_ID ?? "10000000-0000-4000-8000-000000000001";
const DAYS = 730;

// ---------- deterministic random ----------
let seed = 20261128;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (min, max) => min + rand() * (max - min);
const int = (min, max) => Math.floor(between(min, max + 1));
const pick = (list) => list[Math.floor(rand() * list.length)];
const chance = (p) => rand() < p;
const weighted = (items) => { const total = items.reduce((s, [, w]) => s + w, 0); let r = rand() * total; for (const [item, w] of items) { r -= w; if (r <= 0) return item; } return items.at(-1)[0]; };
const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const pad = (n, l = 4) => String(n).padStart(l, "0");

const now = new Date();
const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const addHours = (date, h) => new Date(date.getTime() + h * 3_600_000);
const addDays = (date, d) => addHours(date, d * 24);
const isoDate = (date) => date.toISOString().slice(0, 10);
const yymm = (date) => date.toISOString().slice(2, 4) + date.toISOString().slice(5, 7);

// ---------- reference data ----------
const cities = {
  Karachi: [24.8607, 67.0011], Lahore: [31.5204, 74.3587], Islamabad: [33.6844, 73.0479], Rawalpindi: [33.5651, 73.0169],
  Faisalabad: [31.4504, 73.135], Multan: [30.1575, 71.5249], Peshawar: [34.0151, 71.5249], Quetta: [30.1798, 66.975],
  Hyderabad: [25.396, 68.3578], Sialkot: [32.4945, 74.5229], Gujranwala: [32.1877, 74.1945], Sukkur: [27.7052, 68.8574],
  Bahawalpur: [29.3956, 71.6836], Sahiwal: [30.6682, 73.1114], Thatta: [24.7461, 67.9235], Jhang: [31.2681, 72.3181], Mardan: [34.1986, 72.0404], Sheikhupura: [31.7131, 73.9783],
};
const corridors = [
  ["Karachi", "Lahore", 1210, 16], ["Lahore", "Karachi", 1210, 12], ["Karachi", "Islamabad", 1420, 8], ["Islamabad", "Karachi", 1420, 5],
  ["Karachi", "Faisalabad", 1130, 8], ["Faisalabad", "Karachi", 1130, 6], ["Karachi", "Multan", 900, 7], ["Multan", "Karachi", 900, 4],
  ["Lahore", "Islamabad", 375, 9], ["Islamabad", "Lahore", 375, 7], ["Lahore", "Peshawar", 510, 4], ["Peshawar", "Lahore", 510, 3],
  ["Karachi", "Quetta", 690, 4], ["Quetta", "Karachi", 690, 3], ["Karachi", "Hyderabad", 165, 6], ["Hyderabad", "Karachi", 165, 4],
  ["Sialkot", "Karachi", 1300, 4], ["Gujranwala", "Lahore", 80, 3], ["Faisalabad", "Lahore", 185, 5], ["Multan", "Lahore", 340, 4],
  ["Sukkur", "Karachi", 470, 3], ["Rawalpindi", "Peshawar", 175, 3],
  // district-to-district and local (same-city) domestic work
  ["Multan", "Bahawalpur", 95, 3], ["Lahore", "Sahiwal", 170, 2], ["Karachi", "Thatta", 100, 2], ["Faisalabad", "Jhang", 80, 2], ["Peshawar", "Mardan", 60, 2], ["Lahore", "Sheikhupura", 40, 2],
  ["Karachi", "Karachi", 35, 7], ["Lahore", "Lahore", 25, 5], ["Faisalabad", "Faisalabad", 20, 2],
];
const localAreas = { Karachi: ["Korangi", "SITE Karachi", "Port Qasim", "Landhi", "North Karachi", "Karachi Port"], Lahore: ["Kot Lakhpat", "Sundar Estate", "Ravi Road", "Lahore Dry Port"], Faisalabad: ["Faisalabad Industrial"], Multan: ["Multan Industrial"], Peshawar: ["Hayatabad Industrial"], Hyderabad: ["Hyderabad SITE"], Sialkot: ["Sialkot Export Zone"], Islamabad: ["I-9 Industrial"] };
const areaIn = (city, avoid) => { const list = (localAreas[city] ?? []).filter((a) => a !== avoid); return list.length ? pick(list) : `${city} city centre`; };
const motorway = (o, d) => !(o === "Karachi" && d === "Quetta") && !(o === "Quetta" && d === "Karachi");
const cargoTypes = [["General freight", 10], ["Textile rolls", 9], ["Cement bags", 7], ["Rice (export)", 6], ["Polymer raw material", 6], ["FMCG cartons", 8], ["Steel coils", 5], ["Fertilizer bags", 5], ["Pharmaceuticals", 3], ["Fresh produce", 3], ["Furniture", 2], ["Electronics", 3], ["Marble slabs", 2], ["Paper reels", 3]];

const clientNames = [
  ["Indus Valley Textiles", "Ahmed Raza"], ["Ravi Agro Foods", "Sana Malik"], ["Margalla Cement Works", "Usman Tariq"], ["Thar Mineral Traders", "Faisal Memon"],
  ["Karakoram Steel Mills", "Hamza Qureshi"], ["Chenab Rice Exports", "Ayesha Siddiqui"], ["Mehran Beverages", "Bilal Shaikh"], ["Bolan Marble Company", "Naveed Baloch"],
  ["Jhelum Paper Products", "Rabia Anwar"], ["Sindh Fertilizer Traders", "Imran Soomro"], ["Potohar Pharma Distribution", "Dr. Kashif Ali"], ["Hunza Fresh Fruits", "Karim Baig"],
  ["Swat Furniture House", "Adnan Yousafzai"], ["Kirthar Polymer Industries", "Zainab Hussain"], ["Pak Home Appliances", "Omer Farooq"], ["Saltrange FMCG Distributors", "Maryam Javed"],
];
const driverNames = ["Muhammad Tariq", "Zulfiqar Ali", "Kamran Khan", "Bilal Ahmed", "Asif Mehmood", "Shahid Iqbal", "Nadeem Abbas", "Imtiaz Hussain", "Rashid Mahmood", "Waqar Younis", "Javed Akhtar", "Sajid Ali", "Khalid Pervaiz", "Arshad Nawaz", "Fahad Mustafa", "Gul Khan", "Noor Muhammad", "Irfan Ullah", "Ghulam Rasool", "Akram Shah", "Riaz Ahmed", "Yasir Hameed"];
const fleetSpec = [
  ["Hino", "500 FM", "40ft Container", 28], ["Hino", "500 FM", "40ft Container", 28], ["Hino", "700", "40ft Container", 30], ["Isuzu", "F-Series", "20ft Container", 16],
  ["Isuzu", "F-Series", "20ft Container", 16], ["Isuzu", "FVR", "20ft Container", 18], ["Daewoo", "Novus", "40ft Flatbed", 30], ["Daewoo", "Novus", "40ft Flatbed", 30],
  ["Shacman", "X3000", "40ft Flatbed", 32], ["Master", "Foton", "Reefer", 22], ["Master", "Foton", "Reefer", 22], ["Hino", "300", "6-Wheeler Mazda", 10],
  ["Isuzu", "NPR", "6-Wheeler Mazda", 8], ["JAC", "Gallop", "6-Wheeler Mazda", 10], ["FAW", "J6", "Tanker", 25], ["Shacman", "X3000", "40ft Container", 30],
  ["Volvo", "FH", "40ft Container", 32], ["Mercedes", "Actros", "40ft Flatbed", 32],
];
const plates = ["TLA", "LES", "KHI", "LEB", "ISB", "FDA", "MLN", "KHC"];

// ---------- build ----------
const rows = { clients: [], drivers: [], vehicles: [], loads: [], shipments: [], events: [], invoices: [], expenses: [], maintenance: [], incidents: [] };

const clients = clientNames.map(([name, contact], i) => {
  const c = { id: randomUUID(), code: `CL-${pad(i + 1, 3)}`, name, contact, terms: pick([15, 30, 30, 45, 60]), credit: pick([3, 5, 8, 10, 12, 15]) * 1_000_000, weight: between(0.4, 2.2) };
  rows.clients.push(c); return c;
});
const drivers = driverNames.map((name, i) => {
  const d = { id: randomUUID(), code: `DRV-${pad(i + 1, 3)}`, name, phone: `+92 3${int(0, 4)}${int(0, 9)} ${int(100, 999)} ${int(1000, 9999)}`, cnic: `${int(35101, 61101)}-${int(1000000, 9999999)}-${int(1, 9)}`, license: `HTV-${int(100000, 999999)}`, score: round(between(78, 99), 1), licenseExp: addDays(today, i === 3 ? 12 : i === 7 ? -5 : int(40, 1100)) };
  rows.drivers.push(d); return d;
});
const vehicles = fleetSpec.map(([make, model, type, cap], i) => {
  const v = { id: randomUUID(), reg: `${plates[i % plates.length]}-${int(100, 9999)}`, make, model, type, cap, odometer: int(40_000, 160_000), city: pick(Object.keys(cities)) };
  rows.vehicles.push(v); return v;
});

const fuelPrice = (date) => 255 + ((date - addDays(today, -DAYS)) / 86_400_000) * 0.07 + between(-4, 4); // PKR per liter, slowly rising
const ratePerTonKm = (date) => 9.2 + ((date - addDays(today, -DAYS)) / 86_400_000) * 0.0045; // freight inflation

let shipmentSeq = 0, loadSeq = 0, expenseSeq = 0, invoiceSeq = 0;
const busyUntil = new Map(); // vehicle/driver id -> Date they are free again
const freeOf = (list, at) => list.filter((x) => (busyUntil.get(x.id) ?? 0) <= at);

for (let dayIndex = DAYS; dayIndex >= 0; dayIndex--) {
  const day = addDays(today, -dayIndex);
  const progress = 1 - dayIndex / DAYS; // business grows over two years
  const month = day.getUTCMonth();
  const seasonal = [0.9, 0.85, 1, 1.05, 1.0, 0.9, 0.85, 0.95, 1.05, 1.1, 1.2, 1.25][month];
  const weekday = day.getUTCDay() === 0 ? 0.35 : 1;
  const count = Math.max(0, Math.round((2 + progress * 2.2) * seasonal * weekday + between(-1.2, 1.2)));

  // bookings of the day, grouped by corridor so they can share a truck
  const byCorridor = new Map();
  for (let n = 0; n < count; n++) {
    const corridor = weighted(corridors.map((c) => [c, c[3]]));
    const client = weighted(clients.map((c) => [c, c.weight]));
    const created = addHours(day, between(6, 19));
    const weight = round(weighted([[between(2, 6), 3], [between(6, 12), 4], [between(12, 20), 4], [between(20, 28), 2]]), 1);
    const freight = Math.round((corridor[2] * weight * ratePerTonKm(created) * between(0.85, 1.2) + 8000) / 500) * 500;
    shipmentSeq++;
    const s = { id: randomUUID(), number: `ORD-${yymm(created)}-${pad(shipmentSeq, 5)}`, cn: `CN-${pad(100000 + shipmentSeq, 6)}`, client, corridor, weight, freight, created, cargo: weighted(cargoTypes) };
    const key = `${corridor[0]}>${corridor[1]}`;
    if (!byCorridor.has(key)) byCorridor.set(key, []);
    byCorridor.get(key).push(s);
  }

  for (const list of byCorridor.values()) {
    list.sort((a, b) => b.weight - a.weight);
    while (list.length) {
      const first = list.shift();
      const [origin, destination, km] = first.corridor;
      const departure = addHours(first.created, between(4, 20));
      const isRecent = dayIndex <= 2;
      // pick a free truck big enough
      let candidates = freeOf(vehicles, departure).filter((v) => v.cap >= first.weight);
      const freeDrivers = freeOf(drivers, departure);
      if (!candidates.length || !freeDrivers.length || (dayIndex === 0 && chance(0.55)) || (dayIndex > 3 && chance(0.025))) {
        // no truck / too fresh: stays pending (or gets cancelled if old)
        const cancelled = dayIndex > 3;
        rows.shipments.push({ ...first, status: cancelled ? "cancelled" : "pending", progress: 0 });
        rows.events.push([first.id, "created", "Booking created", origin, first.created]);
        if (cancelled) rows.events.push([first.id, "cancelled", "Booking cancelled", origin, addHours(first.created, 30)]);
        continue;
      }
      candidates.sort((a, b) => a.cap - b.cap);
      const vehicle = chance(0.6) ? candidates[0] : pick(candidates);
      const driver = pick(freeDrivers);
      const onLoad = [first];
      let weight = first.weight;
      for (let i = 0; i < list.length; i++) {
        if (weight + list[i].weight <= vehicle.cap && onLoad.length < 4) { weight += list[i].weight; onLoad.push(list[i]); list.splice(i, 1); i--; }
      }
      const transitHours = km / between(42, 55) + onLoad.length * 1.5 + between(1, 4);
      const etaAt = addHours(departure, km / 42 + onLoad.length * 1.5 + 5);
      const late = chance(0.09);
      const arrival = addHours(departure, transitHours + (late ? between(4, 20) : 0));
      loadSeq++;
      const load = { id: randomUUID(), number: `LD-${yymm(departure)}-${pad(loadSeq, 5)}`, vehicle, driver, origin, destination, created: first.created, planned: departure };
      const nowTime = now;
      if (isRecent && departure > nowTime) load.status = "planned";
      else if (isRecent && arrival > nowTime) load.status = "in_transit";
      else load.status = "completed";
      load.departed = load.status === "planned" ? null : departure;
      load.completed = load.status === "completed" ? arrival : null;
      rows.loads.push(load);
      busyUntil.set(vehicle.id, addHours(arrival, between(6, 30)));
      busyUntil.set(driver.id, addHours(arrival, between(10, 36)));
      if (load.status === "completed") { vehicle.odometer += km * 2; vehicle.city = destination; }
      load.progress = load.status === "in_transit" ? Math.min(95, Math.max(10, Math.round(((nowTime - departure) / (arrival - departure)) * 100))) : 0;

      onLoad.forEach((s, index) => {
        const deliveredAt = addHours(arrival, -(onLoad.length - 1 - index) * 1.2);
        const status = load.status === "planned" ? "assigned" : load.status === "in_transit" ? (late && load.progress > 70 ? "delayed" : "in_transit") : "delivered";
        rows.shipments.push({ ...s, load, vehicle, driver, status, progress: status === "delivered" ? 100 : status === "assigned" ? 0 : load.progress, pickup: load.departed, eta: addHours(etaAt, -(onLoad.length - 1 - index) * 1.2), delivered: status === "delivered" ? deliveredAt : null });
        rows.events.push([s.id, "created", "Booking created", origin, s.created]);
        rows.events.push([s.id, "assigned", "Added to load", origin, addHours(s.created, between(0.5, 3))]);
        if (load.departed) rows.events.push([s.id, "in_transit", "Trip started", origin, departure]);
        if (status === "delivered") {
          rows.events.push([s.id, "delivered", "Status changed to delivered", destination, deliveredAt]);
          // invoice
          invoiceSeq++;
          const issued = addDays(deliveredAt, between(0.2, 2));
          const due = addDays(issued, s.client.terms);
          const tax = Math.round(s.freight * 0.16);
          let invStatus, paidAt = null;
          if (dayIndex <= 1 && chance(0.5)) invStatus = "draft";
          else if (due < now) {
            if (chance(dayIndex < 120 ? 0.82 : 0.97)) { invStatus = "paid"; paidAt = addDays(issued, between(s.client.terms * 0.4, s.client.terms * 1.25)); if (paidAt > now) paidAt = addDays(now, -1); }
            else invStatus = chance(0.04) ? "void" : "overdue";
          } else if (chance(0.3)) { invStatus = "paid"; paidAt = addDays(issued, between(1, Math.max(2, (now - issued) / 86_400_000))); }
          else invStatus = "sent";
          rows.invoices.push({ id: randomUUID(), number: `INV-${issued.getUTCFullYear()}-${pad(invoiceSeq, 5)}`, shipment: s, client: s.client, subtotal: s.freight, tax, status: invStatus, issued, due, paidAt });
        }
      });

      // trip expenses (fuel, toll, driver allowance)
      if (load.departed) {
        const liters = round((km / between(2.6, 3.4)) * (load.status === "completed" ? 1 : load.progress / 100 + 0.2), 1);
        const fp = fuelPrice(departure);
        expenseSeq++; rows.expenses.push({ number: `EXP-${departure.getUTCFullYear()}-${pad(expenseSeq, 5)}`, load, vehicle, shipment: first, category: "fuel", vendor: pick(["PSO Fleet Card", "Shell Pakistan", "Total Parco", "Attock Petroleum"]), amount: Math.round(liters * fp), liters, status: chance(0.94) ? "paid" : "pending", at: addHours(departure, between(0.5, 6)), receipt: `F-${int(10000, 99999)}` });
        if (motorway(origin, destination) && km > 150) { expenseSeq++; rows.expenses.push({ number: `EXP-${departure.getUTCFullYear()}-${pad(expenseSeq, 5)}`, load, vehicle, shipment: first, category: "toll", vendor: "M-Tag Motorway", amount: Math.round(km * between(4.5, 6.5) / 50) * 50, liters: null, status: "paid", at: addHours(departure, between(2, 10)), receipt: `MT-${int(10000, 99999)}` }); }
        expenseSeq++; rows.expenses.push({ number: `EXP-${departure.getUTCFullYear()}-${pad(expenseSeq, 5)}`, load, vehicle, shipment: first, category: "driver", vendor: `${driver.name} (allowance)`, amount: Math.round((1500 + km * 4) / 100) * 100, liters: null, status: load.status === "completed" ? "paid" : "pending", at: departure, receipt: null });
        if (chance(0.12)) { expenseSeq++; rows.expenses.push({ number: `EXP-${departure.getUTCFullYear()}-${pad(expenseSeq, 5)}`, load, vehicle, shipment: first, category: "parking", vendor: pick(["Truck Adda Sohrab Goth", "Ravi Toll Plaza Yard", "Multan Truck Stand"]), amount: int(5, 25) * 100, liters: null, status: "paid", at: addHours(departure, between(5, 20)), receipt: null }); }
      }
    }
  }
}

// open loads must not share a vehicle/driver (DB enforces this); demote clashes to completed
const openVehicles = new Set(), openDrivers = new Set();
for (const load of rows.loads.filter((l) => l.status !== "completed").sort((a, b) => b.planned - a.planned)) {
  if (openVehicles.has(load.vehicle.id) || openDrivers.has(load.driver.id)) { load.status = "completed"; load.departed ??= load.planned; load.completed = addHours(load.departed, 1); for (const s of rows.shipments) if (s.load === load) { s.status = "delivered"; s.progress = 100; s.pickup ??= load.departed; s.delivered = load.completed; } continue; }
  openVehicles.add(load.vehicle.id); openDrivers.add(load.driver.id);
}

// Guarantee a few live local (same-city) deliveries so the tracking map shows domestic work.
for (const cityName of ["Karachi", "Karachi", "Lahore"]) {
  const vehicle = vehicles.filter((v) => !openVehicles.has(v.id)).sort((a, b) => a.cap - b.cap)[0];
  const driver = drivers.slice(0, -2).find((d) => !openDrivers.has(d.id));
  if (!vehicle || !driver) break;
  openVehicles.add(vehicle.id); openDrivers.add(driver.id);
  const departure = addHours(now, -between(1, 3));
  loadSeq++; shipmentSeq++;
  const load = { id: randomUUID(), number: `LD-${yymm(departure)}-${pad(loadSeq, 5)}`, vehicle, driver, origin: cityName, destination: cityName, created: addHours(departure, -3), planned: departure, status: "in_transit", departed: departure, completed: null, progress: int(25, 80) };
  rows.loads.push(load);
  const s = { id: randomUUID(), number: `ORD-${yymm(departure)}-${pad(shipmentSeq, 5)}`, cn: `CN-${pad(100000 + shipmentSeq, 6)}`, client: pick(clients), corridor: [cityName, cityName, 30, 1], weight: round(between(2, 7), 1), freight: int(18, 45) * 1000, created: load.created, cargo: pick(["FMCG cartons", "Pharmaceuticals", "Electronics"]) };
  rows.shipments.push({ ...s, load, vehicle, driver, status: "in_transit", progress: load.progress, pickup: departure, eta: addHours(departure, 5), delivered: null });
  rows.events.push([s.id, "created", "Booking created", cityName, s.created], [s.id, "assigned", "Added to load", cityName, addHours(s.created, 1)], [s.id, "in_transit", "Trip started", cityName, departure]);
}

// maintenance: every ~70-110 days per vehicle + a few upcoming
let woSeq = 0;
for (const v of vehicles) {
  let at = addDays(today, -DAYS + int(10, 60));
  while (at < addDays(today, 45)) {
    woSeq++;
    const title = pick(["Engine oil & filter service", "Brake pads replacement", "Tyre rotation & alignment", "Gearbox service", "Clutch plate replacement", "AC & reefer unit service", "Suspension inspection", "Battery replacement", "Full 50,000 km service"]);
    const est = int(15, 160) * 1000;
    const future = at > today;
    const status = future ? "scheduled" : at > addDays(today, -4) && chance(0.6) ? "in_progress" : chance(0.03) ? "cancelled" : "completed";
    rows.maintenance.push({ id: randomUUID(), vehicle: v, number: `WO-${pad(woSeq, 5)}`, title, priority: weighted([["normal", 7], ["high", 2], ["critical", 1]]), status, scheduled: at, completed: status === "completed" ? addDays(at, int(0, 3)) : null, est, actual: status === "completed" ? Math.round(est * between(0.8, 1.3)) : null, odometer: v.odometer - int(1000, 20000) });
    if (status === "completed") { expenseSeq++; rows.expenses.push({ number: `EXP-${at.getUTCFullYear()}-${pad(expenseSeq, 5)}`, load: null, vehicle: v, shipment: null, category: "maintenance", vendor: pick(["Prime Workshop", "Karachi Fleet Care", "Hino Pak Service", "Lahore Truck Clinic"]), amount: Math.round(est * between(0.8, 1.3)), liters: null, status: "paid", at: addHours(at, 12), receipt: `WS-${int(1000, 9999)}` }); }
    at = addDays(at, int(70, 110));
  }
  // yearly insurance
  for (let y = 0; y < 2; y++) { expenseSeq++; const at2 = addDays(today, -DAYS + 20 + y * 365 + int(0, 60)); rows.expenses.push({ number: `EXP-${at2.getUTCFullYear()}-${pad(expenseSeq, 5)}`, load: null, vehicle: v, shipment: null, category: "insurance", vendor: pick(["EFU General", "Adamjee Insurance", "TPL Insurance"]), amount: int(90, 180) * 1000, liters: null, status: "paid", at: at2, receipt: `POL-${int(10000, 99999)}` }); }
}

// incidents
const incidentTypes = [["breakdown", 10], ["traffic_violation", 7], ["cargo_damage", 4], ["accident", 3], ["theft", 1], ["other", 2]];
const delivered = rows.shipments.filter((s) => s.load);
for (let i = 1; i <= 64; i++) {
  const s = pick(delivered);
  const type = weighted(incidentTypes);
  const at = s.pickup ? addHours(s.pickup, between(1, 12)) : s.created;
  const recent = now - at < 12 * 86_400_000;
  const status = recent ? pick(["open", "investigating", "resolved"]) : chance(0.96) ? "resolved" : "investigating";
  const severity = type === "accident" || type === "theft" ? weighted([["high", 3], ["critical", 1]]) : weighted([["low", 4], ["medium", 4], ["high", 1]]);
  const desc = { breakdown: "Vehicle broke down en route; mechanic dispatched", traffic_violation: "Over-speeding challan issued by motorway police", cargo_damage: "Part of the consignment found damaged at unloading", accident: "Minor collision on highway, no injuries reported", theft: "Cargo pilferage reported at truck stand", other: "Route blocked due to protest; trip delayed" }[type];
  rows.incidents.push({ number: `INC-${pad(i, 5)}`, type, severity, status, vehicle: s.vehicle, driver: s.driver, shipment: s, location: pick([s.corridor[0], s.corridor[1], "M-2 Motorway", "N-5 Highway", "M-9 Motorway"]), desc, cost: type === "traffic_violation" ? int(1, 10) * 1000 : int(0, 120) * 1000, at, resolved: status === "resolved" ? addDays(at, between(0.5, 9)) : null });
}

// current vehicle / driver state
const openLoadOf = new Map(rows.loads.filter((l) => l.status !== "completed").map((l) => [l.vehicle.id, l]));
const inMaintenance = new Set(rows.maintenance.filter((m) => m.status === "in_progress").map((m) => m.vehicle.id));
vehicles.forEach((v, i) => {
  const load = openLoadOf.get(v.id);
  if (load?.status === "in_transit") {
    const [a1, b1] = cities[load.origin]; const [a2, b2] = cities[load.destination]; const f = load.progress / 100;
    v.lat = a1 + (a2 - a1) * f; v.lng = b1 + (b2 - b1) * f; v.status = "on_route";
    if (load.origin === load.destination) { v.lat += between(-0.07, 0.07); v.lng += between(-0.09, 0.09); v.location = `Local delivery · ${load.origin} (${pick(localAreas[load.origin] ?? ["city centre"])})`; }
    else v.location = `En route ${load.origin} → ${load.destination}`;
  } else {
    [v.lat, v.lng] = cities[v.city]; v.lat += between(-0.03, 0.03); v.lng += between(-0.03, 0.03);
    v.location = `${v.city} yard`; v.status = inMaintenance.has(v.id) && !load ? "maintenance" : i === vehicles.length - 1 && !load ? "offline" : "available";
  }
  v.fuel = round(between(18, 98), 0);
  v.nextService = addDays(today, i === 2 ? -3 : int(5, 120));
  v.insurance = addDays(today, i === 5 ? 9 : i === 9 ? -12 : int(30, 360));
  v.fitness = addDays(today, i === 11 ? 20 : int(40, 400));
});
const drivingNow = new Set(rows.loads.filter((l) => l.status === "in_transit").map((l) => l.driver.id));
drivers.forEach((d, i) => { d.status = drivingNow.has(d.id) ? "driving" : i === drivers.length - 1 ? "suspended" : i === drivers.length - 2 ? "off_duty" : "available"; d.hours = d.status === "driving" ? round(between(2, 9.5), 1) : 0; });

// ---------- write ----------
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined });
async function bulk(client, table, columns, data) {
  for (let i = 0; i < data.length; i += 500) {
    const chunk = data.slice(i, i + 500);
    const values = []; const tuples = chunk.map((row) => `(${row.map((v) => { values.push(v); return `$${values.length}`; }).join(",")})`);
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${tuples.join(",")}`, values);
  }
}

const client = await pool.connect();
try {
  await client.query(await readFile(resolve(process.cwd(), "database/schema.sql"), "utf8"));
  // Only the core part of seed.sql (org, permissions, roles, admin user) — everything before its sample clients.
  const seedSql = await readFile(resolve(process.cwd(), "database/seed.sql"), "utf8");
  await client.query(`${seedSql.split("INSERT INTO clients")[0]}\nCOMMIT;`);
  await client.query("BEGIN");
  await client.query("TRUNCATE compliance_incidents, trip_expenses, invoices, shipment_events, shipments, loads, maintenance_work_orders, vehicles, drivers, clients, audit_logs RESTART IDENTITY CASCADE");

  await bulk(client, "clients", ["id", "organization_id", "code", "name", "contact_name", "email", "phone", "credit_limit", "outstanding", "payment_terms_days", "created_at"],
    rows.clients.map((c) => [c.id, ORG, c.code, c.name, c.contact, `logistics@${c.name.toLowerCase().replace(/[^a-z]+/g, "")}.pk`, `+92 ${int(21, 99)} ${int(1000000, 9999999)}`, c.credit, 0, c.terms, addDays(today, -DAYS - int(5, 90))]));
  await bulk(client, "drivers", ["id", "organization_id", "employee_code", "name", "phone", "cnic", "license_number", "license_type", "license_expires_on", "safety_score", "status", "current_hours", "created_at"],
    rows.drivers.map((d) => [d.id, ORG, d.code, d.name, d.phone, d.cnic, d.license, "HTV", isoDate(d.licenseExp), d.score, d.status, d.hours, addDays(today, -DAYS - int(5, 200))]));
  await bulk(client, "vehicles", ["id", "organization_id", "registration_number", "make", "model", "vehicle_type", "capacity_tons", "status", "odometer_km", "fuel_level", "latitude", "longitude", "current_location", "next_service_on", "insurance_expires_on", "fitness_expires_on", "created_at"],
    rows.vehicles.map((v) => [v.id, ORG, v.reg, v.make, v.model, v.type, v.cap, v.status, Math.round(v.odometer), v.fuel, round(v.lat, 6), round(v.lng, 6), v.location, isoDate(v.nextService), isoDate(v.insurance), isoDate(v.fitness), addDays(today, -DAYS - int(5, 300))]));
  await bulk(client, "loads", ["id", "organization_id", "load_number", "vehicle_id", "driver_id", "origin_city", "destination_city", "status", "planned_departure_at", "departed_at", "completed_at", "created_at", "updated_at"],
    rows.loads.map((l) => [l.id, ORG, l.number, l.vehicle.id, l.driver.id, l.origin, l.destination, l.status, l.planned, l.departed, l.completed, l.created, l.completed ?? l.departed ?? l.created]));
  await bulk(client, "shipments", ["id", "organization_id", "shipment_number", "consignment_number", "client_id", "driver_id", "vehicle_id", "load_id", "origin_city", "origin_address", "destination_city", "destination_address", "cargo_description", "cargo_weight_tons", "freight_amount", "status", "progress", "pickup_at", "eta", "delivered_at", "created_at", "updated_at"],
    rows.shipments.map((s) => { s.fromAddr ??= areaIn(s.corridor[0]); s.toAddr ??= areaIn(s.corridor[1], s.fromAddr); return [s.id, ORG, s.number, s.cn, s.client.id, s.driver?.id ?? null, s.vehicle?.id ?? null, s.load?.id ?? null, s.corridor[0], s.fromAddr, s.corridor[1], s.toAddr, s.cargo, s.weight, s.freight, s.status, s.progress, s.pickup ?? null, s.eta ?? null, s.delivered ?? null, s.created, s.delivered ?? s.pickup ?? s.created]; }));
  await bulk(client, "shipment_events", ["shipment_id", "event_type", "title", "location", "occurred_at"], rows.events);
  await bulk(client, "invoices", ["id", "organization_id", "invoice_number", "shipment_id", "client_id", "subtotal", "tax_amount", "status", "issued_on", "due_on", "paid_at", "created_at"],
    rows.invoices.map((i) => [i.id, ORG, i.number, i.shipment.id, i.client.id, i.subtotal, i.tax, i.status, isoDate(i.issued), isoDate(i.due), i.paidAt, i.issued]));
  await bulk(client, "trip_expenses", ["organization_id", "expense_number", "shipment_id", "vehicle_id", "load_id", "category", "vendor", "amount", "status", "liters", "incurred_at", "receipt_number", "created_at"],
    rows.expenses.map((e) => [ORG, e.number, e.shipment?.id ?? null, e.vehicle?.id ?? null, e.load?.id ?? null, e.category, e.vendor, e.amount, e.status, e.liters, e.at, e.receipt, e.at]));
  await bulk(client, "maintenance_work_orders", ["id", "organization_id", "vehicle_id", "work_order_number", "title", "priority", "status", "scheduled_on", "completed_on", "estimated_cost", "actual_cost", "odometer_km", "created_at"],
    rows.maintenance.map((m) => [m.id, ORG, m.vehicle.id, m.number, m.title, m.priority, m.status, isoDate(m.scheduled), m.completed ? isoDate(m.completed) : null, m.est, m.actual, Math.max(0, m.odometer), addDays(m.scheduled, -int(3, 20))]));
  await bulk(client, "compliance_incidents", ["organization_id", "incident_number", "incident_type", "severity", "status", "vehicle_id", "driver_id", "shipment_id", "location", "description", "cost", "occurred_at", "resolved_at", "created_at"],
    rows.incidents.map((x) => [ORG, x.number, x.type, x.severity, x.status, x.vehicle?.id ?? null, x.driver?.id ?? null, x.shipment.id, x.location, x.desc, x.cost, x.at, x.resolved, x.at]));
  // client outstanding = unpaid invoice totals
  await client.query(`UPDATE clients c SET outstanding = COALESCE((SELECT SUM(total_amount) FROM invoices i WHERE i.client_id = c.id AND i.status IN ('sent', 'overdue')), 0) WHERE organization_id = $1`, [ORG]);
  await client.query("COMMIT");
  const count = (name) => rows[name].length;
  console.log(`Demo data ready (${DAYS} days): ${count("clients")} clients, ${count("drivers")} drivers, ${count("vehicles")} vehicles, ${count("shipments")} shipments, ${count("loads")} loads, ${count("invoices")} invoices, ${count("expenses")} expenses, ${count("maintenance")} work orders, ${count("incidents")} incidents.`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Demo seed failed:", error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
