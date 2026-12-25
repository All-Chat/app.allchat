"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, CircleAlert, Copy, ExternalLink, Lightbulb } from "lucide-react";
import { toast } from "react-toastify";
import BusinessPage, { Stars, useGoogle, Wait } from "@/components/google/Business";
import { card, plainBtn } from "@/components/ui/Shell";
import type { Numbers, Place, Point, Profile } from "@/lib/google-business-logic";

type Data = { profile: Profile | null; rating: { average: number; total: number } | null; numbers: Numbers | null; words: { word: string; count: number; few: boolean }[] | null; score: number; points: Point[]; missing: string[] };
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

function Overview({ place }: { place: Place }) {
  const { data: d, problem, load } = useGoogle<Data>("overview", place);
  if (!d) return <Wait problem={problem} again={load} />;
  const link = d.profile?.reviewLink || "";
  return (
    <>
      {!!d.missing.length && <p className="flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900"><CircleAlert size={18} className="mt-0.5 shrink-0" />Google did not give us these parts just now: {d.missing.join(", ")}. They are left out below.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <section className={`${card} flex items-center gap-5`}>
          <span role="img" aria-label={`${d.score} of 100 points`} className="grid h-20 w-20 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${d.score >= 80 ? "#059669" : d.score >= 50 ? "#d97706" : "#dc2626"} ${d.score}%, rgba(148,163,184,.3) 0)` }}><span className="grid h-16 w-16 place-items-center rounded-full bg-white text-xl font-bold">{d.score}</span></span>
          <div><p className="font-bold">Profile strength</p><p className="mt-1 text-sm text-slate-600">AllChat&apos;s own points out of 100, from the list below. It is not a number from Google.</p></div>
        </section>
        <section className={card}>
          <p className="font-bold">Your rating</p>
          {d.rating ? <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-3xl">{d.rating.average ? d.rating.average.toFixed(1) : "–"}</b><Stars n={d.rating.average} size={18} /><span className="text-sm text-slate-600">{d.rating.total.toLocaleString("en-IN")} reviews</span></p> : <p className="mt-1 text-sm text-slate-600">Not available now.</p>}
          {link && <div className="mt-3 flex flex-wrap gap-2"><button onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Copied. Send it to happy customers."), () => toast.error("Could not copy. Press long on the link instead."))} className={`${plainBtn} !py-2`}><Copy size={14} /> Copy review link</button><Go href="/ratings">Ask after a chat</Go></div>}
        </section>
      </div>
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><Lightbulb size={20} className="text-amber-600" /> Key points to improve</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">The most important first.</p>
        <Points points={d.points} />
      </section>
      {d.numbers && (
        <section className={card}>
          <h2 className="font-bold">The last 28 days</h2><p className="mt-1 text-sm text-slate-600">Against the 28 days before. Google&apos;s numbers are about 4 days behind.</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">{d.numbers.map((n) => {
            const up = n.now - n.before, part = n.before ? Math.round((Math.abs(up) / n.before) * 100) : 0;
            return <div key={n.id} className="rounded-xl border border-slate-200 p-3.5"><dt className="text-xs text-slate-600">{n.label}</dt><dd className="mt-1 text-2xl font-bold">{n.now.toLocaleString("en-IN")}</dd><dd className={`mt-1 flex items-center gap-1 text-xs font-semibold ${up > 0 ? "text-emerald-700" : up < 0 ? "text-red-700" : "text-slate-600"}`}>{up > 0 ? <ArrowUpRight size={14} /> : up < 0 ? <ArrowDownRight size={14} /> : null}{up ? (n.before ? `${part}% ${up > 0 ? "more" : "less"}` : "New") : "The same"}</dd></div>;
          })}</dl>
        </section>
      )}
      {!!d.words?.length && (
        <section className={card}>
          <h2 className="font-bold">What people typed to find you</h2><p className="mt-1 text-sm text-slate-600">In the last 3 full months. Use these words in your description, services and posts.</p>
          <ul className="mt-4 flex flex-wrap gap-2">{d.words.map((w) => <li key={w.word} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm">{w.word} <b className="ml-1">{w.few ? `under ${w.count}` : w.count.toLocaleString("en-IN")}</b></li>)}</ul>
        </section>
      )}
    </>
  );
}
export default function OverviewPage() {
  return <BusinessPage icon={Lightbulb} title="Google Business" description="How your business does on Google, and what to improve first.">{(p) => <Overview place={p} />}</BusinessPage>;
}
