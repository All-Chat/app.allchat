"use client";

/** The pages of the AllChat admin, in one row on top of each of them. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgeIndianRupee, BarChart3, Globe2, Mail, ClipboardList, Cpu, Phone, ReceiptText, Users } from "lucide-react";

const PAGES = [
  { href: "/admin/billing", label: "Users", icon: Users },
  { href: "/admin/reseller-reports", label: "Reseller reports", icon: BarChart3 },
  { href: "/admin/campaign-management", label: "Campaigns", icon: ClipboardList },
  { href: "/admin/plans", label: "Plans", icon: BadgeIndianRupee },
  { href: "/admin/prices", label: "Prices", icon: Globe2 },
  { href: "/admin/bills", label: "Bills", icon: ReceiptText },
  { href: "/admin/email", label: "Email", icon: Mail },
  { href: "/admin/number-setup", label: "Number setup", icon: Phone },
  { href: "/admin/workers", label: "Workers", icon: Cpu },
];

export default function AdminNav() {
  const pathname = usePathname() || "";
  return (
    <nav aria-label="Admin pages" className="mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm [scrollbar-width:none]">
      {PAGES.map(({ href, label, icon: Icon }) => {
        const on = pathname.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${on ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
            <Icon size={16} /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
