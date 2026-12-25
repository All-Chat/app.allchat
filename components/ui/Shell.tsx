"use client";

/** Side menu, sign-in check and page width for a normal page. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Sidebar from "@/components/Sidebar";
import PageLoader from "@/components/ui/PageLoader";

export default function Shell({ loading, children }: { loading?: boolean; children: React.ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
  }, [status, router]);
  if (status !== "authenticated" || loading) return <PageLoader />;
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />
      <main className="min-h-screen md:ml-64"><div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:p-10">{children}</div></main>
    </div>
  );
}

export const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
export const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 disabled:opacity-60";
export const label = "block text-xs font-semibold text-slate-700";
export const mainBtn = "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50";
export const plainBtn = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
