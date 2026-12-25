"use client";

import { useState } from "react";
import { ExternalLink, Loader2, Star } from "lucide-react";
import OwnPage, { count, dayText, LoadReviews, type Own, Stars } from "@/components/google/Own";
import { card, plainBtn } from "@/components/ui/Shell";
import { ANSWER_ON_GOOGLE, complaints } from "@/lib/google-business-logic";

function Reviews({ o }: { o: Own }) {
  const [low, setLow] = useState(false);
  const { home } = o, all = home.latest?.list || [], rows = low ? all.filter((r) => r.stars <= 3) : all, topics = complaints(all);
  return (
    <>
      <section className={`${card} flex flex-wrap items-center gap-x-6 gap-y-3`}>
        <p><b className="text-2xl">{home.stars ? home.stars.toFixed(1) : "–"}</b> <span className="text-sm text-slate-600">of 5 stars, {count(home.reviews)} reviews</span></p><Stars n={home.stars} size={18} />
        <div className="flex flex-wrap gap-2 sm:ml-auto">{!home.latest && <LoadReviews o={o} />}<a href={ANSWER_ON_GOOGLE} target="_blank" rel="noopener noreferrer" className={`${plainBtn} !py-2`}>Answer on Google <ExternalLink size={14} /></a></div>
        {!home.latest && <p className="basis-full text-xs text-slate-600">This uses 1 search. {o.note}</p>}
      </section>
      {!!topics.length && <section className={card}><h2 className="font-bold">What unhappy customers write about</h2><p className="mt-1 text-sm text-slate-600">From the reviews with 1 to 3 stars that are loaded below. AllChat looks for common words, so it can miss some.</p><ul className="mt-3 space-y-3">{topics.slice(0, 4).map((t) => <li key={t.topic} className="flex gap-3 text-sm"><span className="grid h-7 min-w-7 place-items-center rounded-full bg-red-100 px-2 text-xs font-bold text-red-800">{t.count}</span><div><b className="first-letter:uppercase">{t.topic}</b><p className="text-slate-600">{t.help}</p></div></li>)}</ul></section>}
      {home.latest && <div className="flex flex-wrap gap-2">{([[false, "All"], [true, "1 to 3 stars"]] as const).map(([is, name]) => <button key={name} aria-pressed={low === is} onClick={() => setLow(is)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${low === is ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{name}</button>)}</div>}
      {!rows.length && <p className={`${card} py-10 text-center text-sm text-slate-600`}>{!home.latest ? "Your reviews are not loaded yet." : low && all.length ? "None of the loaded reviews has 1 to 3 stars." : "No reviews were found."}</p>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className={card}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><b>{r.name}</b><Stars n={r.stars} /><span className="ml-auto text-xs text-slate-600">{dayText(r.at)}</span></div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{r.text || <span className="text-slate-600">Only stars, no text.</span>}</p>
            {r.reply && <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm"><p className="text-xs font-semibold text-slate-600">Your answer</p><p className="mt-1 whitespace-pre-wrap break-words">{r.reply}</p></div>}
            {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">See it on Google <ExternalLink size={12} /></a>}
          </li>
        ))}
      </ul>
      {home.latest?.next && <div className="space-y-2 text-center"><button disabled={!!o.busy || !o.ready} onClick={() => o.send("more", { do: "reviews", id: home.id, more: true })} className={`${plainBtn} w-full`}>{o.busy === "more" && <Loader2 size={14} className="animate-spin" />} Load older reviews</button><p className="text-xs text-slate-600">This uses 1 search too.</p></div>}
    </>
  );
}
export default function GoogleReviewsPage() {
  return <OwnPage icon={Star} title="Google Reviews" description="Read what people write about you on Google.">{(o) => <Reviews o={o} />}</OwnPage>;
}
