"use client";

/** Campaign Lists: send a campaign again to the people who didn't get, read or answer it. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send, X } from "lucide-react";
import { call } from "@/components/chat/ChatTools";
import { AGAIN, type AgainGroup } from "@/lib/send-again";

export default function SendAgainModal({ campaign, onClose }: { campaign: { _id: string; name: string }; onClose: () => void }) {
  const router = useRouter();
  const [n, setN] = useState<Record<AgainGroup, number> | null>(null);
  const [error, setError] = useState("");
  const [pick, setPick] = useState<AgainGroup | "">("");
  useEffect(() => {
    let on = true;
    call<{ success: boolean } & Record<AgainGroup, number>>(`/api/campaigns/again?id=${campaign._id}`).then((r) => { if (on) { setN(r); setPick(AGAIN.find((g) => r[g.id])?.id || ""); } }).catch((e) => on && setError(e.message));
    return () => { on = false; };
  }, [campaign._id]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Send again" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-bold text-slate-900">Send again</h3><p className="truncate text-sm text-slate-600">{campaign.name}</p></div><button onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {!n && !error && <Loader2 className="mx-auto my-8 animate-spin text-emerald-600" />}
        {n && (
          <>
            <div className="mt-4 space-y-2">
              {AGAIN.map((g) => (
                <label key={g.id} className={`flex items-start gap-3 rounded-xl border p-3 ${pick === g.id ? "border-emerald-600 bg-emerald-50" : "border-slate-200"} ${n[g.id] ? "cursor-pointer" : "opacity-60"}`}>
                  <input type="radio" name="again" disabled={!n[g.id]} checked={pick === g.id} onChange={() => setPick(g.id)} className="mt-1 accent-emerald-600" />
                  <span className="min-w-0 flex-1"><b className="block text-sm text-slate-900">{g.label}</b><span className="block text-xs text-slate-600">{g.hint}</span></span><b className="text-slate-900">{n[g.id].toLocaleString("en-IN")}</b>
                </label>
              ))}
            </div>
            <button disabled={!pick} onClick={() => router.push(`/campaigns/create?copy=${campaign._id}&people=${pick}`)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Send size={16} /> Continue</button>
            <p className="mt-2 text-center text-xs text-slate-600">Nothing is sent yet. You check and save it first. Messages cost the normal price.</p>
          </>
        )}
      </div>
    </div>
  );
}
