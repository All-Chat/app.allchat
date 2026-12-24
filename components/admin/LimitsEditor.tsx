/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/** Admin panel → Limits: one simple line for each feature. */
import { useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { LIMIT_RESOURCE_DEFS } from "@/lib/limitResources";

type Limit = { max: number; period: string };
const PERIODS = [["unlimited", "No limit"], ["day", "a day"], ["month", "a month"], ["year", "a year"], ["total", "in total"]];
const GROUPS = [...new Set(LIMIT_RESOURCE_DEFS.map((d) => d.group))];

export default function LimitsEditor({ limits, usage, own, onChange, onReset, resetting }: {
  limits: Record<string, Limit>;
  usage: Record<string, { count?: number; resetAt?: string | null }>;
  /** Reseller panel: the most the reseller may give, or null */
  own: (key: string) => Limit | null;
  onChange: (key: string, field: "max" | "period", value: number | string) => void;
  onReset: (key: string) => void;
  resetting: boolean;
}) {
  const [q, setQ] = useState("");
  const [onlyLimited, setOnlyLimited] = useState(false);
  const find = q.trim().toLowerCase();
  const shown = LIMIT_RESOURCE_DEFS.filter((d) => (!find || `${d.label} ${d.group} ${d.description}`.toLowerCase().includes(find)) && (!onlyLimited || (limits[d.key]?.period || "unlimited") !== "unlimited"));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a feature, e.g. campaigns" aria-label="Find a feature" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20" />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={onlyLimited} onChange={(e) => setOnlyLimited(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Only with a limit</label>
      </div>
      {!shown.length && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{onlyLimited && !find ? "This user has no limits." : "No feature found."}</p>}
      {GROUPS.map((g) => {
        const rows = shown.filter((d) => d.group === g);
        if (!rows.length) return null;
        return (
          <div key={g} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm font-bold text-slate-700">{g}</p>
            <ul className="divide-y divide-slate-100">
              {rows.map((d) => {
                const l = limits[d.key] || { max: -1, period: "unlimited" };
                const free = l.period === "unlimited";
                const used = usage?.[d.key]?.count || 0;
                const most: Limit | null = own(d.key);
                const over = !!most && (free || l.max > most.max);
                const full = !free && used >= l.max;
                return (
                  <li key={d.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-sm font-semibold text-slate-900">{d.label}</p>
                      <p className="text-xs text-slate-500">{d.description}</p>
                      {most && <p className={`text-xs font-medium ${over ? "text-red-600" : "text-slate-400"}`}>You can give up to {most.max} {PERIODS.find(([id]) => id === most.period)?.[1]}</p>}
                    </div>
                    <p className={`flex items-center gap-1 text-xs tabular-nums ${full ? "font-semibold text-red-600" : "text-slate-500"}`}>
                      Used {used}{free ? "" : ` of ${l.max}`}
                      {used > 0 && <button onClick={() => onReset(d.key)} disabled={resetting} title="Start counting from 0 again" aria-label={`Reset the count of ${d.label}`} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"><RotateCcw size={13} /></button>}
                    </p>
                    <div className="flex items-center gap-2">
                      {!free && <input type="number" min="0" aria-label={`Limit for ${d.label}`} value={l.max} onChange={(e) => onChange(d.key, "max", parseInt(e.target.value) || 0)} className={`w-24 rounded-lg border px-3 py-2 text-sm font-bold outline-none focus:border-emerald-400 ${over ? "border-red-400 text-red-700" : "border-slate-200 text-slate-900"}`} />}
                      <select aria-label={`How often, ${d.label}`} value={l.period} onChange={(e) => onChange(d.key, "period", e.target.value)} className={`w-28 rounded-lg border px-2.5 py-2 text-sm outline-none focus:border-emerald-400 ${free ? "border-slate-200 text-slate-500" : "border-emerald-300 bg-emerald-50 font-semibold text-emerald-800"}`}>
                        {PERIODS.filter(([id]) => !most || id !== "unlimited" || free).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
