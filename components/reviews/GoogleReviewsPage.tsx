"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Star } from "lucide-react";
import { toast } from "react-toastify";
import BusinessPage, { ofPlace, Stars, Wait } from "@/components/google/Business";
import { card, field, mainBtn, plainBtn } from "@/components/ui/Shell";
import { call } from "@/components/chat/ChatTools";
import { complaints, type Place, type Review } from "@/lib/google-business-logic";

type List = { success: boolean; reviews: Review[]; next: string; total: number; average: number };
/** A start for the answer, to be changed by the person */
const idea = (r: Review) => `Hello ${r.name.split(" ")[0]}, ${r.stars >= 4 ? "thank you very much for your kind review! We are happy to see you again soon." : r.stars === 3 ? "thank you for your review. We would like to do better next time. Please tell us what we can improve." : "we are sorry that you were not happy. Please contact us, so we can make it right."}`;

function Reviews({ place }: { place: Place }) {
  const [list, setList] = useState<List | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");
  const [show, setShow] = useState<"all" | "open" | "low">("all");
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const load = useCallback(async (page = "") => {
    setBusy("list");
    try {
      const d = await call<List>(`/api/google-reviews?${new URLSearchParams({ ...ofPlace(place), page })}`);
      setList((old) => (page && old ? { ...d, reviews: [...old.reviews, ...d.reviews.filter((r) => !old.reviews.some((x) => x.id === r.id))] } : d));
      setProblem("");
    } catch (e) { if (page) toast.error((e as Error).message); else setProblem((e as Error).message); }
    setBusy("");
  }, [place]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  const send = async (r: Review, text: string) => {
    if (!text && !window.confirm("Delete your answer on Google?")) return;
    setBusy(r.id);
    try {
      await call("/api/google-reviews", "POST", { ...ofPlace(place), review: r.id, text });
      setList((l) => l && { ...l, reviews: l.reviews.map((x) => (x.id === r.id ? { ...x, reply: text, replyState: text ? "PENDING" : "" } : x)) });
      setEdit(null);
      toast.success(text ? "Your answer was sent to Google" : "Your answer was deleted");
    } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const rows = (list?.reviews || []).filter((r) => show === "all" || (show === "open" ? !r.reply : r.stars <= 3));
  const topics = complaints(list?.reviews || []);
  if (!list) return <Wait problem={problem} again={load} />;
  return (
        <>
          <section className={`${card} flex flex-wrap items-center gap-x-6 gap-y-2`}><p><b className="text-2xl">{list.average ? list.average.toFixed(1) : "–"}</b> <span className="text-sm text-slate-600">of 5 stars, {list.total.toLocaleString("en-IN")} reviews</span></p><Stars n={list.average} size={18} /></section>
          {!!topics.length && <section className={card}><h2 className="font-bold">What unhappy customers write about</h2><p className="mt-1 text-sm text-slate-600">From the reviews with 1 to 3 stars that are open below. AllChat looks for common words, so it can miss some.</p><ul className="mt-3 space-y-3">{topics.slice(0, 4).map((t) => <li key={t.topic} className="flex gap-3 text-sm"><span className="grid h-7 min-w-7 place-items-center rounded-full bg-red-100 px-2 text-xs font-bold text-red-800">{t.count}</span><div><b className="first-letter:uppercase">{t.topic}</b><p className="text-slate-600">{t.help}</p></div></li>)}</ul></section>}
          <div className="flex flex-wrap gap-2">{([["all", "All"], ["open", "Not answered"], ["low", "1 to 3 stars"]] as const).map(([id, name]) => <button key={id} aria-pressed={show === id} onClick={() => setShow(id)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${show === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{name}</button>)}</div>
          {list && !rows.length && <p className={`${card} py-10 text-center text-sm text-slate-600`}>{show === "open" ? "You have answered all of these." : "No reviews here."}</p>}
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} className={card}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><b>{r.name}</b><Stars n={r.stars} /><span className="ml-auto text-xs text-slate-600">{r.at && new Date(r.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{r.text || <span className="text-slate-600">Only stars, no text.</span>}</p>
                {edit?.id === r.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); if (edit.text.trim()) send(r, edit.text.trim()); }} className="mt-3 space-y-2">
                    <textarea autoFocus rows={3} maxLength={4000} aria-label="Your answer" value={edit.text} onChange={(e) => setEdit({ id: r.id, text: e.target.value })} className={field} />
                    <div className="flex flex-wrap items-center gap-2"><button disabled={!edit.text.trim() || busy === r.id} className={mainBtn}>{busy === r.id && <Loader2 size={14} className="animate-spin" />} Put it on Google</button><button type="button" onClick={() => setEdit(null)} className={plainBtn}>Cancel</button><span className="text-xs text-slate-600">Everybody can read your answer.</span></div>
                  </form>
                ) : r.reply ? (
                  <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm"><p className="text-xs font-semibold text-slate-600">Your answer{r.replyState === "PENDING" ? " (Google is checking it)" : r.replyState === "REJECTED" ? " (Google did not accept it)" : ""}</p><p className="mt-1 whitespace-pre-wrap break-words">{r.reply}</p><div className="mt-2 flex gap-4 text-xs font-semibold"><button onClick={() => setEdit({ id: r.id, text: r.reply })} className="text-emerald-700 hover:underline">Change</button><button disabled={busy === r.id} onClick={() => send(r, "")} className="text-red-700 hover:underline">Delete</button></div></div>
                ) : <button onClick={() => setEdit({ id: r.id, text: idea(r) })} className={`${plainBtn} mt-3 !py-1.5`}>Answer</button>}
              </li>
            ))}
          </ul>
          {list?.next && <button disabled={busy === "list"} onClick={() => load(list.next)} className={`${plainBtn} w-full`}>{busy === "list" && <Loader2 size={14} className="animate-spin" />} Show more</button>}
        </>
  );
}
export default function GoogleReviewsPage() {
  return <BusinessPage icon={Star} title="Google Reviews" description="Read what people write about you on Google, and answer.">{(p) => <Reviews place={p} />}</BusinessPage>;
}
