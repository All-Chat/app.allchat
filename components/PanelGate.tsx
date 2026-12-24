"use client";

/** Asks for the panel password of a reseller or main account, when the AllChat admin has set one. */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import AdminGate from "@/components/admin/AdminGate";

export default function PanelGate({ children }: { children: React.ReactNode }) {
  const [needed, setNeeded] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/panel/unlock", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setNeeded(!!d.needed))
      .catch(() => setNeeded(false)); // the server still refuses a locked panel
  }, []);
  if (needed === null) return <div className="flex min-h-screen items-center justify-center bg-slate-50"><Loader2 className="animate-spin text-slate-400" aria-label="Loading" /></div>;
  return needed ? <AdminGate endpoint="/api/panel/unlock">{children}</AdminGate> : <>{children}</>;
}
