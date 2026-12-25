"use client";

/** The price of one Google Business search for one account: the usual price, or its own. */
import { useState } from "react";
import { Loader2 } from "lucide-react";

const money = (n: number) => `₹${n.toFixed(2)}`;

export default function SearchPrice({ own, usual, isReseller, busy, onSave }: { own: number | null; usual: number; isReseller: boolean; busy: boolean; onSave: (price: number | null) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? (own ?? usual).toFixed(2), tooLow = isReseller && Number(value) < usual;
  return (
    <div className="p-4 bg-white rounded-xl border border-slate-200">
      <p className="text-base font-bold text-slate-900">Price of one Google Business search</p>
      <p className="text-sm text-slate-500 mt-0.5">For loading Google reviews and comparing with others. Taken from the balance of this account. 0 = free.</p>
      <p className="mt-2 text-sm font-semibold text-slate-700">{own === null ? `Now: the usual price, ${money(usual)}.` : isReseller && own < usual ? `Now: ${money(usual)}, your own price.` : `Now: ${money(own)}, a price only for this account.`}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">₹ <input inputMode="decimal" aria-label="Price of one Google Business search" value={value} onChange={(e) => setTyped(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))} className={`w-28 rounded-lg border bg-slate-50 px-3 py-2 text-right text-sm text-slate-900 outline-none focus:border-emerald-400 ${tooLow ? "border-red-400" : "border-slate-200"}`} /></label>
        <button type="button" disabled={busy || typed === null || value === "" || tooLow} onClick={() => { onSave(Number(value)); setTyped(null); }} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin" />} Save price</button>
        {own !== null && <button type="button" disabled={busy} onClick={() => { onSave(null); setTyped(null); }} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Use the usual price</button>}
      </div>
      {tooLow && <p className="mt-2 text-sm text-red-700">Your own price is {money(usual)}. You can ask more, not less.</p>}
    </div>
  );
}
