/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Sheet Reports landing page (no campaign picked yet): lists the sheet campaigns
 * to open a single report, with the Single / All combined switch.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, Search, Loader2, FileSpreadsheet, ChevronRight, PlusCircle } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import { ReportTabs } from "./ReportViewSwitch";

const STATUS_STYLE: Record<string, string> = {
  running: "bg-emerald-100 text-emerald-700",
  completed: "bg-slate-100 text-slate-600",
  scheduled: "bg-sky-100 text-sky-700",
  stopped: "bg-amber-100 text-amber-700",
  failed: "bg-red-100 text-red-700",
  saved: "bg-slate-100 text-slate-500",
};

export default function SheetReportPicker() {
  const [campaigns, setCampaigns] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch("/api/sheet-campaigns/list", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) throw new Error(d.error || "Couldn't load sheet campaigns");
        setCampaigns(d.campaigns || []);
      })
      .catch((e) => {
        setError(e.message);
        setCampaigns([]);
      });
  }, []);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (campaigns || []).filter((c) => !term || `${c.name} ${c.templateName || ""}`.toLowerCase().includes(term));
  }, [campaigns, q]);

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 p-4 sm:p-6 lg:p-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
                <BarChart3 className="text-emerald-600" /> Sheet Campaign Reports
              </h1>
              <p className="mt-1 text-sm text-slate-500">Pick a sheet campaign to see its report, or see all of them combined.</p>
            </div>
            <ReportTabs active="single" />
          </header>

          <div className="relative max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search sheet campaigns…"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          {campaigns === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-emerald-600" /></div>
          ) : campaigns.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-500"><FileSpreadsheet size={26} /></div>
              <h3 className="mb-1 text-lg font-bold text-slate-900">No sheet campaigns yet</h3>
              <p className="mb-5 text-sm text-slate-500">Reports appear here once you create a campaign from a Google Sheet.</p>
              <Link href="/dashboard/sheet-sync-campaign" className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white"><PlusCircle size={16} /> Create Sheet Campaign</Link>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {list.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No campaigns match “{q}”.</p>}
              <ul className="divide-y divide-slate-100">
                {list.map((c) => (
                  <li key={c._id}>
                    <Link href={`/dashboard/sheet-sync-reports?id=${c._id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><FileSpreadsheet size={18} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{c.name}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {c.templateName ? `Template: ${c.templateName}` : "No template"}
                          {c.createdAt ? ` · ${new Date(c.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` : ""}
                        </span>
                      </span>
                      {c.status && (
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[c.status] || "bg-slate-100 text-slate-600"}`}>{c.status}</span>
                      )}
                      <ChevronRight size={16} className="text-slate-300" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/** Dropdown to jump between sheet campaign reports (used on a single report). */
export function SheetCampaignSelect({ currentId }: { currentId: string }) {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  useEffect(() => {
    fetch("/api/sheet-campaigns/list", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setCampaigns(d.campaigns || []))
      .catch(() => {});
  }, []);
  if (campaigns.length < 2) return null;
  return (
    <select
      value={currentId}
      onChange={(e) => (window.location.href = `/dashboard/sheet-sync-reports?id=${e.target.value}`)}
      aria-label="Switch sheet campaign"
      className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 sm:w-72"
    >
      {campaigns.map((c) => (
        <option key={c._id} value={c._id}>{c.name}{c.status ? ` · ${c.status}` : ""}</option>
      ))}
    </select>
  );
}
