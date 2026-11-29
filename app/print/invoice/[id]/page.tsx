"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api-client";
import { PrintFrame } from "@/components/print/print-frame";
import { InvoiceSheet, type Invoice } from "@/components/print/documents";
import { SectionLoader } from "@/components/ui/app-loader";

/** Standalone invoice page (direct links); inside the app the invoice opens in a dialog instead. */
export default function InvoicePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { const t = setTimeout(async () => { try { setData(await api.get<Invoice>(`/api/print/invoice/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load invoice"); } }, 0); return () => clearTimeout(t); }, [id]);
  return <PrintFrame title={data ? `Invoice ${data.invoice_number}` : "Invoice"} hint="Print or Save as PDF (A4)">
    {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      : !data ? <SectionLoader message="Loading invoice" />
      : <InvoiceSheet data={data} />}
  </PrintFrame>;
}
