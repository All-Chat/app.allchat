"use client";

// Admin Panel → Integrations: allow or block each integration app for one customer.
// `locked` = blocked for the reseller itself, so it can't be allowed for its customers.

import { Lock } from "lucide-react";
import { CONTROLLED_APPS } from "@/lib/integration-apps";

export default function IntegrationAppsEditor({
  value,
  onChange,
  locked = [],
}: {
  value: string[];
  onChange: (next: string[]) => void;
  locked?: string[];
}) {
  const groups = Array.from(new Set(CONTROLLED_APPS.map((a) => a.group)));
  const blocked = new Set([...value, ...locked]);
  const set = (id: string, block: boolean) => onChange(block ? Array.from(new Set([...value, id])) : value.filter((x) => x !== id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onChange([])} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
          Allow all
        </button>
        <button type="button" onClick={() => onChange(CONTROLLED_APPS.map((a) => a.id))} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
          Block all
        </button>
        <span className="self-center text-xs text-slate-400">
          {CONTROLLED_APPS.length - blocked.size} of {CONTROLLED_APPS.length} allowed
        </span>
      </div>
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{g}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {CONTROLLED_APPS.filter((a) => a.group === g).map((a) => {
              const isLocked = locked.includes(a.id);
              const on = !blocked.has(a.id);
              return (
                <div key={a.id} className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${on ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-white"}`}>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                    {isLocked && <Lock size={12} className="text-slate-400" />}
                    {a.name}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    disabled={isLocked}
                    title={isLocked ? "Blocked for your account by AllChat" : on ? "Allowed: click to block" : "Blocked: click to allow"}
                    onClick={() => set(a.id, on)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? "bg-emerald-500" : "bg-slate-300"}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
