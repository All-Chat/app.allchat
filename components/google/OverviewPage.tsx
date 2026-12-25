"use client";

import Link from "next/link";
import { CheckCircle2, Copy, ExternalLink, Lightbulb } from "lucide-react";
import { toast } from "react-toastify";
import OwnPage, { count, dayText, LoadReviews, type Own, Stars } from "@/components/google/Own";
import { card, plainBtn } from "@/components/ui/Shell";
import type { SavedHome } from "@/lib/nearby";
import { reviewLink } from "@/lib/rating-steps";
import { against, keyPoints, type Point } from "@/lib/google-business-logic";

export const Go = ({ href, children }: { href: string; children: React.ReactNode }) => (/^https:/.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer" className={`${plainBtn} shrink-0 !py-2`}>{children} <ExternalLink size={14} /></a> : <Link href={href} className={`${plainBtn} shrink-0 !py-2`}>{children}</Link>);

/** Key points: what to do first, then what is good already */
export function Points({ points }: { points: Point[] }) {
  const todo = points.filter((p) => !p.good), good = points.filter((p) => p.good);
  return (
    <>
      <ol className="space-y-3">
        {todo.map((p, i) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-slate-200 p-4 sm:flex-nowrap">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${p.size === 3 ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}>{i + 1}</span>
            <div className="min-w-0 flex-1 basis-52"><p className="text-sm font-bold">{p.title}</p><p className="mt-0.5 text-sm text-slate-600">{p.why}</p></div>
            <Go href={p.href}>{p.button}</Go>
          </li>
        ))}
      </ol>
      {!todo.length && !!good.length && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">Everything here is done. Very good!</p>}
      {!!good.length && <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold text-emerald-800">{good.length} {good.length === 1 ? "point is" : "points are"} good already</summary><ul className="mt-3 space-y-2">{good.map((p) => <li key={p.id} className="flex gap-2 text-slate-700"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" />{p.title}</li>)}</ul></details>}
    </>
  );
}

/** What AllChat knows about this business, as key points */
export const pointsOf = (home: SavedHome) => keyPoints({ reviews: { average: home.stars, total: home.reviews, list: home.latest?.list || null }, comparison: home.last }, home.latest ? Date.parse(home.latest.at) : undefined);

function Overview({ o }: { o: Own }) {
  const { home } = o, last = home.last, a = last ? against(last) : null, link = reviewLink(home.id);
  const points = pointsOf(home), todo = points.filter((p) => !p.good);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className={card}>
          <p className="font-bold">Your rating</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-3xl">{home.stars ? home.stars.toFixed(1) : "–"}</b><Stars n={home.stars} size={18} /><span className="text-sm text-slate-600">{count(home.reviews)} reviews</span></p>
          <div className="mt-3 flex flex-wrap gap-2"><button onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Copied. Send it to your customers."), () => toast.error("Could not copy."))} className={`${plainBtn} !py-2`}><Copy size={14} /> Copy review link</button><Go href="/ratings">Ask after a chat</Go></div>
        </section>
        <section className={card}>
          <p className="font-bold">Others near you</p>
          {a?.others ? <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-3xl">{a.stars ? a.stars.toFixed(1) : "–"}</b><Stars n={a.stars} size={18} /><span className="text-sm text-slate-600">about {count(a.reviews)} reviews each, {dayText(last!.at)}</span></p> : <p className="mt-1 text-sm text-slate-600">Compare once to see how others of the same kind do.</p>}
          <div className="mt-3 flex"><Go href="/google-business/compare">{a ? "Compare again" : "Compare now"}</Go></div>
        </section>
      </div>
      {!home.latest && <section className={`${card} flex flex-wrap items-center gap-4`}><div className="min-w-0 flex-1 basis-60"><p className="font-bold">Get more tips from your reviews</p><p className="mt-1 text-sm text-slate-600">AllChat then looks at what your customers write. This uses 1 search. {o.note}</p></div><LoadReviews o={o} /></section>}
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><Lightbulb size={20} className="text-amber-600" /> Key points to improve</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">{points.length ? "The most important first." : "There is nothing to say yet. Load your reviews or compare with others first."}</p>
        <Points points={todo.length ? todo.slice(0, 3) : points} />
        <div className="mt-4 flex"><Go href="/google-business/improve">Everything you can do</Go></div>
      </section>
    </>
  );
}
export default function OverviewPage() {
  return <OwnPage icon={Lightbulb} title="Google Business" description="How your business does on Google, and what to improve first.">{(o) => <Overview o={o} />}</OwnPage>;
}
