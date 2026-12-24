import { Cpu } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import Sidebar from "@/components/Sidebar";
import WorkersPanel from "@/components/admin/WorkersPanel";

export const metadata = { title: "Workers" };

/** Workers (AllChat admin): what works in the background, for whom, and adding more. */
export default function WorkersPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-5">
          <AdminNav />
          <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white"><Cpu size={22} /></span>
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Workers</h1>
              <p className="mt-0.5 text-sm text-slate-500">Workers do the heavy jobs in the background, so the website stays fast.</p>
            </div>
          </header>
          <WorkersPanel />
        </div>
      </main>
    </div>
  );
}
