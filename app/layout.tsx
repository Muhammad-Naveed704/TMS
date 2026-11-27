import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { AuthProvider } from "@/components/auth/auth-provider";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "FleetPulse TMS + CRM", template: "%s · FleetPulse" },
  description: "Enterprise transport operations, fleet intelligence and logistics control tower.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geist.variable} ${geistMono.variable}`}>
        <AuthProvider><AppShell>{children}</AppShell></AuthProvider>
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
