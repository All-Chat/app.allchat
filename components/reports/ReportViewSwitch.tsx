"use client";

/**
 * Lets a report page show either its normal single-campaign report or the
 * "All campaigns combined" report (?view=combined).
 */
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BarChart3, Layers } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import CombinedReport from "./CombinedReport";

type ReportType = "campaigns" | "drip" | "sheet";

const TITLES: Record<ReportType, string> = {
  campaigns: "Campaign Reports",
  drip: "Drip Campaign Reports",
  sheet: "Sheet Campaign Reports",
};

/** Two-tab switch: Single campaign | All combined. */
export function ReportTabs({ active, singleHref, className = "" }: { active: "single" | "combined"; singleHref?: string; className?: string }) {
  const pathname = usePathname();
  const base = "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors";
  return (
    <div className={`inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm ${className}`}>
      <Link href={singleHref || pathname} className={`${base} ${active === "single" ? "bg-emerald-500 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
        <BarChart3 size={13} /> Single campaign
      </Link>
      <Link href={`${pathname}?view=combined`} className={`${base} ${active === "combined" ? "bg-emerald-500 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
        <Layers size={13} /> All combined
      </Link>
    </div>
  );
}

export default function ReportViewSwitch({ type, single, singleHref }: { type: ReportType; single: React.ReactNode; singleHref?: string }) {
  const params = useSearchParams();
  if (params.get("view") !== "combined") return <>{single}</>;
  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <main className="md:ml-64 p-4 sm:p-6 lg:p-10">
        <div className="mx-auto max-w-7xl space-y-6">
          <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <Layers className="text-emerald-600" /> {TITLES[type]}
            </h1>
            <ReportTabs active="combined" singleHref={singleHref} />
          </header>
          <CombinedReport type={type} />
        </div>
      </main>
    </div>
  );
}
