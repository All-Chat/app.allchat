"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin, Plus, Search, Trophy } from "lucide-react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { dayText, Stars } from "@/components/google/Business";
import { Points } from "@/components/google/OverviewPage";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, label, mainBtn, plainBtn } from "@/components/ui/Shell";
import { against, keyPoints, type Rival } from "@/lib/google-business-logic";
import type { Home, SavedHome } from "@/lib/nearby";

type Data = { success: boolean; ready: boolean; homes: SavedHome[]; left: number; period: string; price: number; found?: Home[]; paid?: number };
const KEEP = "ac:google-home";
const SORT: Record<string, [string, (a: Rival, b: Rival) => number]> = {
  stars: ["Most stars", (a, b) => b.stars - a.stars || b.reviews - a.reviews],
  reviews: ["Most reviews", (a, b) => b.reviews - a.reviews],
  near: ["Nearest", (a, b) => a.km - b.km],
  google: ["Google's order", (a, b) => (a.position || 999) - (b.position || 999)],
};
const money = (x: number) => `₹${x.toFixed(2)}`;
const n = (x: number) => x.toLocaleString("en-IN");

export default function ComparePage() {
  const [d, setD] = useState<Data | null>(null), [busy, setBusy] = useState(""), [q, setQ] = useState(""), [found, setFound] = useState<Home[] | null>(null), [id, setId] = useState(""), [adding, setAdding] = useState(false);
  const [query, setQuery] = useState(""), [km, setKm] = useState("3"), [sort, setSort] = useState("stars");
  const pick = (h?: SavedHome) => { setId(h?.id || ""); setQuery(h?.last?.query || h?.kind || ""); setKm(String(h?.last?.km || 3)); if (h) try { localStorage.setItem(KEEP, h.id); } catch { /* private window */ } };
  const take = (x: Data, want: string) => { setD(x); pick(x.homes.find((h) => h.id === want) || x.homes[0]); };
  // Only once, when the page opens
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => call<Data>("/api/google-business/compare").then((x) => { let last = ""; try { last = localStorage.getItem(KEEP) || ""; } catch { /* private window */ } take(x, last); }).catch((e) => toast.error(e.message)), 0); return () => clearTimeout(t); }, []);
  const send = async (what: string, body: object, want = id) => {
    setBusy(what);
    try { const x = await call<Data>("/api/google-business/compare", "POST", body); take(x, want); if (x.paid) toast.success(`${money(x.paid)} was taken from your balance`); setBusy(""); return x; } catch (e) { toast.error((e as Error).message); setBusy(""); return null; }
  };
  const home = d?.homes.find((h) => h.id === id), last = home?.last, a = last ? against(last) : null, points = last ? keyPoints({ comparison: last }).points : [];
  const rows = last ? [...last.list].sort(SORT[sort][1]) : [];
  const left = d && d.left >= 0 ? `${d.left} ${d.left === 1 ? "search" : "searches"} left${d.period === "total" ? "" : ` this ${d.period}`}` : "";
  const cost = d?.price ? `One search costs ${money(d.price)} from your balance. ` : "";
  const nextUp = a?.mine ? rows.filter((r) => !r.mine && r.stars >= a.mine!.stars && r.reviews > a.mine!.reviews).sort((x, y) => x.reviews - y.reviews)[0] : null;
  return (
    <Shell loading={!d}>
      <PageHeader icon={Trophy} title="Nearby Comparison" description="Your stars and reviews against others of the same kind near you." />
      {d && !d.ready && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">The nearby search is not set up yet. Please contact your admin.</p>}
      {d && (!home || adding) && (
        <section className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-start gap-3"><div className="min-w-0 flex-1"><h2 className="font-bold">{adding ? "Add another business" : "Which business is yours?"}</h2><p className="mt-1 text-sm text-slate-600">You choose it once. This uses 1 search. {cost}{left}</p></div>{adding && <button onClick={() => { setAdding(false); setFound(null); }} className="text-xs font-semibold text-slate-600 underline">Cancel</button>}</div>
          <form onSubmit={async (e) => { e.preventDefault(); const x = await send("find", { do: "find", q }); if (x) setFound(x.found || []); }} className="flex flex-wrap gap-2"><input required minLength={3} maxLength={120} aria-label="Name and city" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name and city, for example Sharma Sweets Ambala" className={`${field} !mt-0 min-w-0 flex-1 basis-64`} /><button disabled={!!busy || !d.ready} className={mainBtn}>{busy === "find" ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Find</button></form>
          {found && !found.length && <p className="text-sm">Nothing was found. Write the name exactly as on Google Maps, and add the city.</p>}
          {!!found?.length && <ul className="divide-y divide-slate-100">{found.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-3 py-3 text-sm"><div className="min-w-0 flex-1 basis-56"><b>{h.name}</b><p className="text-slate-600">{h.address}</p><p className="text-xs text-slate-600">{h.stars ? `${h.stars.toFixed(1)} stars, ${n(h.reviews)} reviews` : "No reviews yet"}</p></div><button disabled={!!busy} onClick={async () => { if (await send("home", { do: "add", home: h }, h.id)) { setAdding(false); setFound(null); setQ(""); } }} className={plainBtn}>This is mine</button></li>)}</ul>}
        </section>
      )}
      {d && home && !adding && (
        <section className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-center gap-3"><MapPin className="text-emerald-600" size={20} /><div className="min-w-0 flex-1 basis-52">{d.homes.length > 1 ? <select aria-label="Your business" value={id} onChange={(e) => pick(d.homes.find((h) => h.id === e.target.value))} className={`${field} !mt-0`}>{d.homes.map((h) => <option key={h.id} value={h.id}>{h.name}{h.address && `, ${h.address}`}</option>)}</select> : <><p className="font-bold">{home.name}</p><p className="text-xs text-slate-600">{home.address}</p></>}</div><button disabled={!!busy} onClick={() => setAdding(true)} className={`${plainBtn} !py-2`}><Plus size={14} /> Add a business</button><button disabled={!!busy} onClick={() => { if (window.confirm(`Remove ${home.name} from here? Its saved comparisons are deleted. Nothing on Google changes.`)) send("home", { do: "remove", id }); }} className="text-xs font-semibold text-slate-600 underline hover:text-red-700">Remove</button></div>
          <form onSubmit={(e) => { e.preventDefault(); send("compare", { do: "compare", id, query, km: Number(km) }); }} className="grid items-end gap-3 sm:grid-cols-[1fr_9rem_auto]">
            <label className={label}>Service or kind of business<input required minLength={3} maxLength={120} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="For example: dentist, sweet shop, car repair" className={field} /></label>
            <label className={label}>Within<select value={km} onChange={(e) => setKm(e.target.value)} className={field}>{[1, 2, 3, 5, 10, 20].map((x) => <option key={x} value={x}>{x} km</option>)}</select></label>
            <button disabled={!!busy || !d.ready} className={mainBtn}>{busy === "compare" && <Loader2 size={14} className="animate-spin" />} Compare</button>
          </form>
          <p className="text-xs text-slate-600">Write what a customer would type. {cost}{left && `${left}.`}</p>
        </section>
      )}
      {last && a?.mine && !adding && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <section className={card}><p className="text-sm text-slate-600">Your stars</p><p className="mt-1 text-3xl font-bold">{a.mine.stars ? a.mine.stars.toFixed(1) : "–"}</p><p className="mt-1 text-sm">Others: <b>{a.stars ? a.stars.toFixed(1) : "–"}</b></p>{!!a.others && <p className="text-sm text-slate-600">Place {a.starsPlace} of {a.others + 1}</p>}</section>
            <section className={card}><p className="text-sm text-slate-600">Your reviews</p><p className="mt-1 text-3xl font-bold">{n(a.mine.reviews)}</p><p className="mt-1 text-sm">Others: <b>{n(a.reviews)}</b> on average</p>{!!a.others && <p className="text-sm text-slate-600">Place {a.reviewsPlace} of {a.others + 1}</p>}</section>
            <section className={card}><p className="text-sm text-slate-600">Your place in this search</p><p className="mt-1 text-3xl font-bold">{a.mine.position || "–"}</p><p className="mt-1 text-sm text-slate-600">{a.mine.position ? "On Google Maps, searched from your own address." : "You are not among the first 20 for these words. Use them in your description and services."}</p></section>
          </div>
          {!!points.length && <section className={card}><h2 className="mb-4 text-lg font-bold">Key points</h2><Points points={points.map((p) => ({ ...p, href: p.id === "rivals-stars" ? "/google-reviews" : "/ratings", button: p.id === "rivals-stars" ? "Answer reviews" : "Ask for reviews" }))} />{nextUp && <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">Next goal: {n(nextUp.reviews - a.mine.reviews)} more {nextUp.reviews - a.mine.reviews === 1 ? "review" : "reviews"} bring you level with <b>{nextUp.name}</b>.</p>}</section>}
          <section className={card}>
            <div className="mb-4 flex flex-wrap items-end gap-3"><div className="min-w-0 flex-1"><h2 className="font-bold">“{last.query}” within {last.km} km</h2><p className="text-sm text-slate-600">{a.others} others, checked on {dayText(last.at)}. Google Maps shows 20 at most per search.</p></div><label className={label}>Sort by<select value={sort} onChange={(e) => setSort(e.target.value)} className={field}>{Object.entries(SORT).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
            {!a.others && <p className="text-sm">No others were found here. Try a bigger distance or another word.</p>}
            <ol className="space-y-2">{rows.map((r, i) => (
              <li key={r.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border p-3.5 text-sm ${r.mine ? "border-emerald-500 bg-emerald-50" : "border-slate-200"}`}>
                <span className="w-6 text-center font-bold text-slate-600">{i + 1}</span>
                <div className="min-w-0 flex-1 basis-52"><p className="font-bold">{r.name}{r.mine && <span className="ml-2 rounded-full bg-emerald-700 px-2 py-0.5 text-xs text-white">You</span>}</p><p className="text-xs text-slate-600">{[r.address, r.mine ? "" : `${r.km} km away`, r.open].filter(Boolean).join(" · ")}</p>{!r.mine && r.website && <a href={r.website} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-emerald-700 underline">Website</a>}</div>
                <div className="flex items-center gap-2">{r.stars ? <><Stars n={r.stars} /><b>{r.stars.toFixed(1)}</b></> : <span className="text-slate-600">No stars</span>}<span className="text-slate-600">{n(r.reviews)} reviews</span></div>
              </li>
            ))}</ol>
            <p className="mt-4 text-xs text-slate-600">Stars and reviews come from Google Maps and can change every day.</p>
          </section>
          {home!.history.length > 1 && (
            <section className={card}><h2 className="font-bold">How you did before</h2><ul className="mt-3 divide-y divide-slate-100 text-sm">{[...home!.history].reverse().map((h) => <li key={h.at} className="flex flex-wrap gap-x-4 gap-y-1 py-2.5"><b className="w-28">{dayText(h.at)}</b><span className="min-w-0 flex-1 basis-40 text-slate-600">{h.query}, {h.km} km</span><span>{h.stars ? h.stars.toFixed(1) : "–"} stars, {n(h.reviews)} reviews</span><span className="text-slate-600">{h.position ? `Place ${h.position}` : "Not in the first 20"}</span></li>)}</ul></section>
          )}
        </>
      )}
    </Shell>
  );
}
