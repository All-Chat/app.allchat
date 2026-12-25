"use client";

import { useState } from "react";
import { Loader2, Trophy } from "lucide-react";
import OwnPage, { count as n, dayText, type Own, Stars } from "@/components/google/Own";
import { Points } from "@/components/google/OverviewPage";
import { card, field, label, mainBtn } from "@/components/ui/Shell";
import { against, keyPoints, type Rival } from "@/lib/google-business-logic";

const SORT: Record<string, [string, (a: Rival, b: Rival) => number]> = {
  stars: ["Most stars", (a, b) => b.stars - a.stars || b.reviews - a.reviews],
  reviews: ["Most reviews", (a, b) => b.reviews - a.reviews],
  near: ["Nearest", (a, b) => a.km - b.km],
  google: ["Google's order", (a, b) => (a.position || 999) - (b.position || 999)],
};

function Compare({ o }: { o: Own }) {
  const { home, busy } = o, last = home.last, a = last ? against(last) : null, points = last ? keyPoints({ comparison: last }) : [];
  const [query, setQuery] = useState(last?.query || home.kind || ""), [km, setKm] = useState(String(last?.km || 3)), [sort, setSort] = useState("stars");
  const rows = last ? [...last.list].sort(SORT[sort][1]) : [];
  const nextUp = a?.mine ? rows.filter((r) => !r.mine && r.stars >= a.mine!.stars && r.reviews > a.mine!.reviews).sort((x, y) => x.reviews - y.reviews)[0] : null;
  return (
    <>
        <section className={`${card} space-y-4`}>
          <form onSubmit={(e) => { e.preventDefault(); o.send("compare", { do: "compare", id: home.id, query, km: Number(km) }); }} className="grid items-end gap-3 sm:grid-cols-[1fr_9rem_auto]">
            <label className={label}>Service or kind of business<input required minLength={3} maxLength={120} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="For example: dentist, sweet shop, car repair" className={field} /></label>
            <label className={label}>Within<select value={km} onChange={(e) => setKm(e.target.value)} className={field}>{[1, 2, 3, 5, 10, 20].map((x) => <option key={x} value={x}>{x} km</option>)}</select></label>
            <button disabled={!!busy || !o.ready} className={mainBtn}>{busy === "compare" && <Loader2 size={14} className="animate-spin" />} Compare</button>
          </form>
          <p className="text-xs text-slate-600">Write what a customer would type. This uses 1 search. {o.note}</p>
        </section>
      {last && a?.mine && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <section className={card}><p className="text-sm text-slate-600">Your stars</p><p className="mt-1 text-3xl font-bold">{a.mine.stars ? a.mine.stars.toFixed(1) : "–"}</p><p className="mt-1 text-sm">Others: <b>{a.stars ? a.stars.toFixed(1) : "–"}</b></p>{!!a.others && <p className="text-sm text-slate-600">Place {a.starsPlace} of {a.others + 1}</p>}</section>
            <section className={card}><p className="text-sm text-slate-600">Your reviews</p><p className="mt-1 text-3xl font-bold">{n(a.mine.reviews)}</p><p className="mt-1 text-sm">Others: <b>{n(a.reviews)}</b> on average</p>{!!a.others && <p className="text-sm text-slate-600">Place {a.reviewsPlace} of {a.others + 1}</p>}</section>
            <section className={card}><p className="text-sm text-slate-600">Your place in this search</p><p className="mt-1 text-3xl font-bold">{a.mine.position || "–"}</p><p className="mt-1 text-sm text-slate-600">{a.mine.position ? "On Google Maps, searched from your own address." : "You are not among the first 20 for these words. Use them in your description on Google."}</p></section>
          </div>
          {!!points.length && <section className={card}><h2 className="mb-4 text-lg font-bold">Key points</h2><Points points={points.map((p) => ({ ...p, href: p.id === "rivals-stars" ? "/google-reviews" : "/ratings", button: p.id === "rivals-stars" ? "Read reviews" : "Ask for reviews" }))} />{nextUp && <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">Next goal: {n(nextUp.reviews - a.mine.reviews)} more {nextUp.reviews - a.mine.reviews === 1 ? "review" : "reviews"} bring you level with <b>{nextUp.name}</b>.</p>}</section>}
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
          {home.history.length > 1 && (
            <section className={card}><h2 className="font-bold">How you did before</h2><ul className="mt-3 divide-y divide-slate-100 text-sm">{[...home.history].reverse().map((h) => <li key={h.at} className="flex flex-wrap gap-x-4 gap-y-1 py-2.5"><b className="w-28">{dayText(h.at)}</b><span className="min-w-0 flex-1 basis-40 text-slate-600">{h.query}, {h.km} km</span><span>{h.stars ? h.stars.toFixed(1) : "–"} stars, {n(h.reviews)} reviews</span><span className="text-slate-600">{h.position ? `Place ${h.position}` : "Not in the first 20"}</span></li>)}</ul></section>
          )}
        </>
      )}
    </>
  );
}
export default function ComparePage() {
  return <OwnPage icon={Trophy} title="Nearby Comparison" description="Your stars and reviews against others of the same kind near you.">{(o) => <Compare o={o} />}</OwnPage>;
}
