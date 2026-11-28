/**
 * Bulk-import templates. One source of truth for the Excel template the user downloads
 * and for how uploaded columns are mapped back to database fields.
 */
export type ImportResource = "clients" | "vehicles" | "drivers";
export type ImportColumn = {
  key: string; header: string; required?: boolean;
  type: "text" | "number" | "date" | "email" | "enum";
  options?: string[]; example: string | number; help: string;
};
export type ImportSpec = { resource: ImportResource; label: string; singular: string; uniqueKey: string; uniqueLabel: string; description: string; columns: ImportColumn[] };

export const IMPORT_SPECS: Record<ImportResource, ImportSpec> = {
  clients: {
    resource: "clients", label: "Clients", singular: "client", uniqueKey: "code", uniqueLabel: "Client code",
    description: "Shippers / customers with contact, credit limit and payment terms.",
    columns: [
      { key: "code", header: "Client code", required: true, type: "text", example: "CL-101", help: "Unique code for this customer. Used to detect duplicates." },
      { key: "name", header: "Company name", required: true, type: "text", example: "Indus Valley Textiles", help: "Registered company name (2–160 characters)." },
      { key: "contact_name", header: "Contact person", type: "text", example: "Ahmed Raza", help: "Main person you deal with." },
      { key: "email", header: "Email", type: "email", example: "logistics@indusvalley.pk", help: "Valid email address." },
      { key: "phone", header: "Phone", type: "text", example: "+92 21 3512 4488", help: "Any phone format." },
      { key: "credit_limit", header: "Credit limit (PKR)", type: "number", example: 5000000, help: "Number only, no commas or PKR. Defaults to 0." },
      { key: "outstanding", header: "Opening outstanding (PKR)", type: "number", example: 0, help: "Unpaid balance you are carrying over. Defaults to 0." },
      { key: "payment_terms_days", header: "Payment terms (days)", type: "number", example: 30, help: "Whole days between 0 and 365. Defaults to 30." },
    ],
  },
  vehicles: {
    resource: "vehicles", label: "Vehicles", singular: "vehicle", uniqueKey: "registration_number", uniqueLabel: "Registration number",
    description: "Trucks with capacity, status and document / service dates.",
    columns: [
      { key: "registration_number", header: "Registration number", required: true, type: "text", example: "LES-4419", help: "Number plate. Used to detect duplicates." },
      { key: "make", header: "Make", required: true, type: "text", example: "Hino", help: "Manufacturer." },
      { key: "model", header: "Model", required: true, type: "text", example: "500 FM", help: "Model name." },
      { key: "vehicle_type", header: "Vehicle type", required: true, type: "text", example: "40ft Container", help: "e.g. 40ft Container, 20ft Container, Flatbed, Reefer, 6-Wheeler Mazda, Tanker." },
      { key: "capacity_tons", header: "Capacity (tons)", required: true, type: "number", example: 28, help: "Maximum load in tons (greater than 0)." },
      { key: "status", header: "Status", type: "enum", options: ["available", "on_route", "maintenance", "offline"], example: "available", help: "One of the allowed values. Defaults to available." },
      { key: "odometer_km", header: "Odometer (km)", type: "number", example: 184420, help: "Whole number of km." },
      { key: "fuel_level", header: "Fuel level (%)", type: "number", example: 75, help: "0 to 100." },
      { key: "current_location", header: "Current location", type: "text", example: "Karachi yard", help: "Free text." },
      { key: "next_service_on", header: "Next service date", type: "date", example: "2027-01-15", help: "Date (YYYY-MM-DD or an Excel date)." },
      { key: "insurance_expires_on", header: "Insurance expiry", type: "date", example: "2027-06-30", help: "Date (YYYY-MM-DD or an Excel date)." },
      { key: "fitness_expires_on", header: "Fitness expiry", type: "date", example: "2027-03-15", help: "Date (YYYY-MM-DD or an Excel date)." },
    ],
  },
  drivers: {
    resource: "drivers", label: "Drivers", singular: "driver", uniqueKey: "employee_code", uniqueLabel: "Employee code",
    description: "Drivers with licence details, safety score and availability.",
    columns: [
      { key: "employee_code", header: "Employee code", required: true, type: "text", example: "DRV-101", help: "Unique staff code. Used to detect duplicates." },
      { key: "name", header: "Full name", required: true, type: "text", example: "Muhammad Tariq", help: "Driver’s full name." },
      { key: "phone", header: "Phone", required: true, type: "text", example: "+92 300 451 7822", help: "Mobile number (7–30 characters)." },
      { key: "cnic", header: "CNIC", type: "text", example: "42101-1234567-1", help: "National ID number." },
      { key: "license_number", header: "Licence number", required: true, type: "text", example: "HTV-778812", help: "Must be unique across drivers." },
      { key: "license_type", header: "Licence type", type: "text", example: "HTV", help: "Defaults to HTV." },
      { key: "license_expires_on", header: "Licence expiry", type: "date", example: "2028-04-30", help: "Date (YYYY-MM-DD or an Excel date)." },
      { key: "safety_score", header: "Safety score", type: "number", example: 95, help: "0 to 100. Defaults to 100." },
      { key: "status", header: "Status", type: "enum", options: ["available", "driving", "off_duty", "suspended"], example: "available", help: "One of the allowed values. Defaults to available." },
      { key: "current_hours", header: "Hours driven today", type: "number", example: 0, help: "0 to 24. Defaults to 0." },
    ],
  },
};

export const isImportResource = (value: string): value is ImportResource => value in IMPORT_SPECS;

/** Loose header matching: "Capacity (tons)*", "capacity_tons", "CAPACITY TONS" all map to capacity_tons. */
export function headerToKey(spec: ImportSpec, header: string) {
  const clean = (text: string) => text.toLowerCase().replace(/\(.*?\)|\*/g, "").replace(/[^a-z0-9]+/g, "");
  const wanted = clean(header);
  return spec.columns.find((c) => clean(c.header) === wanted || clean(c.key) === wanted)?.key;
}
