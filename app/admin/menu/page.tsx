import { ListOrdered } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import MenuOrderPanel from "@/components/admin/MenuOrderPanel";
import Sidebar from "@/components/Sidebar";

export const metadata = { title: "Menu order" };

/** Menu order (AllChat admin): which dropdown and which link comes first. */
export default function MenuOrderPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <AdminNav />
          <header className="mb-5 flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><ListOrdered size={22} /></span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Menu order</h1>
              <p className="mt-0.5 text-sm text-slate-500">Move the dropdowns and the links inside them up or down. It counts for all users.</p>
            </div>
          </header>
          <MenuOrderPanel />
        </div>
      </main>
    </div>
  );
}
