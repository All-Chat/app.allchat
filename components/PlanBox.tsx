"use client";

/** One plan as a card, and the buttons for how long. Used in Settings, on the signup page and on the login page. */
import { CircleCheck, Lock } from "lucide-react";
import { inr } from "@/components/pay";
import { TERM_NAME } from "@/lib/plan-features";

export type BoxPlan = { id: string; name: string; line: string; badge: string; points: string[] };

export function TermButtons({ lengths, months, onChange }: { lengths: number[]; months: number; onChange: (m: number) => void }) {
  if (lengths.length < 2) return null;
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="For how long">
      {lengths.map((m) => <button key={m} type="button" aria-pressed={m === months} onClick={() => onChange(m)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${m === months ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>{TERM_NAME[m]}</button>)}
    </div>
  );
}

export const boxGrid = "grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]";

export default function PlanBox({ p, price, months, current, chosen, button, why, locked, onChoose }: {
  p: BoxPlan; price: number; months: number; current?: boolean; chosen: boolean; button: string; why?: string; locked?: boolean; onChoose: () => void;
}) {
  const dark = !!p.badge;
  const soft = dark ? "text-emerald-100" : "text-slate-600";
  return (
    <div className={`flex flex-col rounded-2xl p-5 ${dark ? "bg-[#06382b] text-white" : "bg-emerald-50/70 text-slate-900"} ${chosen ? "ring-2 ring-emerald-500 ring-offset-2" : ""}`}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h3 className={`text-xl font-bold ${dark ? "text-amber-300" : "text-emerald-700"}`}>{p.name}</h3>
        {(current || p.badge) && <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">{current ? "Your plan" : p.badge}</span>}
      </div>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2"><b className="text-3xl font-extrabold tracking-tight tabular-nums">{inr(price)}</b><span className={`text-sm ${soft}`}>for {TERM_NAME[months]} + GST</span></p>
      <p className={`mt-1.5 text-sm ${soft}`}>{p.line}</p>
      <ul className="mt-4 flex-1 space-y-2 text-sm">
        {p.points.map((x) =>
          x.endsWith(":") ? <li key={x} className="font-bold">{x}</li> : (
            <li key={x} className="flex items-start gap-2"><CircleCheck size={17} className={`mt-0.5 shrink-0 ${dark ? "text-amber-300" : "text-emerald-600"}`} /> {x}</li>
          ),
        )}
      </ul>
      {why && <p className={`mt-4 text-xs ${soft}`}>{why}</p>}
      {button && (
        <button type="button" disabled={locked} aria-pressed={chosen} onClick={onChoose} className={`mt-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 ${dark ? "bg-amber-300 text-emerald-950 hover:bg-amber-200" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>
          {locked && <Lock size={14} />} {button}
        </button>
      )}
    </div>
  );
}
