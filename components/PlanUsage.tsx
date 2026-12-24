"use client";

/** Settings → Plan: what the plan allows and how much of it is used. */
import { useEffect, useState } from "react";
import { LIMIT_RESOURCE_DEFS } from "@/lib/limitResources";

type Entry = { limit: { max: number; period: string }; usage: { count: number } };
const PER: Record<string, string> = { day: "a day", month: "a month", year: "a year", total: "in total" };

export default function PlanUsage({ version }: { version: number }) {
  const [limits, setLimits] = useState<Record<string, Entry> | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/user/limits", { cache: "no-store" }).then((r) => r.json()).then((d) => on && setLimits(d.limits || d.data || null)).catch(() => {});
    return () => {
      on = false;
    };
  }, [version]);
  if (!limits) return null;
  const rows = LIMIT_RESOURCE_DEFS.map((r) => ({ ...r, e: limits[r.key] })).filter((r) => r.e);
  const free = (e: Entry) => e.limit.period === "unlimited" || Number(e.limit.max) === -1;
  const counted = rows.filter((r) => !free(r.e) && r.e.limit.max > 0), open = rows.filter((r) => free(r.e)), closed = rows.filter((r) => !free(r.e) && r.e.limit.max === 0);
  const chips = (list: typeof rows, tone: string) => <ul className="mt-2 flex flex-wrap gap-1.5">{list.map((r) => <li key={r.key} title={r.description} className={`rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{r.label}</li>)}</ul>;
  return (
    <div className="ac-card mt-4 p-5 sm:p-6">
      <h3 className="font-bold text-slate-900">What you can use</h3>
      {counted.length > 0 && (
        <ul className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {counted.map((r) => {
            const part = Math.min(100, Math.round((r.e.usage.count / r.e.limit.max) * 100));
            return (
              <li key={r.key} className="text-sm">
                <p className="flex justify-between gap-3"><span className="font-semibold text-slate-800">{r.label}</span><span className="tabular-nums text-slate-600">{r.e.usage.count} of {r.e.limit.max} {PER[r.e.limit.period]}</span></p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${part >= 100 ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${part}%` }} /></div>
              </li>
            );
          })}
        </ul>
      )}
      {open.length > 0 && <><p className="mt-5 text-sm font-semibold text-slate-700">Without a limit</p>{chips(open, "bg-emerald-50 text-emerald-800")}</>}
      {closed.length > 0 && <><p className="mt-5 text-sm font-semibold text-slate-700">Not in your plan</p>{chips(closed, "bg-slate-100 text-slate-600")}</>}
    </div>
  );
}
