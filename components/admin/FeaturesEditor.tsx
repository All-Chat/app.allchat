"use client";

/** Admin and reseller panel → Features: a switch for each feature, and its limits when you open it. */
import { useState } from "react";
import { ChevronDown, RotateCcw, Search } from "lucide-react";
import { FEATURE_GROUPS, featureState, switchFeature, type Access, type Feature, type Limit } from "@/lib/feature-list";
import { firstLimit, LIMIT_RESOURCE_DEFS } from "@/lib/limitResources";

const PERIODS = [["unlimited", "No limit"], ["day", "a day"], ["month", "a month"], ["year", "a year"], ["total", "in total"]];
const DEFS = Object.fromEntries(LIMIT_RESOURCE_DEFS.map((d) => [d.key, d]));
const words = (l: Limit) => `${l.max} ${PERIODS.find(([id]) => id === l.period)?.[1] || ""}`;

export default function FeaturesEditor({ access, usage, most, notMine, onChange, onReset, resetting }: {
  access: Access;
  usage: Record<string, { count?: number }>;
  /** Reseller panel: the most the reseller may give, or null */
  most: (key: string) => Limit | null;
  /** Reseller panel: pages the reseller does not have */
  notMine: string[];
  onChange: (next: Access) => void;
  onReset: (key: string) => void;
  resetting: boolean;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const find = q.trim().toLowerCase();
  const fits = (f: Feature) => !find || `${f.label} ${f.what} ${f.limits.map((k) => DEFS[k]?.label).join(" ")}`.toLowerCase().includes(find);
  const setLimit = (key: string, l: Limit) => onChange({ ...access, limits: { ...access.limits, [key]: l } });
  const groups = FEATURE_GROUPS.map((g) => ({ ...g, features: g.features.filter(fits) })).filter((g) => g.features.length);
  return (
    <div className="space-y-4">
      <div className="relative">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a feature, e.g. campaigns" aria-label="Find a feature" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm" />
      </div>
      {!groups.length && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">No feature found.</p>}
      {groups.map((g) => (
        <section key={g.label} className="rounded-2xl border border-slate-200 bg-white">
          <h3 className="px-4 pb-1 pt-4 text-sm font-bold text-slate-900">{g.label}</h3>
          <ul className="divide-y divide-slate-100">
            {g.features.map((f) => {
              const state = featureState(f, access), on = state !== "off";
              const missing = f.links.length > 0 && f.links.every((l) => notMine.includes(l));
              const limited = f.limits.filter((k) => (access.limits[k]?.period || "unlimited") !== "unlimited");
              const show = open === f.id && on && f.limits.length > 0;
              const line = missing ? "Not in your own account" : state === "part" ? "Some pages are off" : on && limited.length ? (limited.length === 1 ? `${DEFS[limited[0]].label}: ${words(access.limits[limited[0]])}` : `${limited.length} limits set`) : "";
              return (
                <li key={f.id} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <button type="button" role="switch" aria-checked={on} aria-label={f.label} disabled={missing} onClick={() => onChange(switchFeature(f, access, state !== "on", most))} className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50 ${state === "on" ? "bg-emerald-600" : state === "part" ? "bg-amber-500" : "bg-slate-400"}`}><span className={`ac-knob h-5 w-5 rounded-full shadow transition-transform ${on ? "translate-x-5" : ""}`} /></button>
                    <div className="min-w-0 flex-1"><p className={`text-sm font-semibold ${on ? "text-slate-900" : "text-slate-500"}`}>{f.label}</p><p className="text-xs text-slate-600">{f.what}</p>{line && <p className={`text-xs font-semibold ${state === "part" || missing ? "text-amber-700" : "text-emerald-700"}`}>{line}</p>}</div>
                    {on && !missing && f.limits.length > 0 && <button type="button" aria-expanded={show} onClick={() => setOpen(show ? "" : f.id)} className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Limits <ChevronDown size={14} className={`transition-transform ${show ? "rotate-180" : ""}`} /></button>}
                  </div>
                  {show && (
                    <ul className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3 sm:ml-14">
                      {f.limits.map((k) => {
                        const l = access.limits[k] || firstLimit(k), free = l.period === "unlimited", used = usage?.[k]?.count || 0, top = most(k), over = !!top && (free || l.max > top.max);
                        return (
                          <li key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <div className="min-w-0 flex-1 basis-48"><p className="text-sm font-semibold text-slate-800">{DEFS[k].label}</p><p className="text-xs text-slate-600">{DEFS[k].description}</p>
                              <p className="flex items-center gap-1 text-xs text-slate-600">Used {used}{used > 0 && <button type="button" onClick={() => onReset(k)} disabled={resetting} title="Start counting from 0 again" aria-label={`Start the count of ${DEFS[k].label} from 0 again`} className="rounded p-1 hover:bg-slate-200 disabled:opacity-40"><RotateCcw size={12} /></button>}</p>
                              {top && <p className={`text-xs font-semibold ${over ? "text-red-700" : "text-slate-600"}`}>You can give up to {words(top)}</p>}
                            </div>
                            <div className="flex items-center gap-2">
                              {!free && <input type="number" min="0" aria-label={`How many, ${DEFS[k].label}`} value={l.max} onChange={(e) => setLimit(k, { ...l, max: Math.max(0, parseInt(e.target.value) || 0) })} className={`w-24 rounded-lg border bg-white px-3 py-2 text-sm font-bold ${over ? "border-red-400 text-red-700" : "border-slate-200 text-slate-900"}`} />}
                              <select aria-label={`How often, ${DEFS[k].label}`} value={l.period} onChange={(e) => setLimit(k, { period: e.target.value, max: e.target.value === "unlimited" ? -1 : l.max < 0 ? top?.max || 10 : l.max })} className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800">{PERIODS.filter(([id]) => !top || id !== "unlimited" || free).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
