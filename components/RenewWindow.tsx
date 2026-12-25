"use client";

/** Login page, when the plan has ended: opens by itself, asks for a pass with the typed password and shows the plans to pay for. */
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import PlanCard from "@/components/PlanCard";

export default function RenewWindow({ name, password, onPaid }: { name: string; password: string; onPaid: () => void }) {
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Someone else has to renew it: a reseller, an admin or the owner of the account
  const [closed, setClosed] = useState(false);
  const open = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const d = await (await fetch("/api/plans/renew", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, password }) })).json();
      if (d.closed) setClosed(true);
      if (!d.success) throw new Error(d.message);
      setPass(d.pass);
    } catch (e) {
      setError((e as Error).message || "Please try again.");
    }
    setBusy(false);
  }, [name, password]);
  // Right after the login; the button is for opening it again
  useEffect(() => {
    const t = setTimeout(open, 0);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <>
      {!closed && <button type="button" onClick={open} disabled={busy} className="mt-3 flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
        {busy && <Loader2 size={14} className="animate-spin" />} Choose a plan
      </button>}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
      {pass && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Choose your plan" className="fixed inset-0 z-[100] overflow-y-auto bg-slate-900/50 p-3 sm:p-6">
          <div className="mx-auto max-w-5xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div><h2 className="text-xl font-bold text-slate-900">Choose your plan</h2><p className="mt-0.5 text-sm text-slate-600">After paying, your dashboard opens by itself. Your chats and contacts are safe.</p></div>
              <button type="button" onClick={() => setPass("")} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
            </div>
            <PlanCard pass={pass} onPaid={onPaid} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
