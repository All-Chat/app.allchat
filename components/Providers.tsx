"use client";

import { usePathname } from "next/navigation";
import { SessionProvider } from "next-auth/react";
import LoginWatch from "@/components/LoginWatch";
import { ThemeProvider } from "next-themes";

/** Pages that customers and visitors see always stay light, with the colours chosen for them. */
const PUBLIC = /^\/($|signup|download|f\/|s\/|terms|privacy|acceptable-use|reseller-agreement|meta-data-deletion|connect-whatsapp|onboarding|smart-qr\/[^/]+\/counter)/;

export default function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  return (
    <SessionProvider>
      <LoginWatch />
      {/* Light until someone chooses dark. A new name for the saved choice: an old "dark" from the first version is not used. */}
      <ThemeProvider attribute="class" storageKey="ac-look" defaultTheme="light" forcedTheme={PUBLIC.test(pathname) ? "light" : undefined} enableSystem={false} disableTransitionOnChange>
        {children}
      </ThemeProvider>
    </SessionProvider>
  );
}
