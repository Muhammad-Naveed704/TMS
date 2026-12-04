import { CRMResourcePage } from "@/components/fleetpulse/crm-resource-page";
import Link from "next/link";

export default function Page() {
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Link href="/maintenance/workshop" className="inline-flex h-10 items-center rounded-xl bg-[#0f5448] px-4 text-sm font-semibold text-white hover:bg-[#0b453b]">
          Workshop operations
        </Link>
      </div>
      <CRMResourcePage resource="maintenance" />
    </div>
  );
}
