import type { Metadata } from "next";
import { Geist, Geist_Mono, Noto_Nastaliq_Urdu } from "next/font/google";
import { AppShell } from "@/components/layout/app-shell";
import { AuthProvider } from "@/components/auth/auth-provider";
import { LanguageProvider } from "@/components/i18n/language-provider";
import { LanguageToaster } from "@/components/layout/language-toaster";
import { ThemeProvider, themeScript } from "@/components/theme/theme-provider";
import "./globals.css";

// English: Geist.
const geist = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });
// Urdu (Nastaleeq) is used when the user switches the app to اردو.
const urdu = Noto_Nastaliq_Urdu({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-urdu", display: "swap" });

export const metadata: Metadata = {
  title: { default: "FleetPulse TMS + CRM", template: "%s · FleetPulse" },
  description: "Enterprise transport operations, fleet intelligence and logistics control tower.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      {/* Sets the dark theme before the first paint (see the Next.js "Preventing Flash" guide). */}
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body suppressHydrationWarning className={`${geist.variable} ${geistMono.variable} ${urdu.variable}`}>
        <LanguageProvider><ThemeProvider><AuthProvider><AppShell>{children}</AppShell></AuthProvider><LanguageToaster /></ThemeProvider></LanguageProvider>
      </body>
    </html>
  );
}
