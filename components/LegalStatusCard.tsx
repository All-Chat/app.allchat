/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/** Settings → Legal: which documents this account accepted, and accept anything pending. */
import { useCallback, useEffect, useState } from "react";
import { FileText, CheckCircle2, AlertCircle, Loader2, ExternalLink } from "lucide-react";
import { toast } from "react-toastify";

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export default function LegalStatusCard() {
  const [data, setData] = useState<any>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/account/terms", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => d.success && setData(d))
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!data) return <div className="ac-card flex justify-center p-6"><Loader2 className="animate-spin text-slate-400" size={18} /></div>;

  const pending = data.needs.terms || data.needs.reseller;
  const accept = async () => {
    setBusy(true);
    try {
      const d = await fetch("/api/account/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept: [data.needs.terms && "terms", data.needs.reseller && "reseller"].filter(Boolean) }),
      }).then((r) => r.json());
      if (!d.success) throw new Error(d.message);
      toast.success("Accepted. Thank you. Unlocking…");
      setAgree(false);
      load();
      setTimeout(() => window.location.reload(), 800); // refresh so every page unlocks
    } catch (e: any) {
      toast.error(e.message || "Couldn't save");
    } finally {
      setBusy(false);
    }
  };

  const docs: { label: string; href: string; key: "terms" | "reseller"; show: boolean }[] = [
    { label: "Terms of Service, Acceptable Use & Privacy Policy", href: "/terms", key: "terms", show: true },
    { label: "Reseller Agreement", href: "/reseller-agreement", key: "reseller", show: !!data.isReseller },
  ];

  return (
    <div className="ac-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><FileText size={20} /></span>
        <div>
          <p className="font-bold text-slate-900">Legal</p>
          <p className="mt-0.5 text-xs text-slate-500">The agreements for using this service, and when you accepted them.</p>
        </div>
      </div>
      <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
        {docs.filter((d) => d.show).map((d) => {
          const acc = data.accepted?.[d.key];
          const needs = data.needs?.[d.key];
          return (
            <div key={d.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <a href={d.href} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm font-semibold text-slate-800 hover:text-emerald-700">{d.label} <ExternalLink size={12} /></a>
                <p className="text-[11px] text-slate-500">Current version {data.versions[d.key]}</p>
              </div>
              {needs ? (
                <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700"><AlertCircle size={12} /> Needs your acceptance</span>
              ) : acc ? (
                <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700"><CheckCircle2 size={12} /> Accepted {fmt(acc.at)}</span>
              ) : (
                <span className="text-[11px] text-slate-400">Not required</span>
              )}
            </div>
          );
        })}
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-xs">
          <a href="/acceptable-use" target="_blank" rel="noreferrer" className="text-slate-600 hover:underline">Acceptable Use Policy</a>
          <a href="/privacy" target="_blank" rel="noreferrer" className="text-slate-600 hover:underline">Privacy Policy</a>
        </div>
      </div>
      {pending && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3">
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
            I have read and agree to the documents marked above.
          </label>
          <button onClick={accept} disabled={!agree || busy} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
            {busy && <Loader2 size={14} className="animate-spin" />} I agree
          </button>
        </div>
      )}
    </div>
  );
}
