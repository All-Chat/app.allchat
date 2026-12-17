/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import { useToasts, GlobalStyles } from "./ui";

/** Dashboard page frame for the QR pages: login check, sidebar, header, toasts. */
export default function QRShell({ icon, title, description, actions, back, wide = false, children }) {
  const { status } = useSession();
  const [toast, toasts] = useToasts();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (status === "unauthenticated") window.location.href = "/";
  }, [status]);

  if (status !== "authenticated" || !mounted) return <PageLoader />;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <GlobalStyles />
      {toasts}
      <Sidebar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <div className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:p-10 py-6 space-y-6 ${wide ? "max-w-[1500px]" : "max-w-7xl"}`}>
          <PageHeader icon={icon} title={title} description={description} actions={actions} back={back} />
          {typeof children === "function" ? children(toast) : children}
        </div>
      </main>
    </div>
  );
}
