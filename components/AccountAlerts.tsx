"use client";

/** Alerts at the top of every page: low balance, a problem with a WhatsApp number, a rejected template (lib/alerts.ts). */
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { AlertTriangle, Bell, X } from "lucide-react";

type Alert = { _id: string; title: string; text: string; link: string; level: "warning" | "danger" | "good" };

/** Pages without the side menu */
const PLAIN = ["/signup", "/download", "/f/", "/privacy", "/terms", "/acceptable-use", "/reseller-agreement", "/meta-data-deletion", "/connect-whatsapp", "/onboarding"];

export default function AccountAlerts() {
  const { data: session, status } = useSession();
  const pathname = usePathname() || "/";
  const userId = (session?.user as { id?: string } | undefined)?.id;
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [open, setOpen] = useState(false);
  const hidden = status !== "authenticated" || pathname === "/" || PLAIN.some((p) => pathname.startsWith(p));

  const load = useCallback(async () => {
    try {
      const d = await (await fetch("/api/alerts", { cache: "no-store" })).json();
      if (d.success && Array.isArray(d.alerts)) setAlerts(d.alerts);
    } catch {
      /* the next look tries again */
    }
  }, []);
  useEffect(() => {
    if (hidden || !userId) return;
    const first = setTimeout(load, 0);
    const t = setInterval(() => !document.hidden && load(), 45_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [hidden, userId, load]);

  if (hidden || !alerts.length) return null;
  const close = async (id: string) => {
    setAlerts((a) => a.filter((x) => x._id !== id));
    await fetch("/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dismiss: id }) }).catch(() => {});
  };
  return (
    <div className="md:pl-64" role="status">
      {(open ? alerts : alerts.slice(0, 1)).map((a, i) => (
        <div key={a._id} className={`flex items-start gap-2.5 border-b px-4 py-2 text-xs ${a.level === "danger" ? "border-red-200 bg-red-50 text-red-900" : a.level === "good" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          {a.level === "good" ? <Bell size={15} className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
          <p className="min-w-0 flex-1">
            <b>{a.title}.</b> {a.text}{" "}
            {a.link && <a href={a.link} className="font-bold underline">Open</a>}
            {i === 0 && alerts.length > 1 && <button onClick={() => setOpen(!open)} className="ml-2 font-bold underline">{open ? "Show less" : `${alerts.length - 1} more`}</button>}
          </p>
          <button onClick={() => close(a._id)} aria-label="Close alert" className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100"><X size={15} /></button>
        </div>
      ))}
    </div>
  );
}
