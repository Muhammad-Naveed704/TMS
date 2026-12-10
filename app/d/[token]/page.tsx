import type { Metadata } from "next";
import { connection } from "next/server";
import { publicBundle } from "@/lib/server/public-documents";
import { PublicDocuments, PublicDocumentsUnavailable } from "@/components/public/public-documents";

export const metadata: Metadata = {
  title: "Documents",
  // Shared by QR only: keep these pages out of search engines.
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/** Public page opened by scanning the QR on a bilty, invoice or payment receipt. */
export default async function PublicDocumentsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string | string[] }> }) {
  await connection();
  const { token } = await params;
  const { v } = await searchParams;
  const bundle = await publicBundle(decodeURIComponent(token));
  if (!bundle.ok) return <PublicDocumentsUnavailable reason={bundle.reason} />;
  // Plain JSON (dates as text), the same shape the print APIs return.
  return <PublicDocuments data={JSON.parse(JSON.stringify(bundle))} initialView={v === "receipt" ? "receipt" : undefined} />;
}
