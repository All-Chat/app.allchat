import { BadgeIndianRupee } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import PlansPanel from "@/components/admin/PlansPanel";
import Sidebar from "@/components/Sidebar";

export const metadata = { title: "Plans" };

/** Plans (AllChat admin): price and contents of the yearly plans. */
export default function PlansPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <AdminNav />
          <header className="mb-5 flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><BadgeIndianRupee size={22} /></span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Plans</h1>
              <p className="mt-0.5 text-sm text-slate-500">What your clients can buy, and what they get.</p>
            </div>
          </header>
          <PlansPanel />
        </div>
      </main>
    </div>
  );
}
