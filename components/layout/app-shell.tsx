"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./sidebar";
import { cn } from "@/lib/utils";
import { Topbar } from "./topbar";
import { useAuth } from "@/components/auth/auth-provider";
import { AppLoader } from "@/components/ui/app-loader";
import { useT } from "@/components/i18n/language-provider";

const routePermissions: Array<{ prefix: string; anyOf: string[] }> = [
  { prefix: "/shipments", anyOf: ["nav.shipments"] },
  { prefix: "/tracking", anyOf: ["nav.tracking"] },
  { prefix: "/routes", anyOf: ["nav.routes"] },
  { prefix: "/fleet", anyOf: ["nav.fleet"] },
  { prefix: "/drivers", anyOf: ["nav.drivers"] },
  { prefix: "/clients", anyOf: ["nav.clients"] },
  { prefix: "/maintenance", anyOf: ["nav.maintenance"] },
  { prefix: "/expenses", anyOf: ["nav.expenses"] },
  { prefix: "/invoices", anyOf: ["nav.invoices"] },
  { prefix: "/analytics", anyOf: ["nav.analytics"] },
  { prefix: "/profit", anyOf: ["nav.profit"] },
  { prefix: "/compliance", anyOf: ["nav.compliance"] },
  { prefix: "/import", anyOf: ["data.import"] },
  { prefix: "/", anyOf: ["nav.control_tower"] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  // Computer screens: the menu starts as an icon bar after every sign-in or page load; ☰ opens it.
  const [collapsed, setCollapsed] = useState(true);
  const toggleCollapsed = () => setCollapsed((value) => !value);
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const t = useT();
  // /platform is the application owner console: its own login and layout, no tenant shell.
  const platformRoute = pathname.startsWith("/platform");
  // /d/<token>: documents opened by scanning a QR code (no sign-in, when the company allows it).
  const publicRoute = ["/login", "/forgot-password", "/reset-password"].includes(pathname) || platformRoute || pathname.startsWith("/d/");
  useEffect(() => {
    if (!loading && !user && !publicRoute) router.replace("/login");
  }, [loading, user, publicRoute, router]);
  // Company rule: Super Admins must turn on two-step login before using the app.
  const mustSetUpTwoStep = Boolean(user?.twoFactorRequired) && !publicRoute;
  useEffect(() => {
    if (mustSetUpTwoStep && pathname !== "/settings") router.replace("/settings?tab=two-factor");
  }, [mustSetUpTwoStep, pathname, router]);
  if (platformRoute) return <>{children}</>;
  if (publicRoute) return <>{children}</>;
  if (loading || !user)
    return (
      <AppLoader message="Opening FleetPulse" />
    );
  // Print pages (bilty / invoice) need a signed-in user but no sidebar or topbar.
  if (pathname.startsWith("/print")) return <>{children}</>;
  const routeRule = routePermissions.find((rule) =>
    rule.prefix === "/" ? pathname === "/" : pathname.startsWith(rule.prefix),
  );
  const authorized =
    !routeRule ||
    routeRule.anyOf.some((permission) => user.permissions.includes(permission));
  return (
    <div className="min-h-screen">
      <Sidebar
        mobileOpen={mobileOpen}
        closeMobile={() => setMobileOpen(false)}
        user={user}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
      />
      <div className={cn("transition-[padding] duration-300", collapsed ? "lg:ps-[72px]" : "lg:ps-[260px]")}>
        <Topbar onMenu={() => setMobileOpen(true)} user={user} />
        {/* Every page uses the full width (no centred max width), like Shipments. */}
        <main className="w-full max-w-none p-4 sm:p-6 lg:px-5 lg:py-7">
          {authorized ? (
            children
          ) : (
            <section className="mx-auto mt-16 max-w-xl rounded-[18px] border border-(--fp-ln-dce8e3) bg-surface p-8 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-xl bg-orange-50 text-xl">
                🔒
              </div>
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-(--fp-tx-123f36)">
                {t("No access")}
              </h1>
              <p className="mt-2 text-sm leading-6 text-(--fp-tx-6e8880)">
                {t("Your role does not have access to this page. Ask a Super Admin to turn it on in Settings → Team & roles.")}
              </p>
              <button
                onClick={() => router.push("/")}
                className="mt-5 h-10 rounded-lg bg-(--fp-bg-0f5448) px-5 text-sm font-semibold text-white"
              >
                {t("Back to dashboard")}
              </button>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
