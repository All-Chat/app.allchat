"use client";

/** Give something to an account or take it back: the balance and the AI tokens in Admin Panel → Balance and prices. */
import { useState } from "react";
import { Loader2, Minus, Plus } from "lucide-react";

type Props = {
  title: string;
  now: number;
  show: (n: number) => string;
  presets: number[];
  presetLabel: (n: number) => string;
  inputLabel: string;
  /** The admin only: a reseller can give, not take back */
  canTake: boolean;
  whole?: boolean;
  busy: boolean;
  userName: string;
  hint?: (n: number, take: boolean) => React.ReactNode;
  /** True when it was saved */
  onSave: (n: number, take: boolean) => Promise<boolean>;
};

export default function GiveTake({ title, now, show, presets, presetLabel, inputLabel, canTake, whole, busy, userName, hint, onSave }: Props) {
  const [take, setTake] = useState(false);
  const [text, setText] = useState("");
  const n = whole ? Math.round(Number(text)) : Math.round(Number(text) * 100) / 100;
  const tooMuch = take && n > now;
  const ready = n > 0 && !tooMuch;
  const save = async () => {
    if (!window.confirm(take ? `Take away ${show(n)} from ${userName}?` : `Give ${show(n)} to ${userName}?`)) return;
    if (await onSave(n, take)) setText("");
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-bold text-slate-900">{title}</p>
        <p className="text-sm text-slate-500">Now: <b className={`text-lg tabular-nums ${now <= 0 ? "text-red-600" : "text-slate-900"}`}>{show(now)}</b></p>
      </div>
      {canTake && (
        <div className="mt-3 inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          {[false, true].map((t) => (
            <button key={String(t)} type="button" aria-pressed={take === t} onClick={() => setTake(t)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${take === t ? (t ? "bg-red-600 text-white" : "bg-emerald-600 text-white") : "text-slate-600 hover:text-slate-900"}`}>{t ? "Take away" : "Give"}</button>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {presets.map((a) => <button key={a} type="button" onClick={() => setText(String(a))} aria-pressed={n === a} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${n === a ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>{presetLabel(a)}</button>)}
        {take && now > 0 && <button type="button" onClick={() => setText(String(now))} aria-pressed={n === now} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-slate-300">All</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input type="number" min="0" value={text} onChange={(e) => setText(e.target.value)} placeholder="Other amount" aria-label={inputLabel} className="w-44 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-base font-bold outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20" />
        <button type="button" onClick={save} disabled={busy || !ready} className={`flex items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:bg-slate-200 disabled:text-slate-400 ${take ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"}`}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : take ? <Minus size={16} /> : <Plus size={16} />} {take ? "Take away" : "Give"}{n > 0 ? ` ${show(n)}` : ""}
        </button>
      </div>
      {tooMuch && <p className="mt-2 text-sm text-red-600">They only have {show(now)}.</p>}
      {ready && <p className="mt-2 text-sm text-slate-500">After this: <b className={take ? "text-red-700" : "text-emerald-700"}>{show(take ? now - n : now + n)}</b></p>}
      {hint?.(n > 0 ? n : 0, take)}
    </div>
  );
}
