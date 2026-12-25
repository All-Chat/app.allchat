"use client";

/** Admin Panel → Prices: Meta's price and ours for every country, and one button to add a profit to all of them. */
import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw, Search } from "lucide-react";
import { toast } from "react-toastify";

type Price = { marketing: number; utility: number; authentication: number };
type Row = { iso: string; name: string; code: string; meta: Price; own: Price | null };
type Data = { countries: Row[]; nearbySearch: number; card: string; next: string | null };
type Typed = Record<keyof Price, string>;
const KEYS: [keyof Price, string][] = [["marketing", "Marketing"], ["utility", "Utility"], ["authentication", "Login code"]];
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
const text = (p: Price): Typed => ({ marketing: p.marketing.toFixed(2), utility: p.utility.toFixed(2), authentication: p.authentication.toFixed(2) });

export default function PricesPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [typed, setTyped] = useState<Record<string, Typed | null>>({});
  const [search, setSearch] = useState("");
  const [profit, setProfit] = useState("20");
  const [search1, setSearch1] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const x = await (await fetch("/api/admin/prices", { cache: "no-store" })).json();
      if (!x.success) throw new Error(x.message);
      setD(x);
    } catch (e) {
      setError((e as Error).message || "Could not load the prices. Please reload this page.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  if (!d) return error ? <p role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p> : <Loader2 className="mx-auto mt-16 animate-spin text-emerald-600" />;

  const changes = Object.keys(typed).length;
  const shown = d.countries.filter((c) => `${c.name} +${c.code}`.toLowerCase().includes(search.trim().toLowerCase()));
  const now = (c: Row): Typed => (typed[c.iso] === undefined ? text(c.own || c.meta) : typed[c.iso] || text(c.meta));
  const isOwn = (c: Row) => (typed[c.iso] === undefined ? !!c.own : typed[c.iso] !== null);
  const addProfit = () => {
    const more = 1 + Number(profit) / 100;
    // Always rounded up to a full paisa
    setTyped(Object.fromEntries(d.countries.map((c) => [c.iso, text({ marketing: Math.ceil(c.meta.marketing * more * 100 - 1e-6) / 100, utility: Math.ceil(c.meta.utility * more * 100 - 1e-6) / 100, authentication: Math.ceil(c.meta.authentication * more * 100 - 1e-6) / 100 })])));
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const x = await (await fetch("/api/admin/prices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prices: typed }) })).json();
      if (!x.success) throw new Error(x.message || "Could not save. Please try again.");
      setD(x);
      setTyped({});
      toast.success("Prices saved");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const saveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const x = await (await fetch("/api/admin/prices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nearbySearch: search1 }) })).json();
      if (!x.success) throw new Error(x.message || "Could not save. Please try again.");
      setD(x);
      setSearch1(null);
      toast.success("Price saved");
    } catch (err) {
      toast.error((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-5">
      <form onSubmit={saveSearch} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Google Business search</h2>
        <p className="mt-1">What one search costs: loading reviews, comparing with others, or finding the business. It is taken from the customer&apos;s balance. A search that fails or finds nobody costs nothing. 0 = free.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 font-semibold text-slate-700">₹ <input required inputMode="decimal" aria-label="Price of one Google Business search" value={search1 ?? d.nearbySearch.toFixed(2)} onChange={(e) => setSearch1(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))} className="w-28 rounded-lg border border-slate-200 px-3 py-2 text-right font-semibold text-slate-900 outline-none focus:border-emerald-400" /></label>
          <button disabled={busy || search1 === null} className="rounded-lg bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500">Save</button>
          <span>For one account only: open it under Users, then Balance and prices, then Normal messages &amp; searches.</span>
        </div>
      </form>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
        <p>A country without your own price costs <b className="text-slate-900">what Meta charges you</b> (prices from {day(d.card)}, rounded up to a full paisa). At this price you earn nothing on messages, and Meta&apos;s own GST comes on top for you.</p>
        {d.next && <p className="mt-1.5">Meta changes its prices on <b className="text-slate-900">{day(d.next)}</b>. Countries without your own price change by themselves. Please check your own prices then.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="font-semibold text-slate-700">Add a profit to all countries:</span>
          <label className="flex items-center gap-1.5"><input aria-label="Profit in percent" inputMode="decimal" value={profit} onChange={(e) => setProfit(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))} className="w-20 rounded-lg border border-slate-200 px-3 py-2 text-right font-semibold text-slate-900 outline-none focus:border-emerald-400" /> %</label>
          <button type="button" disabled={!(Number(profit) > 0)} onClick={addProfit} className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white disabled:opacity-40">Fill in</button>
          <button type="button" onClick={() => setTyped(Object.fromEntries(d.countries.filter((c) => c.own || typed[c.iso]).map((c) => [c.iso, null])))} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">All back to Meta&apos;s price</button>
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 p-4">
          <label className="flex min-w-0 flex-1 basis-52 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"><Search size={16} className="text-slate-400" /><input aria-label="Search a country" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a country or code" className="w-full text-sm outline-none" /></label>
          <button type="button" onClick={save} disabled={!changes || busy} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500">{busy && <Loader2 size={15} className="animate-spin" />} {changes ? `Save ${changes} ${changes === 1 ? "country" : "countries"}` : "Save"}</button>
          {error && <p role="alert" className="w-full text-sm font-medium text-red-600">{error}</p>}
        </div>
        <ul className="divide-y divide-slate-100">
          {shown.map((c) => (
            <li key={c.iso} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-44"><p className="text-sm font-semibold text-slate-900">{c.name}{c.code && <span className="ml-1.5 font-normal text-slate-500">+{c.code}</span>}</p>{isOwn(c) && <span className="text-xs font-semibold text-emerald-700">Your price</span>}</div>
              <div className="flex gap-2">
                {KEYS.map(([k, name]) => (
                  <label key={k} className="text-xs text-slate-500">{name} ₹
                    <input inputMode="decimal" aria-label={`${name}, ${c.name}`} value={now(c)[k]} onChange={(e) => setTyped({ ...typed, [c.iso]: { ...now(c), [k]: e.target.value.replace(/[^\d.]/g, "").slice(0, 7) } })} className="mt-1 block w-[5.5rem] rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-emerald-400" />
                    <span className="mt-0.5 block text-right tabular-nums">Meta {c.meta[k].toFixed(2)}</span>
                  </label>
                ))}
              </div>
              <button type="button" disabled={!isOwn(c)} onClick={() => setTyped({ ...typed, [c.iso]: null })} title="Back to Meta's price" aria-label={`${c.name}: back to Meta's price`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-25"><RotateCcw size={16} /></button>
            </li>
          ))}
          {!shown.length && <li className="p-6 text-center text-sm text-slate-500">No country found.</li>}
        </ul>
      </section>
    </div>
  );
}
