"use client";

import { useEffect, useState } from "react";
import { Clock3, RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";
import { useT } from "@/components/i18n/language-provider";

type Activity = { id: string; action: string; actor_name: string; created_at: string };
const actionLabels: Record<string, string> = {
  "invoice.created": "Invoice created",
  "invoice.updated": "Invoice updated",
  "invoice.sent": "Invoice marked as sent",
  "invoice.paid": "Invoice paid",
  "invoice.void": "Invoice cancelled",
  "invoice.payment_received": "Payment received",
  "invoice.payment_removed": "Payment removed",
  "shipment.created": "Booking created",
  "shipment.updated": "Booking updated",
  "shipment.cancelled": "Booking cancelled",
  "shipment.assigned": "Truck assigned",
  "shipment.added_to_load": "Added to trip",
  "shipment.in_transit": "Trip started",
  "shipment.delivered": "Delivery completed",
  "shipment.charges_updated": "Transport charges updated",
  "expense.created": "Expense added",
  "expense.updated": "Expense edited",
  "expense.paid": "Marked as paid",
  "expense.pending": "Sent back for approval",
  "expense.rejected": "Expense rejected",
  "expense.slip_uploaded": "Slip uploaded",
  "expense.slip_removed": "Slip removed",
  "incident.created": "Problem reported",
  "incident.updated": "Problem updated",
  "incident.open": "Marked as open",
  "incident.investigating": "Marked as checking",
  "incident.resolved": "Marked as closed",
};

export function ActivityHistory({ entity, id }: { entity: "invoice" | "shipment" | "expense" | "incident"; id: string }) {
  const t = useT();
  const [rows, setRows] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    api.get<Activity[]>(`/api/activity/${entity}/${encodeURIComponent(id)}`)
      .then((result) => { if (alive) setRows(result); })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [entity, id]);
  return <section className="rounded-[18px] border border-(--fp-ln-dce8e3) bg-surface p-5">
    <h3 className="flex items-center gap-2 text-sm font-bold text-(--fp-tx-153d34)"><Clock3 size={16} />{t("Activity history")}</h3>
    {loading ? <p className="mt-4 flex items-center gap-2 text-xs text-(--fp-tx-789088)"><RefreshCw size={13} className="animate-spin" />{t("Loading activity")}</p>
      : error ? <p className="mt-4 text-xs text-(--fp-tx-a14437)">{t("Activity could not be loaded")}</p>
      : rows.length ? <ol className="mt-4 divide-y divide-(--fp-ln-edf2ef)">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
        <div><p className="text-sm font-semibold text-(--fp-tx-31584f)">{t(actionLabels[row.action] ?? row.action.replaceAll(/[._]/g, " "))}</p><p className="mt-0.5 text-xs text-(--fp-tx-789088)">{row.actor_name}</p></div>
        <time dateTime={row.created_at} className="text-xs tabular-nums text-(--fp-tx-789088)">{new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(row.created_at))}</time>
      </li>)}</ol>
      : <p className="mt-4 text-xs text-(--fp-tx-789088)">{t("No activity recorded yet.")}</p>}
  </section>;
}
