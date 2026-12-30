"use client";

/** The pages of the AllChat admin in groups. The second row shows the pages of the open group. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, IndianRupee, KeyRound, Settings2, Users } from "lucide-react";

const GROUPS = [
  { label: "Users", icon: Users, pages: [["/admin/billing", "Users"]] },
  { label: "Plans and money", icon: IndianRupee, pages: [["/admin/plans", "Plans"], ["/admin/coupons", "Coupons"], ["/admin/prices", "Prices"], ["/admin/bills", "Bills"]] },
  { label: "Reports", icon: BarChart3, pages: [["/admin/reseller-reports", "Resellers"], ["/admin/campaign-management", "Campaigns"]] },
  { label: "REST API", icon: KeyRound, pages: [["/admin/api-keys", "API keys"], ["/admin/api-report", "Report"]] },
  { label: "Setup", icon: Settings2, pages: [["/admin/number-setup", "WhatsApp numbers"], ["/admin/onboarding", "Onboarding forms"], ["/admin/menu", "Menu order"], ["/admin/email", "Email"], ["/admin/workers", "Workers"]] },
];

export default function AdminNav() {
  const pathname = usePathname() || "";
  const group = GROUPS.find((g) => g.pages.some(([href]) => pathname.startsWith(href))) || GROUPS[0];
  return (
    <div className="mb-5 space-y-2">
      <nav aria-label="Admin" className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:grid-cols-3 lg:grid-cols-5">
        {GROUPS.map((g) => <Link key={g.label} href={g.pages[0][0]} aria-current={g === group ? "true" : undefined} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${g === group ? "bg-emerald-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}><g.icon size={17} /> {g.label}</Link>)}
      </nav>
      {group.pages.length > 1 && (
        <nav aria-label={group.label} className="flex flex-wrap gap-2">
          {group.pages.map(([href, label]) => { const on = pathname.startsWith(href); return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${on ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{label}</Link>; })}
        </nav>
      )}
    </div>
  );
}
