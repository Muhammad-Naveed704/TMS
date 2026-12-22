export const jobKinds = ["corrective", "preventive"] as const;
export const jobPriorities = ["normal", "high", "critical"] as const;
export const jobStatuses = ["planned", "in_progress", "completed", "cancelled"] as const;
/** Old single-amount MRERs used these; new MRERs are itemised with line types below. */
export const requestCategories = ["parts", "labor", "external_service", "other"] as const;
/** What a line on an MRER bill is. */
export const lineTypes = ["part", "labour", "outside", "consumable", "tyre", "other"] as const;
/** Vehicle systems a job card / line belongs to (grouped like the VMRS system codes used by fleet shops). */
export const vehicleSystems = [
  "engine", "transmission", "clutch", "brakes", "suspension", "steering", "tyres", "electrical",
  "cooling", "fuel_system", "exhaust", "ac", "body", "cabin", "service", "other",
] as const;

export type LineType = (typeof lineTypes)[number];
export type VehicleSystem = (typeof vehicleSystems)[number];
export type JobStatus = (typeof jobStatuses)[number];
export type WorkshopJob = {
  id: string; number: number; vehicle_id: string; registration_number: string; vehicle_model?: string | null;
  title: string; scope: string; kind: (typeof jobKinds)[number];
  priority: (typeof jobPriorities)[number]; status: JobStatus; scheduled_on: string;
  actual_cost: number | null; completion_notes: string | null; closed_at: string | null; started_at?: string | null; created_at?: string;
  workshop_name?: string | null; mechanic?: string | null; reported_by?: string | null;
  odometer_in?: number | null; odometer_out?: number | null; systems?: string[];
  approved: number; pending: number; pending_amount?: number; requests_count?: number;
};
export type WorkshopRequestLine = {
  id?: string; line_no: number; line_type: LineType; system: string; description: string; part_number: string | null;
  quantity: number; unit: string | null; unit_price: number; amount: number;
  /** Last time someone added or changed this line after the bill was sent. */
  changed?: { action: string; at: string; by: string | null } | null;
};
export type WorkshopRequest = {
  id: string; number: number; category: (typeof requestCategories)[number]; description: string; vendor: string | null;
  amount: number; subtotal: number | null; tax_amount: number; discount_amount: number; bill_number: string | null; bill_date: string | null;
  status: "pending" | "approved" | "rejected" | "withdrawn"; requested_by: string | null; reviewed_by: string | null; self_approved?: boolean;
  requester: string | null; reviewer: string | null; decision_note: string | null; created_at?: string; decided_at?: string | null;
  lines: WorkshopRequestLine[];
};
/** Approved spend of a job card, split by line type and by vehicle system. */
export type CostBreakdown = { by_type: Record<string, number>; by_system: Record<string, number>; approved: number; pending: number; tax: number; discount: number };
export type WorkshopDetail = {
  job: WorkshopJob;
  requests: WorkshopRequest[];
  costs: CostBreakdown;
  history: { id: string; action: string; created_at: string; actor: string | null; metadata: { number?: number; note?: string; description?: string; bill_total?: { from: number; to: number } } }[];
  company: { name: string; address: string | null; phone: string | null };
  /** Other active users who can approve MRERs. 0 means the viewer may self-approve (flagged). */
  other_approvers: number;
};
export type ServiceVehicle = {
  id: string; registration_number: string; make: string; model: string; next_service_on: string | null; due_in: number | null; odometer_km: number | null;
  open_preventive: boolean; open_job_id: string | null; open_job_number: number | null; open_job_status: string | null; open_job_on: string | null;
  last_service_at: string | null; last_service_cost: string | null; last_service_km: number | null;
};
export type WorkshopIndex = {
  jobs: WorkshopJob[];
  next: number | null;
  counts: { planned: number; in_progress: number; review: number; completed: number; month_cost: number };
};

export const jobNumber = (number: number) => `JC-${String(number).padStart(5, "0")}`;
export const requestNumber = (number: number) => `MRER-${String(number).padStart(5, "0")}`;

/** Old category -> line type, so single-amount MRERs still fall in the right column. */
export const categoryLineType: Record<string, LineType> = { parts: "part", labor: "labour", external_service: "outside", other: "other" };
