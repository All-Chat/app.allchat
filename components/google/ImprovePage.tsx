"use client";

import { useState } from "react";
import { Ban, Copy, Lightbulb, ListChecks, MessageSquareText, Target, TrendingUp } from "lucide-react";
import { toast } from "react-toastify";
import { Go, Points, pointsOf } from "@/components/google/OverviewPage";
import OwnPage, { count, LoadReviews, type Own } from "@/components/google/Own";
import { card, plainBtn } from "@/components/ui/Shell";
import { fiveStarsNeeded } from "@/lib/google-business-logic";
import { messages, NEVER, reviewLink, STEP_IDS, STEPS } from "@/lib/rating-steps";

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Could not copy."));

function Improve({ o }: { o: Own }) {
  // Shown at once, also when several are ticked quickly; goes back when it could not be saved
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const { home } = o, link = reviewLink(home.id), done = STEP_IDS.filter((x) => ticks[x] ?? home.done?.includes(x)), points = pointsOf(home);
  const tick = async (step: string, on: boolean) => {
    setTicks((t) => ({ ...t, [step]: on }));
    if (!(await o.send("tick", { do: "tick", id: home.id, step, on }))) setTicks((t) => ({ ...t, [step]: !on }));
  };
  const goals = home.reviews ? [4, 4.2, 4.5, 4.7, 4.9].filter((g) => g > home.stars).slice(0, 3) : [];
  return (
    <>
      {!!home.reviews && (
        <section className={card}>
          <h2 className="flex items-center gap-2 text-lg font-bold"><Target size={20} className="text-emerald-600" /> Your next goal</h2>
          <p className="mt-1 text-sm text-slate-600">You have {home.stars.toFixed(1)} stars from {count(home.reviews)} {home.reviews === 1 ? "review" : "reviews"}. {goals.length ? "About so many new 5-star reviews bring you higher:" : "That is excellent. Keep it this way."}</p>
          {!!goals.length && <dl className="mt-4 grid gap-3 sm:grid-cols-3">{goals.map((g) => <div key={g} className="rounded-xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">To reach {g.toFixed(1)} stars</dt><dd className="mt-1 text-2xl font-bold">{count(fiveStarsNeeded(home.stars, home.reviews, g) || 1)}</dd></div>)}</dl>}
          <button onClick={() => copy(link)} className={`${plainBtn} mt-4 !py-2`}><Copy size={14} /> Copy review link</button>
        </section>
      )}
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><Lightbulb size={20} className="text-amber-600" /> Key points for your business</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">{home.latest ? "From your loaded reviews. The most important first." : "Load your reviews first, then AllChat sees what your customers write. This uses 1 search."}</p>
        {!home.latest && <div className="mb-4"><LoadReviews o={o} /></div>}
        <Points points={points} />
      </section>
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><ListChecks size={20} className="text-emerald-600" /> To-do list</h2>
        <p className="mt-1 text-sm text-slate-600">{done.length} of {STEP_IDS.length} done. Your ticks are saved.</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Done" aria-valuemin={0} aria-valuemax={STEP_IDS.length} aria-valuenow={done.length}><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(done.length / STEP_IDS.length) * 100}%` }} /></div>
        {STEPS.map((g) => (
          <div key={g.title} className="mt-6">
            <h3 className="font-bold">{g.title}</h3><p className="text-sm text-slate-600">{g.note}</p>
            <ul className="mt-2 divide-y divide-slate-100">{g.steps.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:flex-nowrap">
                <label className="flex min-w-0 flex-1 basis-60 cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={done.includes(s.id)} onChange={(e) => tick(s.id, e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600" />
                  <span className="text-sm"><b className={done.includes(s.id) ? "text-slate-500 line-through" : ""}>{s.title}</b><span className="mt-0.5 block text-slate-600">{s.how}</span></span>
                </label>
                {s.href && <Go href={s.href}>{s.button}</Go>}
              </li>
            ))}</ul>
          </div>
        ))}
      </section>
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><MessageSquareText size={20} className="text-emerald-600" /> Messages to copy</h2>
        <p className="mt-1 text-sm text-slate-600">Change them a little each time, so they sound personal.</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">{messages(home.name, link).map((m) => <li key={m.title} className="flex flex-col rounded-xl border border-slate-200 p-4 text-sm"><b>{m.title}</b><p className="mb-3 mt-1 flex-1 break-words text-slate-600">{m.text}</p><button onClick={() => copy(m.text)} className={`${plainBtn} self-start !py-2`}><Copy size={14} /> Copy</button></li>)}</ul>
      </section>
      <section className={card}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><Ban size={20} className="text-red-600" /> Never do this</h2>
        <p className="mt-1 text-sm text-slate-600">Google can delete your reviews or limit your profile for the first three.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">{NEVER.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
    </>
  );
}
export default function ImprovePage() {
  return <OwnPage icon={TrendingUp} title="Improve My Rating" description="What to do to get more stars and better reviews on Google.">{(o) => <Improve o={o} />}</OwnPage>;
}
