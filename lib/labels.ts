/**
 * Plain-English labels for status codes stored in the database.
 * The database keeps its codes (in_transit, on_route, ...); screens show these words instead.
 */
export const LABELS = {
  shipment: { pending: "Waiting for truck", assigned: "Truck assigned", in_transit: "On the way", delayed: "Late", delivered: "Delivered", cancelled: "Cancelled" },
  load: { planned: "Planned", in_transit: "On trip", completed: "Completed", cancelled: "Cancelled" },
  vehicle: { available: "Available", on_route: "On trip", maintenance: "In workshop", offline: "Out of service" },
  driver: { available: "Available", driving: "Driving", off_duty: "Off duty", suspended: "Blocked" },
  invoice: { draft: "Draft (not sent)", sent: "Sent", partial: "Part paid", paid: "Paid", overdue: "Overdue", void: "Cancelled" },
  expense: { paid: "Paid", pending: "Waiting for approval", rejected: "Rejected" },
  maintenance: { scheduled: "Scheduled", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" },
  priority: { normal: "Normal", high: "High", critical: "Urgent" },
  severity: { low: "Low", medium: "Medium", high: "High", critical: "Very serious" },
  incidentStatus: { open: "Open", investigating: "Checking", resolved: "Closed" },
  incidentType: { accident: "Accident", breakdown: "Breakdown", traffic_violation: "Challan (traffic fine)", cargo_damage: "Goods damaged", theft: "Theft", other: "Other" },
  user: { active: "Active", invited: "Not joined yet", suspended: "Blocked" },
  payment: { to_pay: "Receiver pays", paid: "Paid at booking", on_account: "Credit (bill later)" },
  payMethod: { cash: "Cash", bank: "Bank transfer", cheque: "Cheque", online: "Online (Easypaisa / JazzCash)" },
} as const;

export type LabelKind = keyof typeof LABELS;

/** Readable label for a status code, e.g. label("shipment", "in_transit") → "On the way". */
export function label(kind: LabelKind, value: string | null | undefined): string {
  if (!value) return "";
  const map = LABELS[kind] as Record<string, string>;
  return map[value] ?? value.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Dropdown options built from a label map, in the order given (or all codes). */
export function labelOptions(kind: LabelKind, codes?: readonly string[]) {
  const map = LABELS[kind] as Record<string, string>;
  return (codes ?? Object.keys(map)).map((value) => ({ value, label: map[value] ?? value }));
}
