export const jobKinds = ["corrective", "preventive"] as const;
export const jobPriorities = ["normal", "high", "critical"] as const;
export const jobStatuses = ["planned", "in_progress", "completed", "cancelled"] as const;
export const requestCategories = ["parts", "labor", "external_service", "other"] as const;

export type JobStatus = (typeof jobStatuses)[number];
export type WorkshopJob = {
  id: string; number: number; vehicle_id: string; registration_number: string;
  title: string; scope: string; kind: (typeof jobKinds)[number];
  priority: (typeof jobPriorities)[number]; status: JobStatus; scheduled_on: string;
  actual_cost: number | null; completion_notes: string | null; closed_at: string | null;
  approved: number; pending: number;
};
export type WorkshopRequest = {
  id: string; number: number; category: (typeof requestCategories)[number]; description: string; vendor: string | null;
  amount: number; status: "pending" | "approved" | "rejected" | "withdrawn"; requested_by: string | null;
  requester: string | null; reviewer: string | null; decision_note: string | null;
};
export type WorkshopDetail = {
  job: WorkshopJob;
  requests: WorkshopRequest[];
  history: { id: string; action: string; created_at: string; actor: string | null; metadata: { number?: number; note?: string } }[];
};
export type ServiceVehicle = { id: string; registration_number: string; make: string; model: string; next_service_on: string | null; due_in: number | null; open_preventive: boolean };
export type WorkshopIndex = {
  jobs: WorkshopJob[];
  next: number | null;
  counts: { planned: number; in_progress: number; review: number; completed: number };
};

export const jobNumber = (number: number) => `JC-${String(number).padStart(5, "0")}`;
export const requestNumber = (number: number) => `MRER-${String(number).padStart(5, "0")}`;
