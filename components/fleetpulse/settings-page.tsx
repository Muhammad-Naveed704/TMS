"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SettingsWorkspace } from "./settings-workspace";

/** Reads ?tab= and ?user= so links (e.g. "My profile" in the topbar) open the right tab and profile. */
function FromUrl() {
  const params = useSearchParams();
  return <SettingsWorkspace key={params.get("tab") ?? "default"} initialTab={params.get("tab")} initialUserId={params.get("user")} />;
}

export function SettingsPage() {
  return <Suspense fallback={null}><FromUrl /></Suspense>;
}
