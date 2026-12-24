import { Phone } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import Sidebar from "@/components/Sidebar";
import NumberSetupPanel from "@/components/admin/NumberSetupPanel";

export const metadata = { title: "Number Setup" };

/** Number Setup (AllChat admin): credit line, app subscription and registration for new WhatsApp numbers. */
export default function NumberSetupPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-5">
          <AdminNav />
          <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><Phone size={22} /></span>
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Number Setup</h1>
              <p className="mt-0.5 text-sm text-slate-500">Make a new WhatsApp number ready to send and receive, without Postman.</p>
            </div>
          </header>
          <NumberSetupPanel />
        </div>
      </main>
    </div>
  );
}
