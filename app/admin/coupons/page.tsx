import { TicketPercent } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import CouponsPanel from "@/components/admin/CouponsPanel";
import Sidebar from "@/components/Sidebar";

export const metadata = { title: "Coupons" };

/** Coupons (AllChat admin): discount codes for plans and balance. */
export default function CouponsPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <AdminNav />
          <header className="mb-5 flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><TicketPercent size={22} /></span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Coupons</h1>
              <p className="mt-0.5 text-sm text-slate-500">Codes that give your clients a discount on plans or balance.</p>
            </div>
          </header>
          <CouponsPanel />
        </div>
      </main>
    </div>
  );
}
