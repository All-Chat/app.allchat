"use client";

/** The current plan and its end date, on top of every section in Settings. */
import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";

type Current = { id: string; name: string; expiry: string | null; active: boolean };

const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);

export default function PlanBar({ version, hidden, onOpen }: { version: number; hidden?: boolean; onOpen: () => void }) {
  const [d, setD] = useState<{ access: string; current: Current | null; auto?: { total: number; nextAt: string; problem: boolean } | null } | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/plans", { cache: "no-store" }).then((r) => r.json()).then((x) => on && x.success && setD(x)).catch(() => {});
    return () => {
      on = false;
    };
  }, [version]);
  if (hidden || !d?.current) return null;
  const { id, name, expiry } = d.current;
  const left = expiry ? daysLeft(expiry) : null;
  // With auto-pay nothing has to be done
  const auto = d.auto && !d.auto.problem;
  const soon = left !== null && left <= 15 && !auto;
  const demo = id === "trial";
  return (
    <div className={`mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border p-4 ${soon ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <CalendarClock size={22} className={soon ? "text-amber-700" : "text-emerald-600"} />
      <p className="min-w-0 flex-1 basis-52 text-sm text-slate-600">
        <b className="mr-2 text-base text-slate-900">{name ? (demo ? name : `${name} plan`) : "Your plan"}</b>
        {!expiry ? "No end date" : left! <= 0 ? "Ended" : `Until ${new Date(expiry).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" })} · ${left} ${left === 1 ? "day" : "days"} left`}{auto ? " · renews by itself" : ""}
      </p>
      {d.access === "show" && <button type="button" onClick={onOpen} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">{auto ? "See plan" : demo ? "Choose a plan" : "Renew or upgrade"}</button>}
    </div>
  );
}
