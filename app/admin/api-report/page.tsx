import { BarChart3 } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import ApiReportPanel from "@/components/admin/ApiReportPanel";
import Sidebar from "@/components/Sidebar";

export const metadata = { title: "API report" };

export default function Page() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <AdminNav />
          <header className="mb-5 flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><BarChart3 size={22} /></span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">API report</h1>
              <p className="mt-0.5 text-sm text-slate-600">Every call to the REST API: what was sent, what worked and what failed.</p>
            </div>
          </header>
          <ApiReportPanel />
        </div>
      </main>
    </div>
  );
}
