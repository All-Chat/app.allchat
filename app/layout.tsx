import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import { getServerSession } from "next-auth";

import "./global.css";

import Navbar from "@/components/Navbar";
import Splash from "@/components/Splash";
import Providers from "@/components/Providers";
import Toasts from "@/components/Toasts";
import { BrandProvider } from "@/components/BrandProvider";
import Chatbot from "@/components/Chatbot";
import AccountAlerts from "@/components/AccountAlerts";
import ReminderCenter from "@/components/ReminderCenter";
import LiveAlerts from "@/components/live/LiveAlerts";
import TermsGate from "@/components/TermsGate";
import { RouteProgress, BackToTop, NetworkStatus } from "@/components/AppChrome";
import { authOptions } from "@/lib/auth";
import { brandCss } from "@/lib/brand";
import { hostFromHeaders, resolveBrand } from "@/lib/whitelabel";

const inter = Inter({ subsets: ["latin"] });

/** Brand for this request: the custom domain's brand, else the signed-in user's, else AllChat. */
async function getRequestBrand() {
  const host = hostFromHeaders(await headers());
  const session = await getServerSession(authOptions).catch(() => null);
  const userId = ((session?.user as { id?: string } | undefined)?.id) || null;
  return resolveBrand(host, userId);
}

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getRequestBrand();
  const icon = brand.faviconUrl || "/icon.png";
  return {
    title: {
      default: brand.isWhiteLabel ? brand.appTitle : "All Chat CRM - WhatsApp Automation",
      template: `%s | ${brand.appTitle}`,
    },
    description: brand.isWhiteLabel
      ? `${brand.name} — WhatsApp marketing and CRM`
      : "Automate WhatsApp Marketing with AI Powered CRM",
    // Closed for Google unless a page opens itself with pageMeta (lib/seo.ts)
    robots: { index: false, follow: false },
    icons: { icon, apple: "/api/app-icon?size=180" },
    appleWebApp: { capable: true, title: brand.name, statusBarStyle: "default" },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brand = await getRequestBrand();
  const css = brandCss(brand);

  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.className} antialiased`}>
        {/* Recolors the app to the white label brand color (empty for the default brand) */}
        {css && <style id="brand-theme" dangerouslySetInnerHTML={{ __html: css }} />}
        {!brand.isWhiteLabel && <Splash />}
        <BrandProvider brand={brand}>
          <Providers>
            <RouteProgress />

            <Toasts />

            <Navbar />

            <AccountAlerts />

            {children}

            {!(brand.isWhiteLabel && brand.hideChatbot) && <Chatbot />}

            <ReminderCenter />

            <LiveAlerts />

            <TermsGate />

            <BackToTop />

            <NetworkStatus />
          </Providers>
        </BrandProvider>
      </body>
    </html>
  );
}
