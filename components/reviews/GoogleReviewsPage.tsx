"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Star, Store } from "lucide-react";
import { toast } from "react-toastify";
import PageHeader from "@/components/ui/PageHeader";
import Shell, { card, field, mainBtn, plainBtn } from "@/components/ui/Shell";
import { call } from "@/components/chat/ChatTools";
import type { Place, Review } from "@/lib/google-reviews";

type List = { success: boolean; reviews: Review[]; next: string; total: number; average: number };
const KEEP = "ac:google-place";
/** A start for the answer, to be changed by the person */
const idea = (r: Review) => `Hello ${r.name.split(" ")[0]}, ${r.stars >= 4 ? "thank you very much for your kind review! We are happy to see you again soon." : r.stars === 3 ? "thank you for your review. We would like to do better next time. Please tell us what we can improve." : "we are sorry that you were not happy. Please contact us, so we can make it right."}`;
const link = (href: string, text: string) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline">{text}</a>;

export default function GoogleReviewsPage() {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [place, setPlace] = useState("");
  const [setup, setSetup] = useState("");
  const [list, setList] = useState<List | null>(null);
  const [busy, setBusy] = useState("");
  const [show, setShow] = useState<"all" | "open" | "low">("all");
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);

  const ask = useCallback(async <T,>(url: string) => {
    const d = await (await fetch(url, { cache: "no-store" })).json().catch(() => ({ message: "Something went wrong. Please try again." }));
    if (d.success) return d as T;
    if (d.setup) setSetup(d.message);
    else toast.error(d.message);
    return null;
  }, []);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("google") === "error") toast.error(p.get("message") || "Google sign-in did not work.");
    if (p.get("google")) window.history.replaceState(null, "", "/google-reviews");
    const t = setTimeout(() => ask<{ places: Place[] }>("/api/google-reviews").then((d) => {
      setPlaces(d?.places || []);
      let last = "";
      try { last = localStorage.getItem(KEEP) || ""; } catch { /* private window */ }
      setPlace(d?.places.find((x) => x.id === last)?.id || d?.places[0]?.id || "");
    }), 0);
    return () => clearTimeout(t);
  }, [ask]);
  const load = useCallback(async (page = "") => {
    if (!place) return;
    setBusy("list");
    const d = await ask<List>(`/api/google-reviews?place=${encodeURIComponent(place)}${page ? `&page=${encodeURIComponent(page)}` : ""}`);
    if (d) setList((old) => (page && old ? { ...d, reviews: [...old.reviews, ...d.reviews.filter((r) => !old.reviews.some((x) => x.id === r.id))] } : d));
    setBusy("");
  }, [ask, place]);
  useEffect(() => { const t = setTimeout(() => { setList(null); load(); }, 0); return () => clearTimeout(t); }, [load]);

  const allow = async () => {
    setBusy("allow");
    const d = await (await fetch("/api/meeting-integrations/google/auth?feature=reviews")).json().catch(() => ({}));
    if (d.url) window.location.href = d.url;
    else { toast.error(d.error || "This did not work. Please try again."); setBusy(""); }
  };
  const send = async (r: Review, text: string) => {
    if (!text && !window.confirm("Delete your answer on Google?")) return;
    setBusy(r.id);
    try {
      await call("/api/google-reviews", "POST", { place, review: r.id, text });
      setList((l) => l && { ...l, reviews: l.reviews.map((x) => (x.id === r.id ? { ...x, reply: text, replyState: text ? "PENDING" : "" } : x)) });
      setEdit(null);
      toast.success(text ? "Your answer was sent to Google" : "Your answer was deleted");
    } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  const rows = (list?.reviews || []).filter((r) => show === "all" || (show === "open" ? !r.reply : r.stars <= 3));
  return (
    <Shell loading={!places}>
      <PageHeader icon={Star} title="Google Reviews" description="Read what people write about you on Google, and answer." />
      {setup && (
        <section className={`${card} space-y-4`}>
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{setup}</p>
          <h2 className="font-bold">Connect Google, once</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>Connect your Google account on the <a href="/integrations" className="font-semibold text-emerald-700 underline">Integrations page</a> (Google Calendar card). It shows how to make a Client ID.</li>
            <li>Ask Google for access to business reviews for the same Google Cloud project: {link("https://developers.google.com/my-business/content/prereqs#request-access", "open Google's request page")}. Google says it answers within 14 days. Your business must be verified on Google for at least 60 days.</li>
            <li>When Google said yes, enable these three APIs in the project: {link("https://console.cloud.google.com/apis/library/mybusinessaccountmanagement.googleapis.com", "Account Management")}, {link("https://console.cloud.google.com/apis/library/mybusinessbusinessinformation.googleapis.com", "Business Information")} and {link("https://console.cloud.google.com/apis/library/businessprofilereviews.googleapis.com", "Reviews")}.</li>
            <li>Then press this button and allow it with the Google account of your business.</li>
          </ol>
          <button onClick={allow} disabled={busy === "allow"} className={mainBtn}>{busy === "allow" && <Loader2 size={14} className="animate-spin" />} Allow reviews</button>
        </section>
      )}
      {!setup && places && !places.length && <p className={`${card} py-10 text-center text-sm text-slate-600`}><Store className="mx-auto mb-2 text-slate-400" /> No business was found in this Google account.</p>}
      {!setup && !!places?.length && (
        <>
          <section className={`${card} flex flex-wrap items-center gap-x-8 gap-y-3`}>
            {places.length > 1 ? <select aria-label="Business" value={place} onChange={(e) => { setPlace(e.target.value); try { localStorage.setItem(KEEP, e.target.value); } catch { /* private window */ } }} className={`${field} !mt-0 sm:!w-72`}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}{p.address && `, ${p.address}`}</option>)}</select> : <p className="font-bold">{places[0].name}</p>}
            {list && <p><b className="text-2xl">{list.average ? list.average.toFixed(1) : "–"}</b> <span className="text-sm text-slate-600">of 5 stars, {list.total.toLocaleString("en-IN")} reviews</span></p>}
          </section>
          <div className="flex flex-wrap gap-2">{([["all", "All"], ["open", "Not answered"], ["low", "1 to 3 stars"]] as const).map(([id, name]) => <button key={id} aria-pressed={show === id} onClick={() => setShow(id)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${show === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{name}</button>)}</div>
          {busy === "list" && !list && <Loader2 className="mx-auto animate-spin text-emerald-600" />}
          {list && !rows.length && <p className={`${card} py-10 text-center text-sm text-slate-600`}>{show === "open" ? "You have answered all of these." : "No reviews here."}</p>}
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} className={card}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><b>{r.name}</b><span role="img" aria-label={`${r.stars} of 5 stars`} className="inline-flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={15} className={i <= r.stars ? "fill-amber-400 text-amber-500" : "text-slate-300"} />)}</span><span className="ml-auto text-xs text-slate-600">{r.at && new Date(r.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>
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
      )}
    </Shell>
  );
}
