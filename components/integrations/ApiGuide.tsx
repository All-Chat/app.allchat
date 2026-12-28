"use client";
/** Every address of the REST API with an example, from the same list the server uses (lib/rest-api.ts). */
import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { PLAIN_GROUPS, curlOf } from "@/lib/rest-api";

const COLOUR: Record<string, string> = { GET: "bg-sky-50 text-sky-800", POST: "bg-emerald-50 text-emerald-800", PUT: "bg-amber-50 text-amber-800", PATCH: "bg-amber-50 text-amber-800", DELETE: "bg-red-50 text-red-700" };

export default function ApiGuide({ base, Copy }: { base: string; Copy: React.ComponentType<{ value: string; multiline?: boolean }> }) {
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const groups = PLAIN_GROUPS.map((g) => ({ ...g, items: g.items.filter((e) => !q || `${g.title} ${e.m} ${e.path} ${e.what}`.toLowerCase().includes(q)) })).filter((g) => g.items.length);
  return (
    <div className="space-y-3">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input aria-label="Search the API" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search, e.g. template or campaign" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3.5 text-sm outline-none focus:border-emerald-400" />
      </label>
      {!groups.length && <p className="py-6 text-center text-sm text-slate-600">Nothing found.</p>}
      {groups.map((g) => (
        <details key={`${g.title}${q ? "-found" : ""}`} open={!!q} className="group rounded-2xl border border-slate-200">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
            {g.title}<span className="flex items-center gap-2 text-xs font-normal text-slate-600">{g.items.length}<ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
          </summary>
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {g.items.map((e, i) => (
              <details key={i} className="px-4 py-2.5">
                <summary className="flex cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden">
                  <span className={`mt-0.5 w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-bold ${COLOUR[e.m]}`}>{e.m}</span>
                  <span className="min-w-0"><code className="break-all text-[13px] text-slate-900">/api/v1{e.path}</code><span className="block text-xs text-slate-600">{e.what}</span></span>
                </summary>
                <div className="mt-3 space-y-2">
                  {e.q && <p className="text-xs text-slate-600">After the ? you can use: <code>{e.q.split(",").join(", ")}</code></p>}
                  <Copy multiline value={curlOf(base, e)} />
                </div>
              </details>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
