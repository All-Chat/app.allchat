"use client";

import Sidebar from "@/components/Sidebar";

/**
 * Full-page loading state that keeps the app shell (sidebar) in place and
 * shows a shimmering outline of a typical page instead of a bare spinner.
 */
export default function PageLoader({ withSidebar = true }: { withSidebar?: boolean }) {
  return (
    <div className="min-h-screen bg-slate-50" aria-busy="true" aria-live="polite">
      {withSidebar && <Sidebar />}
      <div className={`${withSidebar ? "md:ml-64" : ""} p-4 sm:p-6 lg:p-8`}>
        <span className="sr-only">Loading…</span>
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Title row */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="ac-skeleton h-8 w-56" />
              <div className="ac-skeleton h-4 w-72 max-w-full" />
            </div>
            <div className="ac-skeleton h-10 w-32 rounded-xl hidden sm:block" />
          </div>

          {/* Stat tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="ac-skeleton h-3 w-20" />
                <div className="ac-skeleton h-7 w-24" />
              </div>
            ))}
          </div>

          {/* Content cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="ac-skeleton h-4 w-40" />
              <div className="ac-skeleton h-48 w-full rounded-xl" />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="ac-skeleton h-4 w-32" />
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="ac-skeleton h-9 w-9 rounded-xl shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="ac-skeleton h-3 w-3/4" />
                    <div className="ac-skeleton h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
